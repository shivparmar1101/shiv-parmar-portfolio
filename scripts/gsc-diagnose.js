#!/usr/bin/env node
/**
 * GSC drop diagnosis: daily series + per-page/per-query breakdown for two windows.
 *
 * Answers "why did impressions drop" by showing which pages and which queries
 * lost impressions between the previous and current window, day by day.
 *
 * Writes: seo-data/gsc-diagnose.json
 *
 * Env: GSC_SERVICE_ACCOUNT, GSC_SITE_URL (same as gsc-performance.js)
 * Flags: --days=N  window length (default 14), --lag=N data lag days (default 3)
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
const OUT_PATH = path.join(ROOT, 'seo-data', 'gsc-diagnose.json');

const SITE_URL = (process.env.GSC_SITE_URL || 'https://shiv-parmar-portfolio.netlify.app/').replace(/\/*$/, '/');
const SCOPES = 'https://www.googleapis.com/auth/webmasters';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const WEBMASTERS = 'https://www.googleapis.com/webmasters/v3';

const args = process.argv.slice(2);
const argNum = (name, dflt) => {
  const a = args.find(x => x.startsWith(`--${name}=`));
  return a ? parseInt(a.split('=')[1], 10) : dflt;
};
const DAYS = Math.max(7, Math.min(28, argNum('days', 14)));
const LAG = Math.max(1, argNum('lag', 3));
const argStr = name => {
  const a = args.find(x => x.startsWith(`--${name}=`));
  return a ? a.split('=').slice(1).join('=') : null;
};
// Drilldown mode: --start=YYYY-MM-DD --end=YYYY-MM-DD → top pages + queries for that exact range
const DRILL_START = argStr('start');
const DRILL_END = argStr('end');

function loadServiceAccount() {
  const raw = process.env.GSC_SERVICE_ACCOUNT;
  if (!raw || !raw.trim()) return null;
  let text = raw.trim();
  if (!text.startsWith('{')) {
    try { text = Buffer.from(text, 'base64').toString('utf8'); } catch (e) { /* assume JSON */ }
  }
  const sa = JSON.parse(text);
  if (!sa.client_email || !sa.private_key) throw new Error('missing client_email/private_key');
  return sa;
}

const b64url = input => Buffer.from(input).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');

function createAssertion(sa) {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = b64url(JSON.stringify({ iss: sa.client_email, scope: SCOPES, aud: TOKEN_URL, iat: now, exp: now + 3600 }));
  const unsigned = `${header}.${claims}`;
  const sign = crypto.createSign('RSA-SHA256');
  sign.update(unsigned);
  const signature = sign.sign(sa.private_key.replace(/\\n/g, '\n')).toString('base64')
    .replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
  return `${unsigned}.${signature}`;
}

async function getAccessToken(sa) {
  const body = new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: createAssertion(sa) });
  const res = await fetch(TOKEN_URL, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: body.toString() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) throw new Error(`token failed: HTTP ${res.status} ${data.error_description || data.error || ''}`.trim());
  return data.access_token;
}

async function query(token, body) {
  const url = `${WEBMASTERS}/sites/${encodeURIComponent(SITE_URL)}/searchAnalytics/query`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch (e) { data = { raw: text }; }
  if (!res.ok) throw new Error(`searchAnalytics HTTP ${res.status} ${JSON.stringify(data)}`);
  return (data && data.rows) || [];
}

const iso = d => d.toISOString().slice(0, 10);
const dayOffset = (from, days) => new Date(from.getTime() + days * 86400000);

const summarize = rows => rows.reduce((a, r) => ({
  clicks: a.clicks + (r.clicks || 0),
  impressions: a.impressions + (r.impressions || 0),
}), { clicks: 0, impressions: 0 });

async function main() {
  const sa = loadServiceAccount();
  if (!sa) { console.log('GSC_SERVICE_ACCOUNT not set - skipping'); return; }
  const token = await getAccessToken(sa);

  if (DRILL_START && DRILL_END) {
    console.log(`Drilldown: ${DRILL_START}..${DRILL_END}`);
    const daily = await query(token, { startDate: DRILL_START, endDate: DRILL_END, dimensions: ['date'], rowLimit: 100 });
    const pages = await query(token, { startDate: DRILL_START, endDate: DRILL_END, dimensions: ['page'], rowLimit: 200 });
    const queries = await query(token, { startDate: DRILL_START, endDate: DRILL_END, dimensions: ['query'], rowLimit: 25000 });
    const out = {
      generatedAt: new Date().toISOString(),
      mode: 'drilldown',
      range: { startDate: DRILL_START, endDate: DRILL_END },
      daily: daily.map(r => ({ date: r.keys[0], clicks: r.clicks || 0, impressions: r.impressions || 0, position: Math.round((r.position || 0) * 10) / 10 })),
      pages: pages.map(r => ({ page: r.keys[0].replace(SITE_URL, '/'), impressions: r.impressions || 0, clicks: r.clicks || 0, position: Math.round((r.position || 0) * 10) / 10 })).sort((a, b) => b.impressions - a.impressions),
      queries: queries.map(r => ({ query: r.keys[0], impressions: r.impressions || 0, clicks: r.clicks || 0, position: Math.round((r.position || 0) * 10) / 10 })).sort((a, b) => b.impressions - a.impressions),
      queryCoveragePct: queries.length ? Math.round((queries.reduce((s, r) => s + (r.impressions || 0), 0) / Math.max(1, daily.reduce((s, r) => s + (r.impressions || 0), 0))) * 100) : 0,
      uniqueQueries: queries.length,
      queriesWithOneImpression: queries.filter(r => (r.impressions || 0) === 1).length,
    };
    fs.writeFileSync(OUT_PATH, JSON.stringify(out, null, 2));
    console.log(`Wrote ${OUT_PATH} | pages:${out.pages.length} queries:${out.queries.length} coverage:${out.queryCoveragePct}%`);
    return;
  }

  const end = dayOffset(new Date(), -LAG);
  const start = dayOffset(end, -(DAYS - 1));
  const half = Math.floor(DAYS / 2);
  const splitAEnd = dayOffset(start, half - 1);
  const splitBStart = dayOffset(splitAEnd, 1);

  const win = (a, b) => ({ startDate: iso(a), endDate: iso(b) });
  const full = win(start, end);
  const windowA = win(start, splitAEnd);   // older half
  const windowB = win(splitBStart, end);   // newer half

  console.log(`Property: ${SITE_URL}`);
  console.log(`Full: ${full.startDate}..${full.endDate} | A(old): ${windowA.startDate}..${windowA.endDate} | B(new): ${windowB.startDate}..${windowB.endDate}`);

  const daily = await query(token, { startDate: full.startDate, endDate: full.endDate, dimensions: ['date'], rowLimit: 100 });

  const pagesA = await query(token, { startDate: windowA.startDate, endDate: windowA.endDate, dimensions: ['page'], rowLimit: 500 });
  const pagesB = await query(token, { startDate: windowB.startDate, endDate: windowB.endDate, dimensions: ['page'], rowLimit: 500 });
  const queriesA = await query(token, { startDate: windowA.startDate, endDate: windowA.endDate, dimensions: ['query'], rowLimit: 25000 });
  const queriesB = await query(token, { startDate: windowB.startDate, endDate: windowB.endDate, dimensions: ['query'], rowLimit: 25000 });

  const toMap = (rows, key) => {
    const m = new Map();
    for (const r of rows) m.set(r.keys[0], { impressions: r.impressions || 0, clicks: r.clicks || 0, position: r.position || 0 });
    return m;
  };

  const diff = (mapA, mapB, labelKey) => {
    const keys = new Set([...mapA.keys(), ...mapB.keys()]);
    const out = [];
    for (const k of keys) {
      const a = mapA.get(k) || { impressions: 0, clicks: 0, position: 0 };
      const b = mapB.get(k) || { impressions: 0, clicks: 0, position: 0 };
      out.push({
        [labelKey]: k,
        aImpressions: a.impressions, bImpressions: b.impressions, deltaImpressions: b.impressions - a.impressions,
        aClicks: a.clicks, bClicks: b.clicks,
        aPosition: Math.round(a.position * 10) / 10, bPosition: Math.round(b.position * 10) / 10,
      });
    }
    return out.sort((x, y) => x.deltaImpressions - y.deltaImpressions);
  };

  const pageDiff = diff(toMap(pagesA, 'page'), toMap(pagesB, 'page'), 'page');
  const queryDiff = diff(toMap(queriesA, 'query'), toMap(queriesB, 'query'), 'query');

  const totalA = summarize(pagesA);
  const totalB = summarize(pagesB);

  const report = {
    generatedAt: new Date().toISOString(),
    siteUrl: SITE_URL,
    ranges: { full, windowA, windowB },
    totals: { a: totalA, b: totalB, deltaImpressions: totalB.impressions - totalA.impressions, deltaClicks: totalB.clicks - totalA.clicks },
    queryStats: {
      aUnique: queriesA.length, bUnique: queriesB.length,
      aOneImpression: queriesA.filter(r => (r.impressions || 0) === 1).length,
      bOneImpression: queriesB.filter(r => (r.impressions || 0) === 1).length,
      aCoveragePct: Math.round((queriesA.reduce((s, r) => s + (r.impressions || 0), 0) / Math.max(1, totalA.impressions)) * 100),
      bCoveragePct: Math.round((queriesB.reduce((s, r) => s + (r.impressions || 0), 0) / Math.max(1, totalB.impressions)) * 100),
    },
    daily: daily.map(r => ({ date: r.keys[0], clicks: r.clicks || 0, impressions: r.impressions || 0, position: Math.round((r.position || 0) * 10) / 10 })).sort((x, y) => x.date.localeCompare(y.date)),
    pageDiff: pageDiff.slice(0, 40),
    queryDiff: queryDiff.slice(0, 60),
    biggestGainersPages: pageDiff.slice(-15).reverse(),
    biggestGainersQueries: queryDiff.slice(-20).reverse(),
  };

  fs.writeFileSync(OUT_PATH, JSON.stringify(report, null, 2));
  console.log(`Wrote ${OUT_PATH}`);
  console.log(`Totals: A ${totalA.impressions} impr / ${totalA.clicks} clk  ->  B ${totalB.impressions} impr / ${totalB.clicks} clk`);
}

main().catch(e => { console.error(e.message || e); process.exit(1); });

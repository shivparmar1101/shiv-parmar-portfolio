#!/usr/bin/env node
/**
 * Growth Goal tracker — daily progress toward 1,000 impressions/day and
 * 10-15 clicks/day.
 *
 * Pulls daily (dimension: date) rows for the last 14 days from the Search
 * Console API, computes yesterday + 7-day averages, compares against the
 * targets, appends the point to a rolling history, and prints a progress
 * line the SEO Monitor workflow can surface.
 *
 * Env:
 *   GSC_SERVICE_ACCOUNT  service account JSON (raw or base64)
 *   GSC_SITE_URL         default https://shiv-parmar-portfolio.netlify.app/
 *   GOAL_IMPRESSIONS     default 1000 (per day)
 *   GOAL_CLICKS          default 12.5 (per day, midpoint of 10-15)
 *
 * Output: seo-data/growth-goal.json
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
const OUTPUT = path.join(ROOT, 'seo-data', 'growth-goal.json');
const SITE_URL = (process.env.GSC_SITE_URL || 'https://shiv-parmar-portfolio.netlify.app/').replace(/\/*$/, '/');
const GOAL_IMP = Math.max(1, parseInt(process.env.GOAL_IMPRESSIONS || '1000', 10));
const GOAL_CLICKS = parseFloat(process.env.GOAL_CLICKS || '12.5');
const WINDOW_DAYS = 14;

const SCOPES = 'https://www.googleapis.com/auth/webmasters.readonly';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const QUERY_URL = `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(SITE_URL)}/searchAnalytics/query`;

const sleep = ms => new Promise(r => setTimeout(r, ms));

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

const b64url = s => Buffer.from(s).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');

function createAssertion(sa) {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = b64url(JSON.stringify({ iss: sa.client_email, scope: SCOPES, aud: TOKEN_URL, iat: now, exp: now + 3600 }));
  const unsigned = `${header}.${claims}`;
  const sign = crypto.createSign('RSA-SHA256');
  sign.update(unsigned);
  const sig = sign.sign(sa.private_key.replace(/\\n/g, '\n')).toString('base64')
    .replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
  return `${unsigned}.${sig}`;
}

async function getAccessToken(sa) {
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: createAssertion(sa),
    }).toString(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    throw new Error(`token request failed: HTTP ${res.status} ${data.error_description || data.error || ''}`.trim());
  }
  return data.access_token;
}

const iso = d => d.toISOString().slice(0, 10);

async function fetchDaily(token) {
  const end = new Date();
  const start = new Date(Date.now() - WINDOW_DAYS * 86400000);
  const res = await fetch(QUERY_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ startDate: iso(start), endDate: iso(end), dimensions: ['date'], rowLimit: WINDOW_DAYS }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`searchAnalytics HTTP ${res.status} ${JSON.stringify(data).slice(0, 300)}`);
  return data.rows || [];
}

function pct(v, goal) { return Math.min(999, Math.round((v / goal) * 100)); }
const bar = (v, goal, width = 20) => {
  const filled = Math.max(0, Math.min(width, Math.round((v / goal) * width)));
  return '[' + '#'.repeat(filled) + '.'.repeat(width - filled) + ']';
};

async function main() {
  let sa = null;
  try { sa = loadServiceAccount(); } catch (e) { console.error(`ERROR: ${e.message}`); process.exit(1); }
  if (!sa) {
    console.log('SKIP: GSC_SERVICE_ACCOUNT not set - goal tracker needs the Search Console API.');
    return 0;
  }

  const token = await getAccessToken(sa);
  const rows = await fetchDaily(token);

  // GSC dates can lag a day; build a map and take the latest date present.
  const byDate = {};
  rows.forEach(r => { byDate[r.keys[0]] = { impressions: r.impressions || 0, clicks: r.clicks || 0 }; });
  const dates = Object.keys(byDate).sort();
  if (!dates.length) {
    console.log('No daily rows returned for the last ' + WINDOW_DAYS + ' days (GSC data lag is normal).');
    return 0;
  }
  const latestDate = dates[dates.length - 1];
  const yesterday = byDate[latestDate];

  // 7-day average over the last 7 dates WITH data (sparse days count as 0 up to latestDate)
  const last7 = [];
  const latestMs = Date.parse(latestDate);
  for (let i = 6; i >= 0; i--) {
    const d = iso(new Date(latestMs - i * 86400000));
    last7.push(byDate[d] || { impressions: 0, clicks: 0 });
  }
  const avg7 = {
    impressions: last7.reduce((s, x) => s + x.impressions, 0) / 7,
    clicks: last7.reduce((s, x) => s + x.clicks, 0) / 7,
  };

  // Rolling history (keep 90 points) for trend lines
  let history = [];
  try {
    const prev = JSON.parse(fs.readFileSync(OUTPUT, 'utf8'));
    history = Array.isArray(prev.history) ? prev.history : [];
  } catch (e) { /* first run */ }
  history = history.filter(h => h.date !== latestDate);
  history.push({ date: latestDate, impressions: yesterday.impressions, clicks: yesterday.clicks });
  history.sort((a, b) => a.date.localeCompare(b.date));
  history = history.slice(-90);

  // Trend: compare last 7 points vs the 7 before that
  const sumImp = a => a.reduce((s, x) => s + x.impressions, 0);
  const recent = history.slice(-7);
  const prior = history.slice(-14, -7);
  const trend = prior.length === 7
    ? ((sumImp(recent) - sumImp(prior)) / Math.max(1, sumImp(prior))) * 100
    : null;

  const report = {
    generatedAt: new Date().toISOString(),
    goal: { impressionsPerDay: GOAL_IMP, clicksPerDay: GOAL_CLICKS },
    latestDate,
    yesterday,
    avg7,
    progressPct: { impressions: pct(avg7.impressions, GOAL_IMP), clicks: pct(avg7.clicks, GOAL_CLICKS) },
    trendPct7v7: trend === null ? null : Math.round(trend * 10) / 10,
    history,
  };
  fs.mkdirSync(path.dirname(OUTPUT), { recursive: true });
  fs.writeFileSync(OUTPUT, JSON.stringify(report, null, 2));

  console.log('=== Growth Goal (target: 1,000 impressions/day, 10-15 clicks/day) ===');
  console.log(`Latest GSC day: ${latestDate}`);
  console.log(`Yesterday:      ${yesterday.impressions} impressions, ${yesterday.clicks} clicks`);
  console.log(`7-day average:  ${Math.round(avg7.impressions)} impressions/day ${bar(avg7.impressions, GOAL_IMP)} ${pct(avg7.impressions, GOAL_IMP)}% of goal`);
  console.log(`                ${avg7.clicks.toFixed(1)} clicks/day       ${bar(avg7.clicks, GOAL_CLICKS)} ${pct(avg7.clicks, GOAL_CLICKS)}% of goal`);
  if (trend !== null) console.log(`Impression trend (7d vs prior 7d): ${trend >= 0 ? '+' : ''}${report.trendPct7v7}%`);
  console.log(`Report: ${path.relative(ROOT, OUTPUT)}`);
  return 0;
}

if (require.main === module) {
  main().then(code => process.exit(code)).catch(err => {
    console.error('Fatal:', err.message || err);
    process.exit(1);
  });
}

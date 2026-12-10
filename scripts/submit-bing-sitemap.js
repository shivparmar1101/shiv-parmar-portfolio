#!/usr/bin/env node
/**
 * Bing Webmaster Submitter (FREE)
 *
 * 1. Pushes sitemap.xml to Bing (Bing fetches it and discovers every URL).
 * 2. Spends the REST of the daily URL quota (10/day/domain) on individual page
 *    pushes, rotating through the sitemap so every page gets prompted for a
 *    crawl instead of leaving 9 of 10 daily credits unused.
 *
 * Why SubmitUrlBatch: Bing retired the SubmitSitemap / GetSitemaps JSON routes
 * (HTTP 404 as of 2026-12, alongside the SOAP/POX retirement).
 *
 * Env: BING_WEBMASTER_API_KEY (optional). If unset -> skips gracefully (exit 0).
 *      GSC_SITE_URL / BING_SITE_URL defaults to Netlify site.
 * State: seo-data/bing-submitted.json (which URLs went out today / recently).
 *
 * Run: node scripts/submit-bing-sitemap.js [--dry-run] [--limit=N]
 */
const fs = require('fs');
const path = require('path');
const https = require('https');

const ROOT = path.join(__dirname, '..');
const SITE_URL = (process.env.BING_SITE_URL || process.env.GSC_SITE_URL || 'https://shiv-parmar-portfolio.netlify.app/').replace(/\/*$/, '/');
const SITEMAP_URL = SITE_URL + 'sitemap.xml';
const SITEMAP_PATH = path.join(ROOT, 'sitemap.xml');
const STATE_PATH = path.join(ROOT, 'seo-data', 'bing-submitted.json');
const DAILY_QUOTA = 10;          // Bing's documented per-domain daily limit
const RESUBMIT_AFTER_DAYS = 14;  // cycle the whole site roughly twice a month
const DRY = process.argv.includes('--dry-run');
const LIMIT_ARG = (() => { const a = process.argv.find(x => x.startsWith('--limit=')); return a ? parseInt(a.split('=')[1], 10) : null; })();

const today = () => new Date().toISOString().slice(0, 10);
const daysSince = (iso) => iso ? (Date.now() - Date.parse(iso)) / 86400000 : Infinity;

function loadState() {
  try { return JSON.parse(fs.readFileSync(STATE_PATH, 'utf8')); } catch { return { lastSent: {} }; }
}
function saveState(s) {
  fs.mkdirSync(path.dirname(STATE_PATH), { recursive: true });
  fs.writeFileSync(STATE_PATH, JSON.stringify(s, null, 2));
}

function bingPost(apiKey, route, bodyObj) {
  const payload = JSON.stringify(bodyObj);
  return new Promise(resolve => {
    const req = https.request({
      hostname: 'ssl.bing.com',
      path: `/webmaster/api.svc/json/${route}?apikey=${encodeURIComponent(apiKey)}`,
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(payload) },
      timeout: 20000
    }, res => {
      let data = '';
      res.on('data', c => (data += c));
      res.on('end', () => resolve({ status: res.statusCode, body: data.slice(0, 300) }));
    });
    req.on('error', e => resolve({ status: 0, body: e.message }));
    req.on('timeout', () => { req.destroy(); resolve({ status: 0, body: 'timeout' }); });
    req.write(payload);
    req.end();
  });
}

function getQuota(apiKey) {
  return new Promise(resolve => {
    const req = https.request({
      hostname: 'ssl.bing.com',
      path: `/webmaster/api.svc/json/GetUrlSubmissionQuota?apikey=${encodeURIComponent(apiKey)}&siteUrl=${encodeURIComponent(SITE_URL)}`,
      method: 'GET',
      timeout: 20000
    }, res => {
      let data = '';
      res.on('data', c => (data += c));
      res.on('end', () => {
        try { resolve(JSON.parse(data).d); } catch { resolve(null); }
      });
    });
    req.on('error', () => resolve(null));
    req.on('timeout', () => { req.destroy(); resolve(null); });
    req.end();
  });
}

function sitemapUrls() {
  try {
    const xml = fs.readFileSync(SITEMAP_PATH, 'utf8');
    return [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1].trim());
  } catch { return []; }
}

async function main() {
  const apiKey = (process.env.BING_WEBMASTER_API_KEY || '').trim();
  console.log('=== Bing Webmaster Submit ===');
  console.log(`Site: ${SITE_URL}`);

  if (DRY) { console.log(`(dry run - ${sitemapUrls().length} sitemap URLs known, no request sent)`); return; }
  if (!apiKey) {
    console.log('BING_WEBMASTER_API_KEY not set - skipping (free key: bing.com/webmasters > Settings > API Access)');
    process.exit(0); // never fail CI when not configured
  }

  const urls = sitemapUrls();
  if (!urls.length) { console.log('WARN: no URLs in sitemap.xml'); process.exit(0); }

  const state = loadState();
  const day = today();
  const sentToday = new Set(Object.keys(state.lastSent).filter(u => state.lastSent[u] === day));

  // Bing is the source of truth for how many credits are left today.
  const quota = await getQuota(apiKey);
  let remaining = quota && Number.isFinite(quota.DailyQuota) ? quota.DailyQuota : DAILY_QUOTA - sentToday.size;
  remaining = Math.min(remaining, DAILY_QUOTA - sentToday.size);
  console.log(`Quota: ${quota ? quota.DailyQuota : '?'} left today | already sent today: ${sentToday.size} | usable: ${Math.max(0, remaining)}`);

  // 1) sitemap first - one credit buys Bing the whole URL list
  if (remaining > 0 && !sentToday.has(SITEMAP_URL)) {
    const r = await bingPost(apiKey, 'SubmitUrlBatch', { siteUrl: SITE_URL, urlList: [SITEMAP_URL] });
    console.log(`sitemap -> HTTP ${r.status} ${r.body}`);
    if (r.status === 200 || r.status === 201) { state.lastSent[SITEMAP_URL] = day; remaining -= 1; }
    else console.log('WARN: sitemap submit rejected (quota exhausted or site not verified)');
  }

  // 2) spend the rest of the day's credits rotating through real pages
  const budget = LIMIT_ARG != null ? Math.min(LIMIT_ARG, remaining) : remaining;
  if (budget > 0) {
    const priority = urls.filter(u => u !== SITEMAP_URL && u !== SITE_URL);
    const batch = [];
    for (const u of priority) {
      if (batch.length >= budget) break;
      if (sentToday.has(u)) continue;
      if (daysSince(state.lastSent[u]) < RESUBMIT_AFTER_DAYS) continue;
      batch.push(u);
    }
    if (batch.length) {
      const r = await bingPost(apiKey, 'SubmitUrlBatch', { siteUrl: SITE_URL, urlList: batch });
      console.log(`pages (${batch.length}) -> HTTP ${r.status} ${r.body}`);
      if (r.status === 200 || r.status === 201) batch.forEach(u => (state.lastSent[u] = day));
    } else {
      console.log('no fresh URLs to push (all submitted within the last 14 days)');
    }
  }

  // keep the state file from growing forever
  for (const u of Object.keys(state.lastSent)) if (daysSince(state.lastSent[u]) > 60) delete state.lastSent[u];
  saveState(state);
  console.log(`Tracked URLs: ${Object.keys(state.lastSent).length}`);
  process.exit(0);
}

if (require.main === module) main();

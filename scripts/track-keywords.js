/**
 * Track Keyword Rankings — real positions from the Search Console API.
 *
 * Reads the tracked keyword list below, pulls query+page rows from the
 * Search Analytics API (last 90 days so rare money keywords still show up),
 * and fills currentPosition / previousPosition / status for every keyword.
 * Also writes seo-data/gsc-query-pages.json (impressions >= 5) so CTR work
 * can see which page ranks for which query.
 *
 * Auth: GSC_SERVICE_ACCOUNT (service account JSON, raw or base64) — same
 * secret as gsc-indexing.js. Without it the script still runs and marks
 * every keyword "pending" (old behaviour).
 *
 * Run: node scripts/track-keywords.js
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { looksLikeQuestion } = require('./question-query.js');

const ROOT_DIR = path.join(__dirname, '..');
const DATA_DIR = path.join(ROOT_DIR, 'seo-data');
const REPORT_DIR = path.join(ROOT_DIR, 'reports');

const SITE_URL = (process.env.GSC_SITE_URL || 'https://shiv-parmar-portfolio.netlify.app/').replace(/\/*$/, '/');
const LOOKBACK_DAYS = Math.max(7, parseInt(process.env.GSC_KEYWORD_DAYS || '90', 10));

const SCOPES = 'https://www.googleapis.com/auth/webmasters.readonly';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SA_URL = 'https://www.googleapis.com/webmasters/v3';
const SEARCH_ANALYTICS = `${SA_URL}/sites/${encodeURIComponent(SITE_URL)}/searchAnalytics/query`;

// Keywords to track
const KEYWORDS = [
  // Primary (Money Keywords)
  { keyword: 'hire wordpress developer', category: 'primary', target: 10 },
  { keyword: 'wordpress developer for hire', category: 'primary', target: 15 },
  { keyword: 'hire woocommerce developer', category: 'primary', target: 20 },
  { keyword: 'freelance wordpress developer', category: 'primary', target: 15 },
  { keyword: 'hire web developer', category: 'primary', target: 20 },

  // Secondary
  { keyword: 'custom wordpress theme', category: 'secondary', target: 20 },
  { keyword: 'wordpress plugin development', category: 'secondary', target: 25 },
  { keyword: 'woocommerce store setup', category: 'secondary', target: 25 },
  { keyword: 'wordpress speed optimization', category: 'secondary', target: 20 },
  { keyword: 'wordpress seo', category: 'secondary', target: 30 },

  // Long-tail
  { keyword: 'hire wordpress developer for ecommerce', category: 'longtail', target: 15 },
  { keyword: 'wordpress developer for small business', category: 'longtail', target: 20 },
  { keyword: 'hire woocommerce expert', category: 'longtail', target: 20 },
  { keyword: 'wordpress developer remote hire', category: 'longtail', target: 25 },
  { keyword: 'custom wordpress plugin developer', category: 'longtail', target: 25 },

  // Geographic
  { keyword: 'hire wordpress developer india', category: 'geographic', target: 20 },
  { keyword: 'hire wordpress developer usa', category: 'geographic', target: 30 },
  { keyword: 'hire wordpress developer uk', category: 'geographic', target: 30 },
  { keyword: 'hire wordpress developer australia', category: 'geographic', target: 30 },

  // Trending
  { keyword: 'wordpress ai integration', category: 'trending', target: 25 },
  { keyword: 'headless wordpress', category: 'trending', target: 25 },
  { keyword: 'wordpress full site editing', category: 'trending', target: 20 },

  // Question queries (AEO — power PAA, featured snippets, voice & AI citations)
  { keyword: 'how to speed up wordpress site', category: 'question', target: 15 },
  { keyword: 'what is woocommerce hosting', category: 'question', target: 20 },
  { keyword: 'is wordpress good for ecommerce', category: 'question', target: 20 },
  { keyword: 'how to add schema markup to wordpress', category: 'question', target: 15 },
  { keyword: 'what is headless wordpress', category: 'question', target: 20 },
  { keyword: 'how to optimize wordpress core web vitals', category: 'question', target: 15 },
  { keyword: 'which is better elementor or bricks builder', category: 'question', target: 25 },
  { keyword: 'how to connect claude to wordpress', category: 'question', target: 15 },
];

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

/** Rows for the lookback window at a given dimension combo (paged). */
async function fetchRows(token, dimensions) {
  const endDate = new Date();
  const startDate = new Date(Date.now() - LOOKBACK_DAYS * 86400000);
  const fmt = d => d.toISOString().slice(0, 10);
  const rows = [];
  let startRow = 0;
  for (;;) {
    const res = await fetch(SEARCH_ANALYTICS, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({
        startDate: fmt(startDate),
        endDate: fmt(endDate),
        dimensions,
        rowLimit: 25000,
        startRow,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`searchAnalytics HTTP ${res.status} ${JSON.stringify(data).slice(0, 300)}`);
    const batch = data.rows || [];
    rows.push(...batch);
    if (batch.length < 25000) break;
    startRow += batch.length;
    await sleep(300);
  }
  return rows;
}

/**
 * Both dimension combos, so we can see which one is actually complete.
 *
 * Google does not document how much of a property's traffic survives a given
 * dimension combination - measured here, ['query','page'] returned only 15% of
 * the window's real impressions while ['query'] covered far more. Asking for
 * both and comparing each against the untotaled site total means keyword
 * positions are always computed from the fuller set instead of whichever one
 * happens to be wired up.
 */
async function fetchBothCombos(token) {
  const [queryOnly, queryPage, byDate] = await Promise.all([
    fetchRows(token, ['query']).catch(e => { console.warn(`  query-only fetch failed: ${e.message}`); return null; }),
    fetchRows(token, ['query', 'page']).catch(e => { console.warn(`  query+page fetch failed: ${e.message}`); return null; }),
    // ['date'] is the control: it has no privacy suppression, so if its sum
    // matches the untotaled total while ['query'] does not, the gap is
    // Google withholding query data (an "(other)" bucket we can never see)
    // rather than a bug on our side.
    fetchRows(token, ['date']).catch(e => { console.warn(`  date fetch failed: ${e.message}`); return null; }),
  ]);
  return { queryOnly, queryPage, byDate };
}

const norm = s => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();

/**
 * Site totals for the same window, requested with NO dimensions.
 *
 * The query+page breakdown and the untotaled site total must agree; when they
 * do not, the breakdown is silently incomplete (partial data, a suppressed
 * dimension combination, an API quirk) and every downstream report - keyword
 * positions, the opportunity source for the title planner - is built on wrong
 * numbers. GSC has no way to say "this is partial", so we compare instead.
 */
async function fetchWindowTotals(token) {
  const endDate = new Date();
  const startDate = new Date(Date.now() - LOOKBACK_DAYS * 86400000);
  const fmt = d => d.toISOString().slice(0, 10);
  const res = await fetch(SEARCH_ANALYTICS, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ startDate: fmt(startDate), endDate: fmt(endDate), rowLimit: 1 }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`searchAnalytics totals HTTP ${res.status} ${JSON.stringify(data).slice(0, 300)}`);
  const row = (data.rows || [])[0] || {};
  return { impressions: row.impressions || 0, clicks: row.clicks || 0 };
}

/** Best matching GSC row for a tracked keyword.
 *  Score: exact query = 3, query contains the full keyword phrase = 2,
 *  unique token overlap >= 60% of the keyword (min 2 query tokens) = 1.
 *  Ties break toward more impressions. Unique tokens only — duplicate words
 *  in a query ("...wordpress on wordpress sued") must not inflate overlap,
 *  and 60% keeps unrelated "how to ..." queries from cross-matching. */
function matchKeyword(rows, keyword) {
  const kw = norm(keyword);
  const kwTokens = new Set(kw.split(' ').filter(Boolean));
  let best = null;
  let bestScore = -1;
  for (const r of rows) {
    const q = norm(r.keys && r.keys[0]);
    if (!q) continue;
    const qTokens = new Set(q.split(' ').filter(Boolean));
    let score = 0;
    if (q === kw) score = 3;
    else if (q.includes(kw)) score = 2;
    else if (qTokens.size >= 2) {
      let shared = 0;
      for (const t of qTokens) if (kwTokens.has(t)) shared++;
      if (shared / kwTokens.size >= 0.6) score = 1;
    }
    if (!score) continue;
    const total = score * 1000000 + (r.impressions || 0);
    if (total > bestScore) { best = r; bestScore = total; }
  }
  return best;
}

function loadPreviousHistory() {
  try {
    const p = path.join(DATA_DIR, 'keyword-history.json');
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch (e) {
    return null;
  }
}

async function trackKeywords() {
  console.log('=== Keyword Tracking Started ===');
  const previousData = loadPreviousHistory();

  let rows = null;            // rows used for keyword position matching (fullest combo)
  let queryPageRows = null;   // query+page rows used only for the page map
  let apiError = null;
  let sa = null;
  let windowTotals = null; // site totals for the same window (no dimensions)
  try { sa = loadServiceAccount(); } catch (e) { apiError = e.message; }
  if (sa && !apiError) {
    try {
      console.log(`Fetching Search Analytics (${LOOKBACK_DAYS} days) as ${sa.client_email}...`);
      const token = await getAccessToken(sa);
      const combos = await fetchBothCombos(token);
      // Totals first: they are the yardstick every combo is measured against.
      windowTotals = await fetchWindowTotals(token).catch(e => {
        console.warn(`  totals cross-check failed: ${e.message}`);
        return null;
      });
      const sumImp = rs => (rs || []).reduce((s, r) => s + (r.impressions || 0), 0);
      const sumClicks = rs => (rs || []).reduce((s, r) => s + (r.clicks || 0), 0);
      const coverage = rs => (windowTotals && windowTotals.impressions
        ? Math.round((sumImp(rs) / windowTotals.impressions) * 1000) / 10
        : null);
      const covQuery = coverage(combos.queryOnly);
      const covQueryPage = coverage(combos.queryPage);
      const covDate = coverage(combos.byDate);
      console.log(`Coverage vs ${windowTotals ? windowTotals.impressions : '?'} imp window total: ` +
        `date ${sumImp(combos.byDate)} imp / ${(combos.byDate || []).length} rows = ${covDate}% | ` +
        `query-only ${sumImp(combos.queryOnly)} imp / ${(combos.queryOnly || []).length} rows = ${covQuery}% | ` +
        `query+page ${sumImp(combos.queryPage)} imp / ${(combos.queryPage || []).length} rows = ${covQueryPage}% ` +
        `(${windowTotals ? windowTotals.clicks : '?'} clicks total)`);
      if (covDate !== null && covDate < 95) {
        console.warn('NOTE: even the date dimension misses traffic, so the totals row itself may be ' +
          'broader than any dimension breakdown (Discover / AI surfaces often report no dimension).');
      } else if (covDate !== null && covQuery !== null && covQuery < 50) {
        console.warn('Google exposes only ' + covQuery + '% of impressions at query level - the rest is ' +
          'an "(other)" bucket the API never returns. Keyword positions are a real but partial sample: ' +
          'a found position is true, a "not ranked" verdict is NOT proof of zero impressions.');
      }
      // Keyword positions come from the fullest set; the page map keeps
      // query+page because only that combo knows which URL a query landed on.
      const full = (covQueryPage ?? -1) > (covQuery ?? -1) ? combos.queryPage : combos.queryOnly;
      if (!full || !full.length) throw new Error('both dimension combos returned no rows');
      rows = full;
      queryPageRows = combos.queryPage || null;
      console.log(`Got ${rows.length} rows for matching (from ` +
        `${full === combos.queryPage ? 'query+page' : 'query-only'}), ` +
        `${queryPageRows ? queryPageRows.length : 0} for the page map.`);
    } catch (e) {
      apiError = e.message;
      console.error(`GSC API error: ${e.message}`);
    }
  } else if (!sa && !apiError) {
    console.log('GSC_SERVICE_ACCOUNT not set - keywords marked pending (no positions).');
  }

  const results = {
    date: new Date().toISOString(),
    keywords: KEYWORDS,
    source: rows ? `gsc:${LOOKBACK_DAYS}d` : 'manual',
    apiError,
    summary: {
      total: KEYWORDS.length,
      top10: 0,
      top20: 0,
      top50: 0,
      below50: 0,
      notFound: 0,
    },
    recommendations: [],
  };

  results.keywords = KEYWORDS.map(kw => {
    const prevPos = previousData && Array.isArray(previousData.keywords)
      ? (previousData.keywords.find(p => p.keyword === kw.keyword) || {}).currentPosition
      : null;
    const row = rows ? matchKeyword(rows, kw.keyword) : null;
    const pos = row && row.position ? Math.round(row.position * 10) / 10 : null;
    const status = !rows ? 'pending' : (pos === null ? 'not-ranked' : 'ok');
    const change = pos !== null && prevPos !== null ? Math.round((prevPos - pos) * 10) / 10 : null; // positive = improved
    return {
      ...kw,
      isQuestion: looksLikeQuestion(kw.keyword),
      currentPosition: pos,
      previousPosition: prevPos,
      change,
      impressions: row ? row.impressions : 0,
      clicks: row ? row.clicks : 0,
      status,
      lastChecked: new Date().toISOString(),
    };
  });

  // Summary buckets
  results.keywords.forEach(kw => {
    if (kw.currentPosition === null) { results.summary.notFound++; return; }
    if (kw.currentPosition <= 10) results.summary.top10++;
    else if (kw.currentPosition <= 20) results.summary.top20++;
    else if (kw.currentPosition <= 50) results.summary.top50++;
    else results.summary.below50++;
  });

  // Query dumps for CTR work and for the title planner's GSC source.
  if (rows) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const toRow = r => ({
      query: r.keys[0],
      page: r.keys[1] || null,
      impressions: r.impressions,
      clicks: r.clicks,
      position: Math.round(r.position * 10) / 10,
    });
    // The page map only comes from the query+page combo; when that combo is
    // the thinner one, pages are looked up from it while the demand numbers
    // stay on the fuller query-only set.
    const pageByKey = new Map();
    (queryPageRows || rows).forEach(r => {
      const prev = pageByKey.get(r.keys[0]);
      if (!prev || (r.impressions || 0) > prev.impressions) pageByKey.set(r.keys[0], toRow(r));
    });
    const allQueries = rows
      .map(r => {
        const row = toRow(r);
        if (!row.page) {
          const hit = pageByKey.get(row.query);
          if (hit) row.page = hit.page;
        }
        return row;
      })
      .sort((a, b) => b.impressions - a.impressions);
    // Full dump: every query the site appeared for — used to eyeball which
    // real queries map to the tracked keywords. `coveragePct` says how much of
    // the window's real traffic this breakdown accounts for; consumers (the
    // title planner's GSC opportunity source) read it so a partial dump is
    // never mistaken for a complete picture.
    const coveredImpressions = allQueries.reduce((s, r) => s + (r.impressions || 0), 0);
    const coverage = windowTotals && windowTotals.impressions
      ? Math.round((coveredImpressions / windowTotals.impressions) * 1000) / 10
      : null;
    const dumpMeta = {
      generatedAt: new Date().toISOString(),
      days: LOOKBACK_DAYS,
      coveragePct: coverage,
      windowTotals: windowTotals || null,
    };
    fs.writeFileSync(path.join(DATA_DIR, 'gsc-all-queries.json'),
      JSON.stringify({ ...dumpMeta, rows: allQueries }, null, 2));
    const qmap = allQueries.filter(r => r.impressions >= 5);
    fs.writeFileSync(path.join(DATA_DIR, 'gsc-query-pages.json'),
      JSON.stringify({ ...dumpMeta, rows: qmap }, null, 2));
    console.log(`Query->page map: ${qmap.length} queries (>=5 impressions) -> seo-data/gsc-query-pages.json` +
      (coverage !== null ? ` [coverage ${coverage}%]` : ''));
    if (coverage !== null && coverage < 95) {
      console.warn(`WARNING: query dump covers only ${coverage}% of the ${LOOKBACK_DAYS}-day window ` +
        `(${windowTotals.impressions} real impressions). Opportunity topics and "not ranked" ` +
        `verdicts are drawn from the visible slice only.`);
    }
  }

  // Recommendations: page-1-adjacent keywords worth a CTR/title push, and gap keywords
  results.keywords.forEach(kw => {
    if (kw.currentPosition !== null && kw.currentPosition > kw.target) {
      results.recommendations.push({
        keyword: kw.keyword,
        current: kw.currentPosition,
        target: kw.target,
        action: `Improve ranking for "${kw.keyword}" - currently at position ${kw.currentPosition}, target ${kw.target}`,
      });
    }
    if (kw.currentPosition !== null && kw.currentPosition >= 11 && kw.currentPosition <= 20) {
      results.recommendations.push({
        keyword: kw.keyword,
        current: kw.currentPosition,
        target: kw.target,
        action: `On page 2 - "${kw.keyword}" is close: strengthen title/internals/links to reach top 10`,
      });
    }
  });

  return results;
}

function generateReport(results) {
  const timestamp = new Date().toISOString().split('T')[0];

  return {
    date: timestamp,
    totalKeywords: results.summary.total,
    source: results.source,
    apiError: results.apiError || null,
    keywords: results.keywords,
    recommendations: results.recommendations,
    nextSteps: [
      results.source.startsWith('gsc:') ? 'Positions refreshed from GSC API' : 'Set GSC_SERVICE_ACCOUNT to fetch real positions',
      'Create content for keywords ranking 11-20',
      'Optimize content for keywords ranking 21-50',
      'Use seo-data/gsc-query-pages.json for title/meta CTR work',
    ],
  };
}

async function main() {
  const results = await trackKeywords();
  const report = generateReport(results);

  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(REPORT_DIR, { recursive: true });

  fs.writeFileSync(path.join(DATA_DIR, 'keyword-history.json'), JSON.stringify(results, null, 2));
  fs.writeFileSync(path.join(REPORT_DIR, `keyword-tracking-${report.date}.json`), JSON.stringify(report, null, 2));

  console.log('');
  console.log('=== Keyword Tracking Summary ===');
  console.log(`Total: ${results.summary.total} | top10: ${results.summary.top10} | top20: ${results.summary.top20} | top50: ${results.summary.top50} | below50: ${results.summary.below50} | not ranked: ${results.summary.notFound}`);
  console.log(`Source: ${results.source}`);

  const ranked = results.keywords.filter(k => k.currentPosition !== null)
    .sort((a, b) => a.currentPosition - b.currentPosition);
  if (ranked.length) {
    console.log('');
    console.log('Ranked keywords:');
    ranked.forEach(k => {
      const dir = k.change > 0 ? ` (+${k.change})` : k.change < 0 ? ` (${k.change})` : '';
      console.log(`  #${k.currentPosition} imp=${k.impressions}${dir}  ${k.keyword}`);
    });
  }
  if (results.recommendations.length) {
    console.log('');
    console.log('Recommendations:');
    results.recommendations.slice(0, 10).forEach(r => console.log(`  - ${r.action}`));
  }

  console.log('');
  console.log('=== Tracking Complete ===');
}

if (require.main === module) {
  main().catch(err => {
    console.error('Fatal:', err.message || err);
    process.exit(1);
  });
}

module.exports = { KEYWORDS, matchKeyword };

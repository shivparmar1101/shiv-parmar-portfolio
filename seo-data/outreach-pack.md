# Outreach Pack — Shiv Parmar (ready to copy/send)

Site: https://shiv-parmar-portfolio.netlify.app
Companion: `backlink-plan.md` (strategy + templates), `backlinks-tracker.csv` (status tracking)
Created: 2026-12-12

---

## 1. Universal profile copy (use VERBATIM everywhere — NAP consistency)

**Name field:**
```
Shiv Parmar
```

**Headline / one-liner (≤200 chars):**
```
Shiv Parmar — WordPress Developer (WooCommerce, custom themes, performance). 4+ years building and scaling client sites.
```

**Short bio (≤500 chars — GoodFirms, Clutch, directories):**
```
Shiv Parmar is a WordPress developer with 4+ years of experience building custom themes,
WooCommerce stores and high-performance sites for clients worldwide. Specialties: WooCommerce
development, site speed optimization, WordPress security and SEO. Based in India, working globally.
Portfolio: https://shiv-parmar-portfolio.netlify.app
```

**Long bio (for WordPress.org, Indie Hackers, guest author boxes):**
```
I'm Shiv Parmar, a WordPress developer with 4+ years of experience. I build custom themes,
WooCommerce stores and high-performance WordPress sites for businesses and agencies.

What I do:
- Custom WordPress theme & plugin development
- WooCommerce: product catalogs, checkout optimization, performance
- Site speed, Core Web Vitals and security hardening
- WordPress SEO: technical audits, schema markup, structured data

I also write about WordPress development, AI search (AEO/GEO) and WooCommerce —
100+ technical guides at https://shiv-parmar-portfolio.netlify.app/blog

Want to work together? https://shiv-parmar-portfolio.netlify.app/contact

GitHub: https://github.com/shivparmar1101
LinkedIn: https://www.linkedin.com/in/shiv-parmar/
```

**Website field (exact, everywhere):**
```
https://shiv-parmar-portfolio.netlify.app
```

---

## 2. Phase 1 — directory/profile sign-ups (order matters, ~1-2 hours)

| # | Site | Why | What to do |
|---|---|---|---|
| 1 | LinkedIn | strongest professional signal | About section = short bio; **Featured** section → add site link as a card |
| 2 | WordPress.org | w.org profile link carries weight | Community profile → website field |
| 3 | Dev.to | republish = free backlink + traffic | Import 1 old post, set **canonical URL** to original blog post |
| 4 | Hashnode | same | republish 1 post, canonical = original |
| 5 | Medium | same (import, don't cross-post raw) | Settings → canonical link = original URL |
| 6 | GoodFirms | directory link + reviews | free listing; ask 2-3 past clients for review |
| 7 | Clutch | directory link | free profile; same reviews |
| 8 | The Manifest | directory | same company data as GoodFirms (NAP match!) |
| 9 | DesignRush | directory | profile listing |
| 10 | TopDevelopers | directory | profile listing |
| 11 | ITFirms | Indian directory | profile listing |
| 12 | TechBehemoths | directory | free agency profile |
| 13 | Crunchbase | person profile | website field |
| 14 | About.me | one-pager | bio + link |
| 15 | Indie Hackers | community + link | intro post (build-in-public angle) |

**Rules:** same name + same description + same website URL everywhere. Mark `earned` in tracker when live.

### 2a. Medium vs dev.to — same workflow, different link value

Verified 2026-12-14:

| | dev.to | Medium |
|---|---|---|
| Import + canonical | API `canonical_url` / manual (already automated: `npm run seo:syndicate`) | **medium.com/p/import** → paste URL, Medium **auto-adds canonical + backdates** to original date |
| Links inside article body | **dofollow** (only `noopener noreferrer`) — passes link equity | **nofollow** on every external link (rolled out platform-wide ~2023-24) |
| Profile website link | `noopener me ugc` (not dofollow) | nofollow |
| Real value | backlink equity + referral traffic + AI-citation source | referral traffic + brand/mention signals + syndication reach |
| Duplicate-content risk | none (canonical set) | none (canonical set) |

**Priority: dev.to → Hashnode → Medium.** Medium is worth doing (free reach, high-DR brand
signal, some readers do click), but it is a *traffic/brand* play, not a *backlink* play — so
don't count it toward the 20-30 referring-domain goal.

**Medium steps (3 min per post):**
1. Log in → `https://medium.com/p/import`
2. Paste the **original** blog URL → Medium fetches and creates a draft with canonical set
3. Check the draft: keep the "Originally published at …" link, fix formatting
4. Publish → share link on LinkedIn/Reddit
5. Profile → website field = `https://shiv-parmar-portfolio.netlify.app` (nofollow, still worth it)
6. Republish **1 old post first**, then 1 post/week alongside dev.to

**Never** copy-paste raw HTML into Medium by hand — that skips the canonical and creates a
duplicate-content problem. Always use the import tool.

### 2b. Hashnode — free RSS importer route (chosen 2026-12-14)

Hashnode's GraphQL API went **paid on 2026-05-13** (Pro, $5/seat/month) — so no free API
automation. The free route is the **RSS Importer**, and our feed now supports it:

- `rss.xml` carries **`<content:encoded>` full post content** (added 2026-12-14,
  `scripts/generate-rss.js`) — same element WordPress feeds use, which Hashnode's importer reads
- Feed: `https://shiv-parmar-portfolio.netlify.app/rss.xml` (50 latest posts)

**Setup (once, ~5 min):**
1. Log in to Hashnode → Dashboard → **Import** → **RSS Importer**
2. RSS feed URL: `https://shiv-parmar-portfolio.netlify.app/rss.xml`
3. Tag containing post body: **`content:encoded`**
4. Click Import → posts land as drafts

**Per batch (2 min):**
1. Open each draft → check formatting and the **"Originally published at"** field
   (= `https://shiv-parmar-portfolio.netlify.app/blog/<slug>`) — never publish without it
2. Publish → mark `earned` in tracker
3. Profile → website field = `https://shiv-parmar-portfolio.netlify.app`

**Priority order: dev.to (automated, dofollow) → Hashnode (free RSS, dev audience) → Medium
(free import, nofollow).** Upgrade to Hashnode Pro only if weekly volume justifies $5/mo —
then extend `scripts/syndicate-devto.js` with a GraphQL stage.

---

## 3. Phase 2 — guest pitches (form-fill ready)

### 3a. WP Buffs — https://wpbuffs.com/write-for-us/ (pitch form on page)

Guidelines confirmed 2026-12-12: 1,000–2,000 words, original only, one author-bio link,
5-7 business days reply, AI ok for research/editing only. Topics wanted: growth/SEO,
**AI + automation + workflows**, tools/plugins, case studies.

**Form fields:**

- **Name:** Shiv Parmar
- **Email:** parmarshiv1101@gmail.com
- **Company / website:** https://shiv-parmar-portfolio.netlify.app
- **Topic idea:**
```
Managing WordPress from ChatGPT: a practical MCP setup guide for agencies

I'll cover what the Model Context Protocol actually changes for WordPress admins, then walk
through installing an MCP plugin, connecting it to ChatGPT, the tool manifest it exposes
(create post, edit page, clear cache, read debug.log), and — importantly — the security
limits every agency should set before letting an AI touch production (read-only roles,
staging first, audit logging).

It's AI + automation + workflow, which matches your stated topics, and I've already written
a 3,500-word tested version I can adapt:
https://shiv-parmar-portfolio.netlify.app/blog/manage-wordpress-with-chatgpt-mcp-plugin-2026
```
- **Why it's a good fit:**
```
Practical, original and hands-on: I ran the setup myself and the guide includes the actual
tool manifest and the failure modes (nonce errors, over-broad permissions, REST caching),
not generic "AI will change everything" commentary. Written for agency owners and freelancers
who manage multiple client sites — your core audience.
```
- **Writing sample link:** https://shiv-parmar-portfolio.netlify.app/blog/wordpress-cron-jobs-complete-guide

### 3b. Torque — https://torquemag.io/contribute/ (article submission form)

Guidelines confirmed 2026-12-12: 500–1,300 words, WordPress-only, **vendor agnostic**,
not previously published, needs headshot + contributor bio + website/social links.

**Form fields:**

- **Topic:** How to Block AI Crawlers from WordPress — Without Losing Search Traffic
- **Article Summary:**
```
AI crawlers (GPTBot, CCBot, ClaudeBot, Bytespider) now scrape WordPress content at scale
without sending any traffic back. This article gives readers a vendor-agnostic, four-layer
defence: the exact robots.txt user-agent rules, server-level enforcement for scrapers that
ignore robots.txt, a dynamic meta-tag approach for hosts where you cannot edit files, and a
verification checklist using curl. It also covers what NOT to block — Googlebot and
Bingbot — and why over-blocking is the real SEO risk. Practical, code-first, no plugin
endorsements.
```
- **Article file:** write as .docx/.md from `blog/block-ai-crawlers-wordpress.html` (condense 7-min read → 1,100 words, strip site-specific bits, keep code blocks)
- **Full Name:** Shiv Parmar
- **Email:** parmarshiv1101@gmail.com
- **Biography:** use Short bio from section 1
- **Headshot:** `images/shiv-parmar-wordpress-developer.jpg`

⚠️ Torque is a **WP Engine** publication — do NOT pitch the WP Engine conflict post there.

### 3c. Hostinger — https://www.hostinger.com/tutorials/guest-post (status: verify)

Open the guidelines page in a browser first (scripts get 403), then adapt the WP Buffs pitch.
Likely angle: **WooCommerce performance** — writing sample:
`blog/how-to-speed-up-woocommerce-product-pages`

### 3d. Cloudways — https://www.cloudways.com/en/blog/guest-posting/ (status: todo)

Open in browser first (403 for scripts). Likely angle: **WordPress migration / staging**
— writing sample: `blog/wordpress-migration-guide-local-to-production`

### 3e. Roundup mention (Template B) — send to 3 sites/week

Targets to search: sites that already list "best WordPress SEO plugins" or "best WordPress
migration plugins" but don't include your tested comparison. Subject + body = Template B in
`backlink-plan.md`. Your asset:
```
https://shiv-parmar-portfolio.netlify.app/blog/best-wordpress-migration-plugins-2026-tested
(tested 6 plugins, raw benchmark numbers)
```

---

## 4. Phase 3 — 30 min/week routine (recurring)

1. **2-3 answers** on r/WordPress + WordPress StackExchange — link a post only when it IS the answer
2. **1 Featured.com / Qwoted** journalist reply (WordPress expert angle)
3. **Republish** the week's new blog post → Dev.to + LinkedIn with canonical to original
4. Mark statuses in `backlinks-tracker.csv`

**Monthly (1st):** update tracker → Semrush free backlink-checker → competitor backlink gap → pitch 3 sites with Template B. Target **+3-5 earned links/month**.

---

## 5. Do NOT

- Buy links / PBNs / "$5 for 1000 links" — penalty risk
- Mass directory spam beyond the section-2 list
- Same exact-match anchor everywhere — vary: name, URL, "Shiv Parmar WordPress developer"
- Drop links in Reddit/StackExchange where it doesn't answer the question

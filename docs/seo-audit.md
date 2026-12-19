# SEO audit and optimization — Aurum Quant AI

**Updated:** 2026-12-19  
**Scope:** Source files and local Vercel build for the public landing page plus app routes. The Vercel project domain `aurum-quant-ai.vercel.app` is attached and verified. No production-origin crawl or search-console access was available during this pass.

## Work completed

- Rewrote the landing-page title and added a concise, factual meta description, canonical URL, Open Graph tags, and a Twitter large-image card.
- Created a branded 1200 × 630 social preview image (`assets/og-aurum-quant-ai.png`) with its editable SVG source alongside it.
- Added conservative `WebSite` JSON-LD without fabricated ratings, reviews, pricing, or performance claims.
- Marked Chat Mode and History `noindex,follow`; kept them out of the sitemap because they are app utility routes rather than public search landing pages.
- Added `robots.txt` and an XML sitemap listing only the canonical homepage. The robots policy blocks crawler access to API paths; it is not an access-control mechanism.
- Added an on-page risk/information disclaimer to the landing page.
- Removed the unused, render-blocking Chart.js CDN script; no Chart.js usage was found in the application source. The actual chart is implemented separately.
- Updated the local server and Vercel static build allowlist so the crawl files ship with the site and serve with text/XML MIME types.

## Verification

- `npm test`: passed, including 242 unit/integration tests and 20 backtest tests.
- `npm run build:vercel`: passed. Verified the Vercel static output includes `robots.txt`, `sitemap.xml`, and the OG image.
- Local HTTP smoke check: `/`, `/robots.txt`, `/sitemap.xml`, and the OG image all returned **200**, with expected content types.
- Internal link crawl from the previous audit found no broken same-origin links/assets. External hosts were skipped because outbound access is restricted here.
- A full Lighthouse run is still outstanding: no usable local Chrome/Chromium binary is available. There are no Lighthouse performance or SEO scores from this environment.

## Remaining steps

1. Crawl the deployed production hostname after release, including redirects, canonical consistency, robots/sitemap responses, and actual social-image accessibility.
2. Submit `https://aurum-quant-ai.vercel.app/sitemap.xml` in Google Search Console and Bing Webmaster Tools if those accounts are maintained.
3. Run Lighthouse against the production site from an environment with Chrome and unrestricted page access; review Core Web Vitals and the separately noted HTML/accessibility findings.
4. Add content or corroborating product information only where factual and maintainable. Avoid unsupported trading-performance, return, or accuracy claims.

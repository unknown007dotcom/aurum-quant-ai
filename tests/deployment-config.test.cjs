const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const workerConfig = JSON.parse(read("cloudflare-backend/wrangler.jsonc"));
const rootPackage = JSON.parse(read("package.json"));
const workerPackage = JSON.parse(read("cloudflare-backend/package.json"));

test("the repository has one canonical Cloudflare Worker configuration", () => {
  assert.equal(fs.existsSync(path.join(root, "wrangler.toml")), false);
  assert.equal(workerConfig.name, "aurum-quant-edge");
  assert.equal(workerConfig.main, "src/index.js");
  assert.ok(workerConfig.kv_namespaces.some(({ binding }) => binding === "AURUM_KV"));
  assert.ok(workerConfig.kv_namespaces.some(({ binding }) => binding === "CANDLE_CACHE"));
});

test("root scripts use the same Cloudflare config for dev, deploy and dry-run", () => {
  for (const script of ["dev", "publish", "check-build"]) {
    assert.match(rootPackage.scripts[script], /--config cloudflare-backend\/wrangler\.jsonc/);
  }
  assert.match(workerPackage.scripts.dev, /--config wrangler\.jsonc/);
  assert.match(workerPackage.scripts.deploy, /--config wrangler\.jsonc/);
  assert.match(workerPackage.scripts.check, /--config wrangler\.jsonc/);
});

test("application Worker defaults agree with the canonical Worker name", () => {
  const config = JSON.parse(read("cloudflare-backend/wrangler.jsonc"));
  const expectedHost = `${config.name}.aurum-quant-ai.workers.dev`;
  for (const file of ["server.js", "api-handlers/auto-analyze.js", "api-handlers/history-log.js"]) {
    assert.ok(read(file).includes(expectedHost), `${file} should point at ${expectedHost}`);
  }
});

test("public landing page has canonical, descriptive and social metadata without fabricated ratings", () => {
  const index = read("index.html");
  assert.ok(index.includes("<title>Aurum Quant AI | XAUUSD Gold Analysis &amp; Trading Tools</title>"));
  assert.match(index, /<meta name="description" content="[^"]{80,180}">/);
  assert.ok(index.includes("Aurum Quant AI: XAUUSD analysis and gold trading tools."));
  for (const topic of ["XAUUSD", "XAU/USD", "SMC/ICT", "fair value gaps", "order blocks", "BOS", "CHoCH", "liquidity", "ATR volatility"])
    assert.ok(index.toLowerCase().includes(topic.toLowerCase()), `landing copy should describe ${topic}`);
  assert.ok(index.includes('class="seo-overview"'), "keyword context should be useful visible copy, not hidden metadata");
  assert.ok(index.includes('<link rel="canonical" href="https://aurum-quant-ai.vercel.app/">'));
  assert.ok(index.includes('<meta property="og:image" content="https://aurum-quant-ai.vercel.app/assets/og-aurum-quant-ai.png">'));
  assert.ok(index.includes('<meta name="twitter:card" content="summary_large_image">'));
  const jsonLd = index.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  assert.ok(jsonLd, "WebSite JSON-LD should be present");
  assert.equal(JSON.parse(jsonLd[1]).url, "https://aurum-quant-ai.vercel.app/");
  assert.doesNotMatch(index, /aggregateRating|reviewCount|"ratingValue"/);
  const image = fs.readFileSync(path.join(root, "assets/og-aurum-quant-ai.png"));
  assert.equal(image.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
  assert.equal(image.readUInt32BE(16), 1200);
  assert.equal(image.readUInt32BE(20), 630);
});

test("application utility routes are noindex and crawl files only advertise the canonical landing page", () => {
  for (const file of ["chat.html", "history.html"])
    assert.match(read(file), /<meta name="robots" content="noindex,follow"\s*\/?\s*>/);
  const robots = read("robots.txt");
  assert.ok(robots.includes("User-agent: *"));
  assert.ok(robots.includes("Disallow: /api/"));
  assert.ok(robots.includes("Sitemap: https://aurum-quant-ai.vercel.app/sitemap.xml"));
  const sitemap = read("sitemap.xml");
  assert.ok(sitemap.includes("<loc>https://aurum-quant-ai.vercel.app/</loc>"));
  assert.ok(read("tools/build-vercel.cjs").includes('"robots.txt"'));
  assert.ok(read("tools/build-vercel.cjs").includes('"sitemap.xml"'));
  assert.ok(read("server.js").includes('"/robots.txt", "/sitemap.xml"'));
});

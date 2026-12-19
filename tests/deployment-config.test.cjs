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

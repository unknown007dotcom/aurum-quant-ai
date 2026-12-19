const { appendFileSync } = require("node:fs");
const { spawnSync } = require("node:child_process");

const script = String(process.argv[2] || "").trim();
const label = String(process.argv[3] || script).trim();
if (!/^test:[a-z0-9-]+$/.test(script)) {
  console.error("Provide a valid browser test script name.");
  process.exit(2);
}

const result = spawnSync("npm", ["run", script], {
  encoding: "utf8",
  maxBuffer: 8 * 1024 * 1024,
});
const stdout = result.stdout || "";
const stderr = result.stderr || "";
process.stdout.write(stdout);
process.stderr.write(stderr);
const exitCode = Number.isInteger(result.status) ? result.status : 1;

if (exitCode !== 0 && process.env.GITHUB_ACTIONS === "true") {
  const lines = `${stdout}\n${stderr}`.trim().split(/\r?\n/).slice(-18);
  for (const line of lines) {
    const message = line
      .replace(/%/g, "%25")
      .replace(/\r/g, "%0D")
      .replace(/\n/g, "%0A");
    console.log(`::error title=${label}::${message}`);
  }
}

if (process.env.GITHUB_OUTPUT) {
  appendFileSync(process.env.GITHUB_OUTPUT, `exit_code=${exitCode}\n`);
}
process.exitCode = exitCode;

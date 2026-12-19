// Build Output API packaging: publish only frontend assets; keep server files private.
// AURUM_VERIFY_LIVE_AI=1 gates a release on genuine provider replies. It uses
// existing server credentials, never the one-off diagnostic key.
const fs = require("node:fs/promises");
const path = require("node:path");
const { nodeFileTrace } = require("@vercel/nft");
const ROOT = path.resolve(__dirname, "..");
const OUTPUT = path.resolve(
  process.argv[2] || path.join(ROOT, ".vercel/output"),
);

function responseRecorder() {
  return {
    code: 200,
    data: null,
    headers: {},
    setHeader(name, value) {
      this.headers[name] = value;
    },
    status(code) {
      this.code = code;
      return this;
    },
    json(data) {
      this.data = data;
      return this;
    },
    end() {},
  };
}
async function invoke(handler, route, method, body) {
  const res = responseRecorder();
  await handler(
    {
      method,
      url: `/api/index?__aurum_route=${route}`,
      query: { __aurum_route: route },
      headers: { host: "aurum.internal" },
      body,
    },
    res,
  );
  return res;
}
async function verify(handler) {
  const config = await invoke(handler, "chat", "GET");
  if (
    config.code !== 200 ||
    !config.data.configured ||
    !config.data.models?.length
  )
    throw new Error(
      "Live AI verification: no active server-side configuration.",
    );
  const modelKey = config.data.defaultModelKey;
  const started = Date.now();
  const chat = await invoke(handler, "chat", "POST", {
    // Exercise a real historic browser preference as well as default discovery.
    modelKey: "gpt-oss-default",
    messages: [
      { role: "user", content: "Reply with OK. This is a connectivity test." },
    ],
    settings: { style: "concise", temperature: 0 },
  });
  if (
    chat.code !== 200 ||
    typeof chat.data?.content !== "string" ||
    !chat.data.content.trim() ||
    (!config.data.models.some((model) => model.key === "gpt-oss-default") &&
      chat.data.modelFallbackUsed !== true)
  )
    throw new Error(
      `Live chat verification failed: ${chat.code} ${chat.data?.code || "no_reply"}`,
    );
  console.log(
    "[LIVE-AI] " +
      JSON.stringify({
        check: "chat",
        ok: true,
        model: chat.data.model,
        visibleChars: chat.data.content.length,
        durationMs: Date.now() - started,
      }),
  );
  const analysisStarted = Date.now();
  const analysis = await invoke(handler, "ai-decision", "POST", {
    selectedModelKey: modelKey,
    debateMode: "fast",
    temperature: 0,
    prompt:
      "Connectivity test only. No live market data is supplied. Explain that market data is missing, choose Stay Flat, and use N/A for all price levels. Do not invent any prices. Do not execute or propose an order.",
  });
  if (
    analysis.code !== 200 ||
    analysis.data?.aiUsed !== true ||
    analysis.data?.fallbackUsed !== false
  )
    throw new Error(
      `Live analysis verification failed: ${analysis.code} ${analysis.data?.code || "not_ai_generated"}`,
    );
  const plan = JSON.parse(analysis.data.choices[0].message.content);
  if (
    plan.researcher?.direction !== "Stay Flat" ||
    plan.trader?.entryZone !== "N/A" ||
    !/missing|insufficient|no (?:live )?market data|not (?:supplied|provided|available)/i.test(
      plan.researcher?.summary || "",
    ) ||
    /explain the institutional narrative|you must explicitly reference/i.test(
      plan.researcher?.summary || "",
    )
  )
    throw new Error(
      "Diagnostic analysis did not safely handle missing market data.",
    );
  const reviews = analysis.data.debateResponses || [];
  const distinct = new Set(reviews.map((review) => review.modelId)).size;
  if (
    analysis.data.debatePlanned !== 3 ||
    !reviews.length ||
    reviews.length !== analysis.data.debateSuccessful ||
    distinct !== analysis.data.debateDistinctModels ||
    reviews.some(
      (review) =>
        typeof review.output !== "string" ||
        review.output.trim().split(/\s+/).length < 5 ||
        ["buy", "sell"].includes(review.vote),
    ) ||
    !Number.isFinite(analysis.data.timings?.debateMs) ||
    analysis.data.timings.debateMs > 9000
  )
    throw new Error(
      "Live debate verification failed: genuine bounded reviews are required, not merely a catalog or a working final summary.",
    );
  console.log(
    "[LIVE-AI] " +
      JSON.stringify({
        check: "analysis",
        ok: true,
        model: analysis.data.model,
        aiUsed: true,
        fallbackUsed: false,
        debateAttempted: analysis.data.debateAttempted,
        debateSuccessful: analysis.data.debateSuccessful,
        debateDistinctModels: distinct,
        debateModels: [...new Set(reviews.map((review) => review.modelId))],
        timings: analysis.data.timings,
        direction: plan.researcher.direction,
        durationMs: Date.now() - analysisStarted,
        tradesExecuted: false,
      }),
  );
  let marketData;
  if (process.env.AURUM_VERIFY_LIVE_MARKET === "1") {
    const assertMarketReply = require("./assert-market-reply.cjs");
    const started = Date.now();
    const reply = await invoke(handler, "chat", "POST", {
      modelKey,
      messages: [{ role: "user", content: assertMarketReply.QUESTION }],
      settings: { style: "concise", temperature: 0, marketContext: true },
    });
    if (reply.code !== 200)
      throw new Error(
        `Live market/chat verification failed: ${reply.code} ${reply.data?.code || "no_reply"}`,
      );
    console.log(
      "[LIVE-MARKET-ANSWER] " +
        JSON.stringify({
          marketStatus: reply.data.market?.status,
          quoteTime: reply.data.market?.quote?.time,
          replyExcerpt: reply.data.content?.slice(0, 900),
        }),
    );
    const market = assertMarketReply(reply.data);
    marketData = {
      ok: true,
      provider: market.provider,
      instrument: market.instrument,
      readOnly: true,
      environment: market.environment,
      marketStatus: market.status,
      quoteTime: market.quote.time,
      checkedAt: market.checkedAt,
      mid: market.quote.mid,
      candles: market.candles,
      model: reply.data.model,
      durationMs: Date.now() - started,
    };
    console.log("[LIVE-MARKET] " + JSON.stringify(marketData));
  }
  let terminalSkills;
  if (process.env.AURUM_VERIFY_LIVE_TERMINAL_SKILLS === "1") {
    const {
      liveTerminalRequest,
      assertTerminalSkillsReply,
    } = require("./terminal-skills-live-check.cjs");
    const body = await liveTerminalRequest();
    const started = Date.now();
    const reply = await invoke(handler, "ai-decision", "POST", {
      ...body,
      selectedModelKey: modelKey,
    });
    if (reply.code !== 200)
      throw new Error(
        `Live terminal research verification failed: ${reply.code} ${reply.data?.code || "no_reply"}`,
      );
    terminalSkills = {
      ok: true,
      ...(await assertTerminalSkillsReply(reply.data)),
      durationMs: Date.now() - started,
    };
    console.log("[LIVE-TERMINAL-SKILLS] " + JSON.stringify(terminalSkills));
  }
  return {
    ...(marketData ? { marketData } : {}),
    ...(terminalSkills ? { terminalSkills } : {}),
    checkedAt: new Date().toISOString(),
    sourceRevision: process.env.AURUM_SOURCE_REVISION || null,
    chat: { ok: true, model: chat.data.model, savedSelectionRecovered: true },
    analysis: {
      ok: true,
      model: analysis.data.model,
      aiUsed: true,
      fallbackUsed: false,
      meaningfulAnswer: true,
    },
    debate: {
      ok: true,
      mode: "fast",
      planned: analysis.data.debatePlanned,
      completed: reviews.length,
      distinctModels: distinct,
      models: [...new Set(reviews.map((review) => review.modelId))],
      timings: analysis.data.timings,
    },
    tradesExecuted: false,
  };
}
async function main() {
  if (
    path.basename(OUTPUT) !== "output" ||
    path.basename(path.dirname(OUTPUT)) !== ".vercel"
  )
    throw new Error("Output must be a .vercel/output directory.");
  await fs.rm(OUTPUT, { recursive: true, force: true });
  const staticRoot = path.join(OUTPUT, "static");
  await fs.mkdir(staticRoot, { recursive: true });
  for (const name of [
    "index.html",
    "styles.css",
    "app.js",
    "history.html",
    "history.js",
    "chat.html",
    "chat.css",
    "chat.js",
    "logo.svg",
    "favicon.svg",
    "candle_guide.png",
    "robots.txt",
    "sitemap.xml",
    "assets",
    "modules",
  ])
    await fs.cp(path.join(ROOT, name), path.join(staticRoot, name), {
      recursive: true,
    });
  const functionRoot = path.join(OUTPUT, "functions/api/index.func");
  await fs.mkdir(functionRoot, { recursive: true });
  const { fileList, warnings } = await nodeFileTrace(
    [path.join(ROOT, "api/index.js")],
    { base: ROOT, processCwd: ROOT },
  );
  for (const name of fileList) {
    if (name.startsWith("..") || path.isAbsolute(name))
      throw new Error("Runtime dependency escaped the source root.");
    const destination = path.join(functionRoot, name);
    await fs.mkdir(path.dirname(destination), { recursive: true });
    await fs.copyFile(path.join(ROOT, name), destination);
  }
  const wrapper = `const handler = require('./api/index.js');
module.exports = (req, res) => {
  const url = new URL(req.url, 'http://aurum.internal');
  const route = req.query?.__aurum_route || url.searchParams.get('__aurum_route');
  if (typeof route === 'string' && /^[a-z0-9-]+$/.test(route)) {
    url.pathname = '/api/' + route;
    url.searchParams.delete('__aurum_route');
    req.url = url.pathname + url.search;
    if (req.query) delete req.query.__aurum_route;
  }
  return handler(req, res);
};\n`;
  await fs.writeFile(path.join(functionRoot, "handler.cjs"), wrapper);
  await fs.writeFile(
    path.join(functionRoot, ".vc-config.json"),
    JSON.stringify({
      runtime: "nodejs24.x",
      handler: "handler.cjs",
      launcherType: "Nodejs",
      shouldAddHelpers: true,
      maxDuration: 300,
    }),
  );
  await fs.writeFile(
    path.join(OUTPUT, "config.json"),
    JSON.stringify({
      version: 3,
      routes: [
        { src: "^/api/([^/]+)/?$", dest: "/api/index?__aurum_route=$1" },
        { src: "^/$", dest: "/index.html" },
        { handle: "filesystem" },
      ],
      overrides: Object.fromEntries(
        [
          "chat-store.mjs",
          "chat-stream.mjs",
          "chat-persona.mjs",
          "chat-market-evidence.mjs",
          "chat-news-evidence.mjs",
          "chat-news-panel.mjs",
          "terminal-analysis-skills.mjs",
        ].map((name) => [
          `modules/${name}`,
          { contentType: "application/javascript; charset=utf-8" },
        ]),
      ),
    }),
  );
  const handler = require(path.join(functionRoot, "handler.cjs"));
  const invalid = await invoke(handler, "chat", "POST", { messages: [] });
  if (invalid.code !== 400)
    throw new Error("Packaged API routing validation failed.");
  console.log(
    `Packaged ${fileList.size} runtime files (${warnings.size} optional dependency warnings); static output excludes private server data.`,
  );
  if (
    process.env.AURUM_VERIFY_LIVE_NEWS === "1" ||
    process.env.AURUM_VERIFY_NEWS_ROUTING === "1"
  ) {
    const {
      verifyLiveNews,
      verifyNewsRouting,
      withPackagedNewsApi,
    } = require("./verify-live-news.cjs");
    await withPackagedNewsApi(handler, (origin) =>
      process.env.AURUM_VERIFY_NEWS_ROUTING === "1"
        ? verifyNewsRouting({ origin })
        : verifyLiveNews({
            origin,
            includeChat: process.env.AURUM_VERIFY_NEWS_FEEDS_ONLY !== "1",
          }),
    );
  }
  if (
    process.env.AURUM_VERIFY_CHAT_BASELINE_ORIGIN ||
    process.env.AURUM_VERIFY_LIVE_CHAT_STREAM === "1"
  ) {
    const {
      verifyChatStreaming,
      withPackagedChat,
    } = require("./verify-live-chat-stream.cjs");
    if (process.env.AURUM_VERIFY_CHAT_BASELINE_ORIGIN) {
      // Diagnostic only: a broken existing deployment must not hide results
      // from the candidate. Only public /api/chat is requested, never settings.
      await verifyChatStreaming({
        origin: process.env.AURUM_VERIFY_CHAT_BASELINE_ORIGIN,
        label: "public-baseline",
      });
    }
    if (process.env.AURUM_VERIFY_LIVE_CHAT_STREAM === "1") {
      if (process.env.AURUM_VERIFY_CHAT_MODELS) {
        // Optional, capped catalog-only diagnostics. A model's catalog entry
        // alone is not evidence of a working completion endpoint.
        await withPackagedChat(handler, (origin) =>
          verifyChatStreaming({
            origin,
            label: "catalog-probes",
            requestTimeoutMs: 20000,
            modelIds:
              process.env.AURUM_VERIFY_CHAT_MODELS.split(",").filter(Boolean),
          }),
        );
      }
      const report = await withPackagedChat(handler, (origin) =>
        verifyChatStreaming({ origin, label: "packaged-candidate" }),
      );
      if (!report.ok)
        throw new Error(
          "Live streaming chat verification failed; inspect the safe LIVE-CHAT-STREAM diagnostics.",
        );
    }
  }
  if (
    process.env.AURUM_VERIFY_LIVE_AI === "1" ||
    process.env.AURUM_VERIFY_LIVE_MARKET === "1" ||
    process.env.AURUM_VERIFY_LIVE_TERMINAL_SKILLS === "1"
  ) {
    const report = await verify(handler);
    await fs.writeFile(
      path.join(staticRoot, "ai-release-check.json"),
      JSON.stringify(report),
    );
  }
}
main()
  .then(
    () =>
      new Promise((resolve) =>
        process.stdout.write("Build validation complete.\n", resolve),
      ),
  )
  .then(() => process.exit(0))
  .catch((error) => {
    process.stderr.write(
      String(error.message).replace(/nvapi-[a-z0-9_-]+/gi, "[REDACTED]") + "\n",
      () => process.exit(1),
    );
  });

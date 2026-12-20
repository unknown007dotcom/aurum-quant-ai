const API = "https://aurum-quant-edge.aurum-quant-ai.workers.dev/market-mtf";
const $ = (selector, parent = document) => parent.querySelector(selector);
const root = $("#aurumChart");
if (root) createAurumChart(root);

function createAurumChart(root) {
  root.innerHTML = `
    <div class="aurum-chart-app">
      <div class="aurum-chart-toolbar" role="toolbar" aria-label="Chart tools">
        <div class="chart-tool-group" aria-label="Chart display">
          <button type="button" class="chart-tool active" data-action="candles" aria-pressed="true" title="Candlestick chart">Candles</button>
          <button type="button" class="chart-tool" data-action="line" aria-pressed="false" title="Line chart">Line</button>
        </div>
        <span class="chart-tool-divider" aria-hidden="true"></span>
        <div class="chart-tool-group" aria-label="Indicators">
          <button type="button" class="chart-tool" data-action="ema20" aria-pressed="false">EMA 20</button>
          <button type="button" class="chart-tool" data-action="ema50" aria-pressed="false">EMA 50</button>
          <button type="button" class="chart-tool" data-action="volume" aria-pressed="false">Volume</button>
        </div>
        <span class="chart-tool-divider" aria-hidden="true"></span>
        <div class="chart-tool-group" aria-label="Drawing tools">
          <button type="button" class="chart-tool" data-action="horizontal" aria-pressed="false" title="Click chart to place a horizontal price level">＋ Level</button>
          <button type="button" class="chart-tool" data-action="trendline" aria-pressed="false" title="Click two points to draw a trendline">／ Trend</button>
          <button type="button" class="chart-tool" data-action="clear" title="Remove drawings">Clear</button>
        </div>
        <div class="chart-tool-group chart-tools-right" aria-label="Chart actions">
          <button type="button" class="chart-tool chart-zoom" data-action="zoomout" aria-label="Zoom out" title="Zoom out">−</button>
          <button type="button" class="chart-tool chart-zoom" data-action="zoomin" aria-label="Zoom in" title="Zoom in">＋</button>
          <button type="button" class="chart-tool" data-action="fit" title="Fit all data">Fit</button>
          <button type="button" class="chart-tool" data-action="refresh" title="Reload candles from the market-data feed">Refresh</button>
          <button type="button" class="chart-tool" data-action="csv" title="Download visible candles as CSV">Export CSV</button>
        </div>
      </div>
      <div class="aurum-chart-legend"><span class="chart-symbol">XAU / USD</span><span class="chart-price" data-price>—</span><span class="chart-change" data-change>Waiting for candles</span><span class="chart-live" data-live><i></i> CONNECTING</span><span class="chart-ohlc" data-ohlc>O — &nbsp; H — &nbsp; L — &nbsp; C —</span></div>
      <div class="aurum-chart-stage"><canvas class="aurum-chart-canvas" tabindex="0" role="img" aria-label="Interactive XAU/USD candlestick chart. Use mouse wheel to zoom and drag to pan."></canvas><div class="chart-message" data-message>Loading XAU/USD candles…</div><div class="chart-tooltip" data-tooltip></div></div>
      <div class="aurum-chart-footer"><span data-status>Connecting to market data…</span><span>Drag to pan · Wheel to zoom · Click to inspect</span></div>
    </div>`;

  const canvas = $(".aurum-chart-canvas", root);
  const ctx = canvas.getContext("2d");
  const app = $(".aurum-chart-app", root);
  const message = $("[data-message]", root);
  const tooltip = $("[data-tooltip]", root);
  const status = $("[data-status]", root);
  const candles = [];
  const drawings = loadDrawings();
  const options = { type: "candles", ema20: false, ema50: false, volume: false, mode: "", visible: 90, end: 0, timezone: "Asia/Kolkata", timeframe: "15min", hover: null, drag: null, trendStart: null, quote: null };
  const intervalMs = { "1min": 60_000, "5min": 300_000, "15min": 900_000, "1h": 3_600_000, "4h": 14_400_000, "1day": 86_400_000 };
  const candleIdForTimeframe = { "1min": "5min", "15min": "15min", "1h": "h1", "4h": "4h", "1day": "1day" };
  let quoteRequestInFlight = false;
  let dpr = 1;
  const palette = { text: "#72776f", grid: "rgba(75,83,72,.11)", up: "#16835d", down: "#d05e50", accent: "#c78043", ema20: "#d7963d", ema50: "#4c81b8" };

  function loadDrawings() {
    try { return JSON.parse(localStorage.getItem("aurum-chart-drawings-v1") || "[]").filter((d) => d && ["level", "trend"].includes(d.type)).slice(-100); } catch { return []; }
  }
  function saveDrawings() { try { localStorage.setItem("aurum-chart-drawings-v1", JSON.stringify(drawings)); } catch {} }
  function timestamp(c) {
    if (Number.isFinite(Number(c.time))) return Number(c.time) < 1e12 ? Number(c.time) * 1000 : Number(c.time);
    const raw = c.datetime || c.timestamp || c.date || c.time;
    const parsed = new Date(typeof raw === "string" && /^\d{4}-\d\d-\d\d \d\d/.test(raw) ? `${raw.replace(" ", "T")}Z` : raw).getTime();
    return Number.isFinite(parsed) ? parsed : NaN;
  }
  function normalize(rows) {
    if (!Array.isArray(rows)) return [];
    return rows.map((c) => ({ ...c, timeMs: timestamp(c), open: Number(c.open), high: Number(c.high), low: Number(c.low), close: Number(c.close), volume: Number(c.volume ?? c.tickVolume ?? 0) }))
      .filter((c) => Number.isFinite(c.timeMs) && [c.open, c.high, c.low, c.close].every((n) => Number.isFinite(n) && n > 0) && c.high >= Math.max(c.open, c.close) && c.low <= Math.min(c.open, c.close))
      .sort((a, b) => a.timeMs - b.timeMs).filter((c, i, all) => i === 0 || c.timeMs !== all[i - 1].timeMs);
  }
  function formatPrice(value) { return Number(value).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 3 }); }
  function formatTime(value, full = false) {
    try { return new Intl.DateTimeFormat("en-GB", { timeZone: options.timezone, ...(full ? { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" } : { hour: "2-digit", minute: "2-digit" }) }).format(new Date(value)); }
    catch { return new Date(value).toLocaleString(); }
  }
  function setMessage(text) { message.textContent = text; message.classList.add("visible"); }
  function hideMessage() { message.classList.remove("visible"); }
  function visibleData() { const end = options.end || candles.length; return candles.slice(Math.max(0, end - options.visible), end); }
  function ema(values, period) {
    if (!values.length) return [];
    const k = 2 / (period + 1); let current = values[0];
    return values.map((value, i) => { current = i ? value * k + current * (1 - k) : value; return current; });
  }
  function resize() {
    const rect = canvas.getBoundingClientRect(); if (!rect.width || !rect.height) return;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(rect.width * dpr); canvas.height = Math.floor(rect.height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); draw();
  }
  function draw() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "#fbfcf9"; ctx.fillRect(0, 0, w, h);
    const data = visibleData(); if (!data.length) return;
    const left = 12, right = 66, top = 14, bottom = options.volume ? 48 : 30;
    const plotW = Math.max(20, w - left - right), plotH = Math.max(30, h - top - bottom);
    const high = Math.max(...data.map((c) => c.high)), low = Math.min(...data.map((c) => c.low));
    const pad = Math.max((high - low) * .08, high * .0004); const max = high + pad, min = low - pad;
    const y = (price) => top + (max - price) / (max - min) * plotH;
    const step = plotW / data.length, bodyW = Math.max(1.2, Math.min(13, step * .66));
    ctx.font = "10px Inter, system-ui, sans-serif"; ctx.textAlign = "left"; ctx.textBaseline = "middle";
    for (let i = 0; i <= 5; i++) {
      const gy = top + plotH * i / 5, price = max - (max - min) * i / 5;
      ctx.strokeStyle = palette.grid; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(left, gy); ctx.lineTo(w - right + 4, gy); ctx.stroke();
      ctx.fillStyle = palette.text; ctx.fillText(formatPrice(price), w - right + 10, gy);
    }
    const timeCount = Math.min(6, data.length);
    for (let i = 0; i < timeCount; i++) {
      const ix = Math.round(i * (data.length - 1) / Math.max(1, timeCount - 1)), x = left + (ix + .5) * step;
      ctx.strokeStyle = palette.grid; ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, top + plotH); ctx.stroke();
      ctx.fillStyle = palette.text; ctx.textAlign = "center"; ctx.textBaseline = "top"; ctx.fillText(formatTime(data[ix].timeMs), x, h - bottom + 7);
    }
    if (options.volume) {
      const maxVolume = Math.max(1, ...data.map((c) => c.volume));
      data.forEach((c, i) => { const x = left + (i + .5) * step, vh = c.volume / maxVolume * 34; ctx.fillStyle = c.close >= c.open ? "rgba(22,131,93,.22)" : "rgba(208,94,80,.2)"; ctx.fillRect(x - bodyW / 2, h - 40 - vh, bodyW, vh); });
    }
    if (options.type === "line") {
      ctx.strokeStyle = "#2d6c65"; ctx.lineWidth = 1.7; ctx.beginPath();
      data.forEach((c, i) => { const x = left + (i + .5) * step; i ? ctx.lineTo(x, y(c.close)) : ctx.moveTo(x, y(c.close)); }); ctx.stroke();
      ctx.lineTo(left + (data.length - .5) * step, top + plotH); ctx.lineTo(left + .5 * step, top + plotH); ctx.closePath(); ctx.fillStyle = "rgba(45,108,101,.07)"; ctx.fill();
    } else {
      data.forEach((c, i) => {
        const x = left + (i + .5) * step, rising = c.close >= c.open, color = rising ? palette.up : palette.down;
        ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = Math.max(1, Math.min(1.5, step * .14));
        ctx.beginPath(); ctx.moveTo(x, y(c.high)); ctx.lineTo(x, y(c.low)); ctx.stroke();
        const bodyTop = y(Math.max(c.open, c.close)), bodyH = Math.max(1, Math.abs(y(c.open) - y(c.close)));
        ctx.fillRect(x - bodyW / 2, bodyTop, bodyW, bodyH);
      });
    }
    const drawEma = (period, color) => { if (!options[`ema${period}`]) return; const full = ema(candles.map((c) => c.close), period), offset = candles.length - data.length; ctx.strokeStyle = color; ctx.lineWidth = 1.5; ctx.beginPath(); data.forEach((_, i) => { const x = left + (i + .5) * step, yy = y(full[offset + i]); i ? ctx.lineTo(x, yy) : ctx.moveTo(x, yy); }); ctx.stroke(); };
    drawEma(20, palette.ema20); drawEma(50, palette.ema50);
    drawings.forEach((d) => {
      ctx.strokeStyle = d.type === "level" ? "rgba(199,128,67,.9)" : "rgba(76,129,184,.9)"; ctx.lineWidth = 1.2; ctx.setLineDash([5, 4]); ctx.beginPath();
      if (d.type === "level") { const yy = y(d.price); ctx.moveTo(left, yy); ctx.lineTo(w - right, yy); }
      else { const x1 = left + (d.i1 + .5) * step, x2 = left + (d.i2 + .5) * step; ctx.moveTo(x1, y(d.p1)); ctx.lineTo(x2, y(d.p2)); }
      ctx.stroke(); ctx.setLineDash([]);
    });
    const latest = candles.at(-1), prior = candles.at(-2) || latest, livePrice = options.quote?.price ?? latest.close, change = livePrice - prior.close, pct = prior.close ? change / prior.close * 100 : 0;
    $("[data-price]", root).textContent = formatPrice(livePrice);
    const changeNode = $("[data-change]", root); changeNode.textContent = `${change >= 0 ? "▲" : "▼"} ${Math.abs(change).toFixed(2)} (${Math.abs(pct).toFixed(2)}%)`; changeNode.className = `chart-change ${change >= 0 ? "positive" : "negative"}`;
    $("[data-ohlc]", root).textContent = `O ${formatPrice(latest.open)}  H ${formatPrice(latest.high)}  L ${formatPrice(latest.low)}  C ${formatPrice(latest.close)}`;
    if (options.quote && (options.end || candles.length) === candles.length && livePrice >= min && livePrice <= max) { const yy = y(livePrice); ctx.strokeStyle = "rgba(22,131,93,.72)"; ctx.setLineDash([4, 3]); ctx.beginPath(); ctx.moveTo(left, yy); ctx.lineTo(w - right, yy); ctx.stroke(); ctx.setLineDash([]); }
    if (options.hover !== null && data[options.hover]) {
      const c = data[options.hover]; $("[data-ohlc]", root).textContent = `${formatTime(c.timeMs, true)}  ·  O ${formatPrice(c.open)}  H ${formatPrice(c.high)}  L ${formatPrice(c.low)}  C ${formatPrice(c.close)}`;
      tooltip.textContent = `${formatTime(c.timeMs, true)} | O ${formatPrice(c.open)} H ${formatPrice(c.high)} L ${formatPrice(c.low)} C ${formatPrice(c.close)}`; tooltip.classList.add("visible");
    } else tooltip.classList.remove("visible");
    if (options.hover !== null && options.hover >= 0) {
      const x = left + (options.hover + .5) * step; ctx.strokeStyle = "rgba(91,101,88,.55)"; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, top + plotH); ctx.stroke(); ctx.setLineDash([]);
    }
  }
  function setMode(mode) { options.mode = options.mode === mode ? "" : mode; options.trendStart = null; root.querySelectorAll('[data-action="horizontal"], [data-action="trendline"]').forEach((b) => { const active = b.dataset.action === options.mode; b.classList.toggle("active", active); b.setAttribute("aria-pressed", String(active)); }); canvas.classList.toggle("drawing", !!options.mode); }
  function priceAt(clientY) {
    const data = visibleData(), rect = canvas.getBoundingClientRect(), top = 14, bottom = options.volume ? 48 : 30;
    const high = Math.max(...data.map((c) => c.high)), low = Math.min(...data.map((c) => c.low)), pad = Math.max((high - low) * .08, high * .0004), max = high + pad, min = low - pad;
    return max - ((clientY - rect.top - top) / (rect.height - top - bottom)) * (max - min);
  }
  function indexAt(clientX) { const rect = canvas.getBoundingClientRect(), left = 12, right = 66, step = (rect.width - left - right) / Math.max(1, visibleData().length); return Math.max(0, Math.min(visibleData().length - 1, Math.floor((clientX - rect.left - left) / step))); }
  async function pollLivePrice() {
    if (quoteRequestInFlight || document.hidden || !candles.length) return;
    quoteRequestInFlight = true;
    try {
      const response = await fetch(`${API.replace("/market-mtf", "/live-price")}?symbol=XAU_USD`, { cache: "no-store" });
      if (!response.ok) throw new Error(`Live-price request returned ${response.status}`);
      const payload = await response.json(); const price = Number(payload.price); const timeMs = new Date(payload.time || "").getTime();
      if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(timeMs)) throw new Error("The live-price feed returned an invalid quote.");
      const age = Date.now() - timeMs;
      if (age > 90_000 || age < -30_000) {
        options.quote = null;
        $("[data-live]", root).innerHTML = `<i></i> STALE QUOTE`;
        $("[data-live]", root).className = "chart-live stale";
        status.textContent = `Live quote is stale (${Math.max(0, Math.round(age / 1000))}s old); showing candles only.`;
        draw(); return;
      }
      options.quote = { price, timeMs };
      const duration = intervalMs[options.timeframe] || intervalMs["15min"];
      const bucket = Math.floor(timeMs / duration) * duration;
      const last = candles.at(-1);
      if (bucket >= last.timeMs) {
        if (bucket === last.timeMs) {
          last.close = price; last.high = Math.max(last.high, price); last.low = Math.min(last.low, price); last.complete = false;
        } else {
          const wasAtRightEdge = (options.end || candles.length) === candles.length;
          candles.push({ datetime: new Date(bucket).toISOString(), timeMs: bucket, open: price, high: price, low: price, close: price, volume: 0, complete: false, live: true });
          if (candles.length > 2500) candles.shift();
          if (wasAtRightEdge) options.end = candles.length;
        }
      }
      const timeLabel = formatTime(timeMs, true);
      const liveLabel = $("[data-live]", root); liveLabel.innerHTML = `<i></i> LIVE · ${timeLabel}`; liveLabel.className = "chart-live";
      status.textContent = `Live tick · ${timeLabel} · updates every 10s`;
      draw();
    } catch (error) {
      options.quote = null;
      const liveLabel = $("[data-live]", root); liveLabel.innerHTML = `<i></i> FEED UNAVAILABLE`; liveLabel.className = "chart-live stale";
      status.textContent = `${error.message}; candle updates will resume when quotes return.`; draw();
    } finally { quoteRequestInFlight = false; }
  }

  async function load() {
    const tf = options.timeframe, qs = new URLSearchParams({ symbol: "XAU_USD", entryTf: tf, outputsize: "500" });
    status.textContent = "Loading market candles…";
    try {
      const response = await fetch(`${API}?${qs}`, { cache: "no-store" });
      if (!response.ok) throw new Error(`Market data request returned ${response.status}`);
      const payload = await response.json(); const requestedId = candleIdForTimeframe[options.timeframe] || "entry"; const entry = payload.data?.find((item) => item.id === requestedId) || (options.timeframe === "1min" ? payload.data?.find((item) => item.id === "entry") : null);
      const next = normalize(entry?.values || []); if (!next.length) throw new Error("The feed returned no valid candles for this timeframe.");
      candles.splice(0, candles.length, ...next); options.quote = null; options.end = candles.length; options.visible = Math.min(90, candles.length); hideMessage(); const actualId = entry?.id || requestedId; status.textContent = `${candles.length} candles · ${options.timeframe === "1min" ? "5-minute history (feed limit)" : actualId} · awaiting live tick`; draw(); pollLivePrice();
    } catch (error) { status.textContent = "Market data unavailable"; setMessage(`${error.message} Chart values are never simulated.`); }
  }
  app.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-action]"); if (!button) return;
    const action = button.dataset.action;
    if (["horizontal", "trendline"].includes(action)) { setMode(action); return; }
    if (action === "clear") { drawings.splice(0); saveDrawings(); draw(); return; }
    if (action === "refresh") { load(); return; }
    if (action === "zoomout") options.visible = Math.min(candles.length || 500, options.visible * 1.25);
    if (action === "zoomin") options.visible = Math.max(12, options.visible / 1.25);
    if (action === "fit") { options.visible = Math.max(12, Math.min(500, candles.length)); options.end = candles.length; }
    if (action === "csv") { const rows = visibleData(); const csv = ["time,open,high,low,close,volume", ...rows.map((c) => [new Date(c.timeMs).toISOString(), c.open, c.high, c.low, c.close, c.volume].join(","))].join("\n"); const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" })); a.download = "aurum-xauusd-candles.csv"; a.click(); URL.revokeObjectURL(a.href); }
    if (action === "candles" || action === "line") { options.type = action; app.querySelectorAll('[data-action="candles"], [data-action="line"]').forEach((b) => { const active = b.dataset.action === action; b.classList.toggle("active", active); b.setAttribute("aria-pressed", String(active)); }); }
    if (["ema20", "ema50", "volume"].includes(action)) { options[action] = !options[action]; button.classList.toggle("active", options[action]); button.setAttribute("aria-pressed", String(options[action])); }
    draw();
  });
  canvas.addEventListener("pointerdown", (event) => {
    if (options.mode) {
      const i = indexAt(event.clientX), price = priceAt(event.clientY);
      if (options.mode === "horizontal") { drawings.push({ type: "level", price }); saveDrawings(); setMode(""); draw(); }
      else if (!options.trendStart) { options.trendStart = { i, price }; }
      else { drawings.push({ type: "trend", i1: options.trendStart.i, p1: options.trendStart.price, i2: i, p2: price }); saveDrawings(); setMode(""); draw(); }
      return;
    }
    options.drag = { x: event.clientX, end: options.end || candles.length }; canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener("pointermove", (event) => {
    if (options.drag && event.buttons) { const delta = Math.round((event.clientX - options.drag.x) / Math.max(1, canvas.clientWidth / options.visible)); options.end = Math.max(options.visible, Math.min(candles.length, options.drag.end - delta)); draw(); return; }
    options.hover = indexAt(event.clientX); draw();
  });
  canvas.addEventListener("pointerup", () => { options.drag = null; });
  canvas.addEventListener("pointerleave", () => { options.hover = null; options.drag = null; tooltip.classList.remove("visible"); draw(); });
  canvas.addEventListener("wheel", (event) => { event.preventDefault(); options.visible = Math.max(12, Math.min(500, options.visible * (event.deltaY > 0 ? 1.12 : .89))); options.end = Math.max(options.visible, Math.min(candles.length, options.end || candles.length)); draw(); }, { passive: false });
  canvas.addEventListener("keydown", (event) => { if (event.key === "+" || event.key === "=") options.visible = Math.max(12, options.visible * .85); else if (event.key === "-") options.visible = Math.min(500, options.visible * 1.15); else return; event.preventDefault(); draw(); });
  const observer = new ResizeObserver(resize); observer.observe(canvas);
  window.addEventListener("aurum:timeframe", (event) => { options.timeframe = event.detail || "15min"; load(); });
  window.addEventListener("aurum:timezone", (event) => { options.timezone = event.detail || "UTC"; draw(); });
  window.addEventListener("resize", resize);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) pollLivePrice(); });
  window.setInterval(pollLivePrice, 10_000);
  load();
}

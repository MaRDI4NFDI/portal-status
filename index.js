import { banner, alertsLine, lastDays, barSummary, dayLabel, nextUpdate,
  GRAPH_HOURS, PERCENTILES, averageValue, connectionPoints, connectionStats, latencyPoints, seconds,
  lineSegments, axisTicks, nearestPoint, componentsStatus, flowsStatus } from "./render.js";

const RAW_URL =
  "https://raw.githubusercontent.com/MaRDI4NFDI/portal-status/data/status.json";
const REFRESH_MS = 5 * 60 * 1000;

// ?src= accepts only a same-origin relative path, e.g. sample.json.
function sourceUrl() {
  const src = new URLSearchParams(location.search).get("src");
  if (src && /^[A-Za-z0-9._/-]+$/.test(src) && !src.startsWith("/") &&
      !src.includes("..") && !src.includes("//")) {
    return src;
  }
  return `${RAW_URL}?t=${Date.now()}`;
}

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined && text !== null) e.textContent = text;
  return e;
}

function when(iso, short) {
  const span = el("span", "time");
  if (!iso) { span.textContent = "-"; return span; }
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) { span.textContent = "-"; return span; }
  span.textContent = short
    ? d.toLocaleString([], { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
    : d.toLocaleString();
  span.title = `${d.toISOString().replace(".000Z", "Z")} (UTC)`;
  return span;
}

// Status dot: colour plus glyph plus text label (never colour only).
const DOTS = { ok: ["\u2713", "OK"], down: ["\u2715", "Down"], nodata: ["\u2013", "Unknown"] };

function dot(level) {
  const [glyph, label] = DOTS[level];
  const d = el("span", `dot ${level}`, glyph);
  d.setAttribute("role", "img");
  d.setAttribute("aria-label", label);
  d.title = label;
  return d;
}

// Local time of the last check, shown in the tooltip of today's square.
let lastCheck = null;

function bar(history, key, now) {
  const b = el("div", "bar");
  const days = lastDays(history, key, now);
  b.setAttribute("role", "img");
  b.setAttribute("aria-label", barSummary(days));
  days.forEach((d, n) => {
    const i = el("i", d.colour);
    i.title = dayLabel(d, n === days.length - 1 ? lastCheck : null);
    b.append(i);
  });
  return b;
}

function itemsOf(status, group) {
  return Object.entries(status.items || {}).filter(([, v]) => v && v.group === group);
}

function barRow(status, key, v, now, word) {
  const r = el("div", "row");
  r.append(el("span", "", v.name));
  const st = el("span", "status");
  st.append(dot(v.ok ? "ok" : "down"), document.createTextNode(v.ok ? word[0] : word[1]));
  r.append(st, bar(status.history, key, now));
  return r;
}

function prefectRow(status, key, name, state, now) {
  const r = el("div", "row");
  r.append(el("span", "", name));
  const st = el("span", "status");
  st.append(dot(state.level), document.createTextNode(state.text));
  r.append(st, bar(status.history, key, now));
  if (state.detail) r.append(el("div", "rowdetail", state.detail));
  return r;
}

function renderPrefect(status, now) {
  const c = document.getElementById("prefect");
  c.replaceChildren();
  if (!status || !status.items || !status.items["prefect.components"]) {
    c.append(el("p", "note", "No data"));
    return;
  }
  c.append(
    prefectRow(status, "prefect.components", "All components", componentsStatus(status.items), now),
    prefectRow(status, "prefect.flows", "All flows", flowsStatus(status.items, status.flows), now));
}

const SVG_NS = "http://www.w3.org/2000/svg";

function svg(tag, attrs, text) {
  const e = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (text !== undefined) e.textContent = text;
  return e;
}

const num = (v) => v.toLocaleString("en-US");
const pointTime = (t) => new Date(t).toLocaleString([], {
  weekday: "short", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });

// series: [{ name, cls, value(point) }]; label: text for screen readers; format: of a value.
// average: optional { value, name } drawn as a dashed horizontal line.
function lineChart(points, width, { series, label, format, tickFormat, area, average }) {
  const H = 200, L = 48, R = 14, T = 12, B = 26;
  const end = points[points.length - 1].t;
  const start = end - GRAPH_HOURS * 3600000;
  const ticks = axisTicks(Math.max(average ? average.value : 0,
    ...points.flatMap((p) => series.map((s) => s.value(p)))));
  const max = ticks[ticks.length - 1];
  const x = (t) => L + ((t - start) / (end - start)) * (width - L - R);
  const y = (v) => T + (1 - v / max) * (H - T - B);

  const root = svg("svg", { width, height: H, role: "img", tabindex: "0", class: "chart",
    "aria-label": `${label} Arrow keys read single values.` });
  for (const v of ticks) {
    root.append(svg("line", { x1: L, x2: width - R, y1: y(v), y2: y(v), class: "grid" }),
      svg("text", { x: L - 8, y: y(v) + 4, "text-anchor": "end" }, tickFormat(v)));
  }
  // Local times every 6 hours (12 on narrow screens); midnight shows the day.
  const every = width < 560 ? 12 : 6;
  const tick = new Date(start);
  tick.setHours(0, 0, 0, 0);
  for (; tick.getTime() <= end; tick.setHours(tick.getHours() + every)) {
    const px = x(tick.getTime());
    if (px < L + 16 || px > width - R - 16) continue;
    root.append(svg("text", { x: px, y: H - 6, "text-anchor": "middle" }, tick.getHours() === 0
      ? tick.toLocaleDateString([], { weekday: "short", day: "numeric" })
      : tick.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })));
  }
  if (average) {
    const ay = y(average.value);
    root.append(svg("line", { x1: L, x2: width - R, y1: ay, y2: ay, class: "average" }),
      // Above the line, or below it when the line is near the top of the graph.
      svg("text", { x: width - R, y: ay > T + 14 ? ay - 5 : ay + 15, "text-anchor": "end",
        class: "average-label" }, `${average.name}: ${format(average.value)}`));
  }
  const last = points[points.length - 1];
  for (const { cls, value } of series) {
    const xy = (p) => `${x(p.t).toFixed(1)} ${y(value(p)).toFixed(1)}`;
    const dotAt = (p) => svg("circle", { class: `mark ${cls}`, r: 4, cx: x(p.t), cy: y(value(p)) });
    for (const seg of lineSegments(points)) {
      const d = seg.map((p, i) => `${i ? "L" : "M"}${xy(p)}`).join("");
      if (seg.length === 1) {
        root.append(dotAt(seg[0]));
        continue;
      }
      if (area) {
        root.append(svg("path", { class: `area ${cls}`,
          d: `${d}L${x(seg[seg.length - 1].t).toFixed(1)} ${y(0)}L${x(seg[0].t).toFixed(1)} ${y(0)}Z` }));
      }
      root.append(svg("path", { class: `line ${cls}`, d }));
    }
    root.append(dotAt(last));
  }

  const cross = svg("line", { class: "cross", y1: T, y2: H - B });
  const marks = series.map(({ cls }) => svg("circle", { class: `mark ${cls}`, r: 5 }));
  const tip = el("div", "tip");
  for (const e of [cross, ...marks]) e.style.display = "none";
  tip.hidden = true;
  root.append(cross, ...marks);
  let current = null;
  const show = (p) => {
    current = p;
    for (const e of [cross, ...marks]) e.style.display = p ? "" : "none";
    tip.hidden = !p;
    if (!p) return;
    cross.setAttribute("x1", x(p.t));
    cross.setAttribute("x2", x(p.t));
    series.forEach(({ value }, i) => {
      marks[i].setAttribute("cx", x(p.t));
      marks[i].setAttribute("cy", y(value(p)));
    });
    const values = series.map(({ name, cls, value }) => {
      const v = el("strong", "", format(value(p)));
      if (name) v.prepend(el("i", `key ${cls}`), `${name} `);
      return v;
    });
    tip.replaceChildren(...values, el("span", "", pointTime(p.t)));
    const half = tip.offsetWidth / 2;
    tip.style.left = `${Math.min(Math.max(x(p.t), half), width - half)}px`;
  };
  root.addEventListener("pointermove", (e) => {
    const px = e.clientX - root.getBoundingClientRect().left;
    show(nearestPoint(points, start + ((px - L) / (width - L - R)) * (end - start)));
  });
  root.addEventListener("pointerleave", () => show(null));
  root.addEventListener("focus", () => { if (!current) show(last); });
  root.addEventListener("blur", () => show(null));
  root.addEventListener("keydown", (e) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const i = points.indexOf(current || last) + step;
    show(points[Math.min(Math.max(i, 0), points.length - 1)]);
  });
  tip.setAttribute("aria-live", "polite");
  const wrap = el("div", "chartwrap");
  wrap.append(root, tip);
  return wrap;
}

const CONNECTIONS = {
  series: [{ cls: "single", value: (p) => p.v }],
  format: num, tickFormat: num, area: true,
};

const LATENCY = {
  series: PERCENTILES.map((name, i) => ({ name, cls: name, value: (p) => p.v[i] })),
  format: seconds, tickFormat: (v) => `${v} s`, area: false,
};

// Graphs on the page, by the id of their box; redrawn when the window is resized.
const graphs = new Map();

function drawCharts() {
  for (const [id, { points, options }] of graphs) {
    const box = document.getElementById(id);
    if (box) box.replaceChildren(lineChart(points, box.clientWidth, options));
  }
}

// A card: note, numbers above the graph, optional legend and the graph.
function renderGraph(id, points, note, numbers, options) {
  const c = document.getElementById(id);
  const boxId = `${id}-chart`;
  graphs.delete(boxId);
  c.replaceChildren();
  if (!points.length) {
    c.append(el("p", "note", "No data"));
    return;
  }
  const stats = el("dl", "stats");
  for (const [k, v] of numbers) {
    const d = el("div");
    d.append(el("dt", "", k), el("dd", "", v));
    stats.append(d);
  }
  c.append(el("p", "note", note), stats);
  if (options.series.length > 1) {
    const legend = el("ul", "legend");
    for (const { name, cls } of options.series) {
      const item = el("li", "", name);
      item.prepend(el("i", `key ${cls}`));
      legend.append(item);
    }
    c.append(legend);
  }
  const box = el("div");
  box.id = boxId;
  c.append(box);
  graphs.set(boxId, { points, options });
}

function renderConnections(status) {
  const points = connectionPoints(status && status.connections);
  const s = connectionStats(points);
  const avg = averageValue(status && status.connections_avg_7d);
  const average = avg === null ? null : { value: avg, name: "7-day average" };
  renderGraph("connections", points,
    `HTTPS connections to all portal services, sampled every 15 minutes, last ${GRAPH_HOURS} hours`,
    s ? [["Last check", num(s.latest)], ["Average", num(s.average)],
      ["Lowest", num(s.lowest)], ["Highest", num(s.highest)],
      ...(average ? [["7-day average", num(avg)]] : [])] : [],
    { ...CONNECTIONS, average, label: s ? `Open connections in the last ${GRAPH_HOURS} hours: ` +
      `latest ${s.latest}, average ${s.average}, lowest ${s.lowest}, highest ${s.highest}.` +
      (average ? ` Average of the last 7 days: ${avg}.` : "") : "" });
}

function renderLatency(status) {
  const points = latencyPoints(status && status.latency);
  const latest = points.length ? points[points.length - 1].v : [];
  const numbers = latest.map((v, i) => [`${PERCENTILES[i]}, last check`, seconds(v)]);
  renderGraph("latency", points,
    "Duration of HTTPS requests to all portal services. p50, p95 and p99: 50, 95 and 99 percent " +
    `of the requests took at most this long. Last ${GRAPH_HOURS} hours`,
    numbers,
    { ...LATENCY, label: `Request latency in the last ${GRAPH_HOURS} hours. Latest: ` +
      `${numbers.map(([, v], i) => `${PERCENTILES[i]} ${v}`).join(", ")}.` });
}

function render(status, now) {
  const b = banner(status, now);
  const bn = document.getElementById("banner");
  bn.className = `banner level-${b.level}`;
  bn.textContent = b.text;

  const a = alertsLine(status && status.alerts);
  const al = document.getElementById("alerts");
  al.className = `alerts level-${a.level}`;
  al.textContent = a.text;

  const up = document.getElementById("updated");
  up.className = b.level === "stale" ? "updated stale" : "updated";
  up.replaceChildren();
  const last = el("span", "part", "Last data update: ");
  if (status && status.generated_at) last.append(when(status.generated_at, false));
  else last.append("unknown");
  const next = el("span", "part", "Next data update: ");
  next.append(when(nextUpdate(now).toISOString(), false));
  up.append(last, el("span", "sep", " \u00b7 "), next);

  const gen = status && status.generated_at ? new Date(status.generated_at) : null;
  lastCheck = gen && !Number.isNaN(gen.getTime()) &&
    gen.toISOString().slice(0, 10) === now.toISOString().slice(0, 10)
    ? gen.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    : null;

  const pub = document.getElementById("public");
  pub.replaceChildren();
  try {
    renderPrefect(status, now);
  } catch (e) {
    document.getElementById("prefect").replaceChildren(el("p", "note", "No data"));
  }
  for (const [id, draw] of [["connections", renderConnections], ["latency", renderLatency]]) {
    try {
      draw(status);
    } catch (e) {
      graphs.delete(`${id}-chart`);
      document.getElementById(id).replaceChildren(el("p", "note", "No data"));
    }
  }
  drawCharts();
  if (!status) return;

  for (const [k, v] of itemsOf(status, "public")) {
    pub.append(barRow(status, k, v, now, ["online", "offline"]));
  }
}

async function refresh() {
  let status = null;
  try {
    const r = await fetch(sourceUrl(), { cache: "no-store" });
    if (r.ok) status = await r.json();
  } catch (e) {
    status = null;
  }
  try {
    render(status, new Date());
  } catch (e) {
    console.error(e);
  }
}

window.addEventListener("resize", drawCharts);
refresh();
setInterval(refresh, REFRESH_MS);

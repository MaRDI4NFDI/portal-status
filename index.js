import { banner, alertsLine, lastDays, barSummary, dayLabel, nextUpdate,
  CONNECTION_HOURS, connectionPoints, connectionStats, lineSegments, axisTicks, nearestPoint,
  componentsStatus, flowsStatus } from "./render.js";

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
  return Object.entries(status.items || {}).filter(([, v]) => v.group === group);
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

function connectionsChart(points, width) {
  const H = 200, L = 48, R = 14, T = 12, B = 26;
  const end = points[points.length - 1].t;
  const start = end - CONNECTION_HOURS * 3600000;
  const ticks = axisTicks(Math.max(...points.map((p) => p.v)));
  const max = ticks[ticks.length - 1];
  const x = (t) => L + ((t - start) / (end - start)) * (width - L - R);
  const y = (v) => T + (1 - v / max) * (H - T - B);

  const s = connectionStats(points);
  const root = svg("svg", { width, height: H, role: "img", tabindex: "0", class: "chart",
    "aria-label": `Open connections in the last ${CONNECTION_HOURS} hours: latest ${s.latest}, ` +
      `average ${s.average}, lowest ${s.lowest}, highest ${s.highest}. Arrow keys read single values.` });
  for (const v of ticks) {
    root.append(svg("line", { x1: L, x2: width - R, y1: y(v), y2: y(v), class: "grid" }),
      svg("text", { x: L - 8, y: y(v) + 4, "text-anchor": "end" }, num(v)));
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
  for (const seg of lineSegments(points)) {
    const d = seg.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)} ${y(p.v).toFixed(1)}`).join("");
    if (seg.length > 1) {
      root.append(svg("path", { class: "area",
        d: `${d}L${x(seg[seg.length - 1].t).toFixed(1)} ${y(0)}L${x(seg[0].t).toFixed(1)} ${y(0)}Z` }));
      root.append(svg("path", { class: "line", d }));
    } else {
      root.append(svg("circle", { class: "mark", r: 4, cx: x(seg[0].t), cy: y(seg[0].v) }));
    }
  }
  const last = points[points.length - 1];
  root.append(svg("circle", { class: "mark", r: 4, cx: x(last.t), cy: y(last.v) }));

  const cross = svg("line", { class: "cross", y1: T, y2: H - B });
  const mark = svg("circle", { class: "mark", r: 5 });
  const tip = el("div", "tip");
  for (const e of [cross, mark]) e.style.display = "none";
  tip.hidden = true;
  root.append(cross, mark);
  let current = null;
  const show = (p) => {
    current = p;
    for (const e of [cross, mark]) e.style.display = p ? "" : "none";
    tip.hidden = !p;
    if (!p) return;
    cross.setAttribute("x1", x(p.t));
    cross.setAttribute("x2", x(p.t));
    mark.setAttribute("cx", x(p.t));
    mark.setAttribute("cy", y(p.v));
    tip.replaceChildren(el("strong", "", num(p.v)), el("span", "", pointTime(p.t)));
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

let shown = [];

function drawChart() {
  const box = document.getElementById("connections-chart");
  if (box && shown.length) box.replaceChildren(connectionsChart(shown, box.clientWidth));
}

function renderConnections(status) {
  const c = document.getElementById("connections");
  c.replaceChildren();
  shown = connectionPoints(status && status.connections);
  const s = connectionStats(shown);
  if (!s) {
    c.append(el("p", "note", "No data"));
    return;
  }
  c.append(el("p", "note",
    `HTTPS connections to all portal services, sampled every 15 minutes, last ${CONNECTION_HOURS} hours`));
  const stats = el("dl", "stats");
  for (const [k, v] of [["Last check", s.latest], ["Average", s.average],
    ["Lowest", s.lowest], ["Highest", s.highest]]) {
    const d = el("div");
    d.append(el("dt", "", k), el("dd", "", num(v)));
    stats.append(d);
  }
  const box = el("div");
  box.id = "connections-chart";
  c.append(stats, box);
  drawChart();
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
  renderPrefect(status, now);
  try {
    renderConnections(status);
  } catch (e) {
    document.getElementById("connections").replaceChildren(el("p", "note", "No data"));
  }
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
  render(status, new Date());
}

window.addEventListener("resize", drawChart);
refresh();
setInterval(refresh, REFRESH_MS);

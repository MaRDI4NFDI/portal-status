import { banner, alertsLine, lastDays, barSummary, dayLabel, nextUpdate } from "./render.js";

const RAW_URL =
  "https://raw.githubusercontent.com/MaRDI4NFDI/portal-status/data/status.json";
const REFRESH_MS = 10 * 60 * 1000;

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
function dot(ok) {
  const d = el("span", `dot ${ok ? "ok" : "down"}`, ok ? "\u2713" : "\u2715");
  d.setAttribute("role", "img");
  d.setAttribute("aria-label", ok ? "OK" : "Down");
  d.title = ok ? "OK" : "Down";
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
  st.append(dot(v.ok), document.createTextNode(v.ok ? word[0] : word[1]));
  r.append(st, bar(status.history, key, now));
  return r;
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

refresh();
setInterval(refresh, REFRESH_MS);

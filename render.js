// Pure helpers for the status page. No DOM access.

export const STALE_MS = 45 * 60 * 1000;

export function isStale(generatedAt, now) {
  const t = Date.parse(generatedAt);
  if (Number.isNaN(t)) return true;
  return now.getTime() - t > STALE_MS;
}

export function banner(status, now) {
  if (!status || typeof status !== "object") {
    return { level: "missing", text: "Status data unavailable" };
  }
  if (isStale(status.generated_at, now)) {
    return { level: "stale", text: "Status data is outdated" };
  }
  // The workflow server is internal and does not change the banner.
  const items = Object.values(status.items || {}).filter((i) => !i || i.group !== "prefect");
  // Without any item nothing was checked, so nothing can be reported as operational.
  if (!items.length) return { level: "missing", text: "Status data unavailable" };
  if (items.some((i) => !i || i.ok !== true)) {
    return { level: "down", text: "Partial outage" };
  }
  if (status.alerts && status.alerts.critical > 0) {
    return { level: "critical", text: "Critical alerts active" };
  }
  return { level: "ok", text: "All systems operational" };
}

export function alertsLine(alerts) {
  if (!alerts || typeof alerts.warning !== "number" || typeof alerts.critical !== "number") {
    return { level: "unknown", text: "Active alerts: unknown" };
  }
  const level = alerts.critical > 0 ? "critical" : alerts.warning > 0 ? "warning" : "ok";
  return {
    level,
    text: `Active alerts: ${alerts.warning} warning, ${alerts.critical} critical`,
  };
}

export function dayColour(sample) {
  if (!Array.isArray(sample) || !sample[1]) return "nodata";
  const [ok, total] = sample;
  if (ok >= total) return "ok";
  if (ok <= 0) return "down";
  return "partial";
}

const isoDay = (d) => d.toISOString().slice(0, 10);

export function lastDays(history, key, today, n = 30) {
  const series = (history && history[key]) || {};
  const base = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  const out = [];
  for (let i = n - 1; i >= 0; i--) {
    const date = isoDay(new Date(base - i * 86400000));
    const sample = series[date];
    const [ok, total] = Array.isArray(sample) ? sample : [0, 0];
    out.push({ date, colour: dayColour(sample), ok, total });
  }
  return out;
}

const DAY_TEXT = { ok: "fully up", partial: "partly down", down: "down", nodata: "no data" };

// lastCheck (e.g. "22:05") is given for today's square only; the day is then not complete.
export function dayLabel(day, lastCheck) {
  let s = `${day.date}: ${DAY_TEXT[day.colour]}`;
  if (day.colour === "nodata" || !day.total) return s;
  const soFar = lastCheck ? " so far" : "";
  if (day.total === 1) s += `, 1 check${soFar}, ${day.ok ? "OK" : "not OK"}`;
  else if (day.ok === day.total) s += `, all ${day.total} checks${soFar} OK`;
  else s += `, ${day.ok} of ${day.total} checks${soFar} OK`;
  if (lastCheck) s += `, last check ${lastCheck}`;
  return s;
}

export function barSummary(days) {
  const n = (c) => days.filter((d) => d.colour === c).length;
  let s = `${days.length}-day history, ${n("ok")} of ${days.length} days fully up`;
  if (n("partial")) s += `, ${n("partial")} partly down`;
  if (n("down")) s += `, ${n("down")} down`;
  if (n("nodata")) s += `, ${n("nodata")} without data`;
  return s;
}

// The CronJob runs at these minutes of every hour; the next data update is the next such time.
export const UPDATE_MINUTES = [5, 20, 35, 50];

export function nextUpdate(now) {
  const t = new Date(now.getTime());
  t.setUTCSeconds(0, 0);
  const minute = UPDATE_MINUTES.find((m) => m > t.getUTCMinutes());
  if (minute === undefined) t.setUTCHours(t.getUTCHours() + 1, UPDATE_MINUTES[0]);
  else t.setUTCMinutes(minute);
  return t;
}

// Graphs: samples of the last GRAPH_HOURS hours, one every 15 minutes.
export const GRAPH_HOURS = 48;
const GAP_MS = 25 * 60 * 1000; // a missing sample interrupts the line

const lastHours = (points) => {
  points.sort((a, b) => a.t - b.t);
  if (!points.length) return points;
  const start = points[points.length - 1].t - GRAPH_HOURS * 3600000;
  return points.filter((p) => p.t >= start);
};

export function connectionPoints(connections) {
  if (!Array.isArray(connections)) return [];
  return lastHours(connections
    .filter((c) => Array.isArray(c) && Number.isFinite(c[1]) && !Number.isNaN(Date.parse(c[0])))
    .map(([t, v]) => ({ t: Date.parse(t), v })));
}

// Request latency: "v" holds the seconds of every percentile, in this order.
export const PERCENTILES = ["p50", "p95", "p99"];

export function latencyPoints(latency) {
  if (!Array.isArray(latency)) return [];
  return lastHours(latency
    .filter((l) => Array.isArray(l) && !Number.isNaN(Date.parse(l[0])) &&
      PERCENTILES.every((_, i) => Number.isFinite(l[i + 1])))
    .map(([t, ...v]) => ({ t: Date.parse(t), v: v.slice(0, PERCENTILES.length) })));
}

export function seconds(v) {
  return `${v < 1 ? v.toFixed(2) : v.toFixed(1)} s`;
}

// Average of the last 7 days (connections_avg_7d); null when missing or not a number.
export function averageValue(v) {
  return Number.isFinite(v) && v >= 0 ? v : null;
}

export function connectionStats(points) {
  if (!points.length) return null;
  const values = points.map((p) => p.v);
  return {
    latest: values[values.length - 1],
    average: Math.round(values.reduce((a, b) => a + b, 0) / values.length),
    highest: Math.max(...values),
    lowest: Math.min(...values),
  };
}

// Runs of points without a missing sample in between.
export function lineSegments(points) {
  const out = [];
  points.forEach((p, i) => {
    if (i === 0 || p.t - points[i - 1].t > GAP_MS) out.push([]);
    out[out.length - 1].push(p);
  });
  return out;
}

// Clean axis values from 0 to at least max, in at most 5 steps.
export function axisTicks(max) {
  const top = Math.max(max, 1);
  const base = 10 ** Math.floor(Math.log10(top));
  const step = Math.max(1, [0.2, 0.25, 0.5, 1, 2].map((m) => m * base)
    .find((s) => Number.isInteger(s) && s * 5 >= top) || 1);
  const ticks = [];
  for (let v = 0; v < top + step; v += step) ticks.push(v);
  return ticks;
}

export function nearestPoint(points, t) {
  return points.reduce((best, p) =>
    (!best || Math.abs(p.t - t) < Math.abs(best.t - t) ? p : best), null);
}

// Workflow server. "ok" is null when the state could not be determined.
const stateLevel = (ok) => (ok === true ? "ok" : ok === false ? "down" : "nodata");

export function componentsStatus(items) {
  const all = items || {};
  const item = all["prefect.components"];
  const level = stateLevel(item && item.ok);
  const parts = Object.entries(all)
    .filter(([k]) => k.startsWith("prefect.") && k !== "prefect.components" && k !== "prefect.flows")
    .map(([, v]) => v)
    .filter(Boolean);
  const names = (ok) => parts.filter((p) => p.ok === ok).map((p) => p.name).join(", ");
  if (level === "ok") return { level, text: "up" };
  if (level === "down") {
    const down = names(false);
    return { level, text: down ? `down (${down})` : "down" };
  }
  const unknown = names(null);
  return { level, text: unknown ? `unknown (${unknown})` : "unknown" };
}

export function flowsStatus(items, flows) {
  const item = (items || {})["prefect.flows"];
  if (!item || !flows) return { level: "nodata", text: "unknown", detail: null };
  const counts = ["total", "ok", "last_ok", "scheduled", "late"];
  if (!counts.every((k) => Number.isFinite(flows[k]))) {
    return { level: "nodata", text: "unknown", detail: null };
  }
  if (!flows.total) return { level: "nodata", text: "no scheduled flows", detail: null };
  const errors = flows.total - flows.ok;
  return {
    level: stateLevel(item.ok),
    text: errors ? `${errors} error${errors === 1 ? "" : "s"}` : "up",
    detail: `${flows.last_ok} of ${flows.total} last runs OK \u00b7 ` +
      `${flows.scheduled} of ${flows.total} scheduled \u00b7 ${flows.late} late`,
  };
}

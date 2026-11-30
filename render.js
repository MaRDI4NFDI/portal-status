// Pure helpers for the status page. No DOM access.

export const STALE_MS = 2.5 * 3600 * 1000;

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
  const items = Object.values(status.items || {});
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
  if (day.total === 1) s += `, 1 hourly check${soFar}, ${day.ok ? "OK" : "not OK"}`;
  else if (day.ok === day.total) s += `, all ${day.total} hourly checks${soFar} OK`;
  else s += `, ${day.ok} of ${day.total} hourly checks${soFar} OK`;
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

// The CronJob runs at minute 5 of every hour (UTC); the next data update is the next such time.
export const UPDATE_MINUTE = 5;

export function nextUpdate(now) {
  const t = new Date(now.getTime());
  t.setUTCSeconds(0, 0);
  t.setUTCMinutes(UPDATE_MINUTE);
  if (t <= now) t.setUTCHours(t.getUTCHours() + 1);
  return t;
}

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  STALE_MS, isStale, banner, alertsLine, dayColour, lastDays, barSummary, dayLabel,
  nextUpdate, connectionPoints, connectionStats, lineSegments, axisTicks, nearestPoint,
  componentsStatus, flowsStatus, latencyPoints, seconds, averageValue,
} from "../render.js";

const now = new Date("2026-11-26T18:00:00Z");
const ago = (min) => new Date(now.getTime() - min * 60000).toISOString();
const fresh = (items = { a: { ok: true } }) => ({ generated_at: ago(10), items });

test("stale constant is 45 minutes", () => {
  assert.equal(STALE_MS, 45 * 60 * 1000);
});

test("isStale boundary", () => {
  assert.equal(isStale(ago(44), now), false);
  assert.equal(isStale(ago(46), now), true);
});

test("test_banner_when_data_missing", () => {
  assert.deepEqual(banner(null, now), { level: "missing", text: "Status data unavailable" });
});

test("banner stale wins over down", () => {
  const s = { generated_at: ago(200), items: { a: { ok: false } } };
  assert.deepEqual(banner(s, now), { level: "stale", text: "Status data is outdated" });
});

test("banner reports critical alerts, not warnings", () => {
  const withAlerts = (warning, critical) => ({ ...fresh(), alerts: { warning, critical } });
  assert.deepEqual(banner(withAlerts(0, 1), now),
    { level: "critical", text: "Critical alerts active" });
  assert.equal(banner(withAlerts(3, 0), now).level, "ok");
  assert.equal(banner({ ...fresh(), alerts: null }, now).level, "ok");
});

test("banner outage and stale win over critical alerts", () => {
  const alerts = { warning: 0, critical: 1 };
  assert.equal(banner({ ...fresh({ a: { ok: false } }), alerts }, now).text, "Partial outage");
  assert.equal(banner({ ...fresh(), generated_at: ago(200), alerts }, now).level, "stale");
});

test("alertsLine", () => {
  assert.deepEqual(alertsLine({ warning: 1, critical: 0 }),
    { level: "warning", text: "Active alerts: 1 warning, 0 critical" });
  assert.deepEqual(alertsLine({ warning: 0, critical: 2 }),
    { level: "critical", text: "Active alerts: 0 warning, 2 critical" });
  assert.equal(alertsLine({ warning: 1, critical: 1 }).level, "critical");
  assert.equal(alertsLine({ warning: 0, critical: 0 }).level, "ok");
  assert.deepEqual(alertsLine(null),
    { level: "unknown", text: "Active alerts: unknown" });
});

test("dayColour", () => {
  assert.equal(dayColour([24, 24]), "ok");
  assert.equal(dayColour([20, 24]), "partial");
  assert.equal(dayColour([0, 24]), "down");
});

test("test_day_colour_no_samples_is_grey", () => {
  assert.equal(dayColour(undefined), "nodata");
  assert.equal(dayColour([0, 0]), "nodata");
});

test("lastDays", () => {
  const today = new Date("2026-11-26T18:00:00Z");
  const days = lastDays({ k: { "2026-11-26": [1, 1], "2026-11-25": [0, 2] } }, "k", today);
  assert.equal(days.length, 30);
  assert.equal(days[29].date, "2026-11-26");
  assert.equal(days[29].colour, "ok");
  assert.equal(days[28].colour, "down");
  assert.equal(days[0].date, "2026-10-28");
  assert.equal(days[0].colour, "nodata");
  assert.equal(lastDays({}, "missing", today).length, 30);
});

test("barSummary", () => {
  const days = [
    ...Array.from({ length: 28 }, () => ({ colour: "ok" })),
    { colour: "partial" }, { colour: "down" },
  ];
  assert.equal(barSummary(days), "30-day history, 28 of 30 days fully up, 1 partly down, 1 down");
  assert.equal(barSummary([{ colour: "nodata" }, { colour: "ok" }]),
    "2-day history, 1 of 2 days fully up, 1 without data");
});

test("dayLabel", () => {
  assert.equal(dayLabel({ date: "2026-11-25", colour: "ok" }), "2026-11-25: fully up");
  assert.equal(dayLabel({ date: "2026-11-25", colour: "partial" }), "2026-11-25: partly down");
  assert.equal(dayLabel({ date: "2026-11-25", colour: "down" }), "2026-11-25: down");
  assert.equal(dayLabel({ date: "2026-11-25", colour: "nodata" }), "2026-11-25: no data");
});

test("lastDays carries the check counts", () => {
  const today = new Date("2026-11-26T12:00:00Z");
  const days = lastDays({ k: { "2026-11-26": [7, 8] } }, "k", today);
  assert.deepEqual(days.at(-1), { date: "2026-11-26", colour: "partial", ok: 7, total: 8 });
  assert.deepEqual(days.at(-2), { date: "2026-11-25", colour: "nodata", ok: 0, total: 0 });
});

test("dayLabel with check counts", () => {
  assert.equal(dayLabel({ date: "2026-11-25", colour: "ok", ok: 24, total: 24 }),
    "2026-11-25: fully up, all 24 checks OK");
  assert.equal(dayLabel({ date: "2026-11-25", colour: "partial", ok: 21, total: 24 }),
    "2026-11-25: partly down, 21 of 24 checks OK");
  assert.equal(dayLabel({ date: "2026-11-25", colour: "down", ok: 0, total: 24 }),
    "2026-11-25: down, 0 of 24 checks OK");
});

test("dayLabel for today (so far, last check)", () => {
  assert.equal(dayLabel({ date: "2026-11-26", colour: "ok", ok: 8, total: 8 }, "22:05"),
    "2026-11-26: fully up, all 8 checks so far OK, last check 22:05");
  assert.equal(dayLabel({ date: "2026-11-26", colour: "partial", ok: 7, total: 8 }, "22:05"),
    "2026-11-26: partly down, 7 of 8 checks so far OK, last check 22:05");
  assert.equal(dayLabel({ date: "2026-11-26", colour: "ok", ok: 1, total: 1 }, "22:05"),
    "2026-11-26: fully up, 1 check so far, OK, last check 22:05");
  assert.equal(dayLabel({ date: "2026-11-25", colour: "nodata", ok: 0, total: 0 }, "22:05"),
    "2026-11-25: no data");
});

test("nextUpdate: next of the four times per hour", () => {
  const next = (s) => nextUpdate(new Date(s)).toISOString();
  assert.equal(next("2026-11-26T21:04:59Z"), "2026-11-26T21:05:00.000Z");
  assert.equal(next("2026-11-26T21:05:00Z"), "2026-11-26T21:20:00.000Z");
  assert.equal(next("2026-11-26T21:34:30Z"), "2026-11-26T21:35:00.000Z");
  assert.equal(next("2026-11-26T21:36:00Z"), "2026-11-26T21:50:00.000Z");
  assert.equal(next("2026-11-26T23:50:00Z"), "2026-11-27T00:05:00.000Z");
});

test("banner ok only when every item is ok", () => {
  assert.deepEqual(banner(fresh(), now), { level: "ok", text: "All systems operational" });
  assert.deepEqual(banner(fresh({ a: { ok: true }, b: { ok: false } }), now),
    { level: "down", text: "Partial outage" });
  assert.equal(banner(fresh({ a: {} }), now).level, "down");
});

test("banner is not ok without items", () => {
  assert.equal(banner(fresh({}), now).level, "missing");
});

test("connectionPoints sorts and drops invalid samples", () => {
  const p = connectionPoints([["2026-11-30T16:05:00Z", 5], ["2026-11-30T15:05:00Z", 3],
    ["bad", 1], ["2026-11-30T14:05:00Z", null], null]);
  assert.deepEqual(p.map((q) => q.v), [3, 5]);
  assert.deepEqual(connectionPoints(null), []);
  assert.deepEqual(connectionPoints(undefined), []);
});

test("connectionStats", () => {
  const p = [{ t: 1, v: 10 }, { t: 2, v: 30 }, { t: 3, v: 21 }];
  assert.deepEqual(connectionStats(p), { latest: 21, average: 20, highest: 30, lowest: 10 });
  assert.equal(connectionStats([]), null);
});

test("lineSegments breaks the line at a missing sample", () => {
  const q = 15 * 60000;
  const p = [0, q, 3 * q, 4 * q].map((t) => ({ t, v: 1 }));
  assert.deepEqual(lineSegments(p).map((s) => s.length), [2, 2]);
  assert.deepEqual(lineSegments([]), []);
});

test("axisTicks covers the maximum with clean steps", () => {
  assert.deepEqual(axisTicks(3698), [0, 1000, 2000, 3000, 4000]);
  for (const m of [0, 1, 3, 7, 10, 99, 167, 1000, 1615, 9999]) {
    const t = axisTicks(m);
    assert.ok(t[0] === 0 && t[t.length - 1] >= m, `covers ${m}`);
    assert.ok(t.length >= 2 && t.length <= 7, `${m}: ${t}`);
    assert.ok(t.every(Number.isInteger), `${m}: ${t}`);
  }
});

test("nearestPoint", () => {
  const p = [{ t: 0, v: 1 }, { t: 10, v: 2 }];
  assert.equal(nearestPoint(p, 6).v, 2);
  assert.equal(nearestPoint([], 6), null);
});

test("connectionPoints keeps the last 48 hours", () => {
  const p = connectionPoints([["2026-11-28T16:04:00Z", 1], ["2026-11-28T16:05:00Z", 2],
    ["2026-11-30T16:05:00Z", 3]]);
  assert.deepEqual(p.map((q) => q.v), [2, 3]);
});

const prefect = (over = {}) => {
  const ok = { server: true, worker: true, database: true, scheduler: true,
    components: true, flows: true, ...over };
  const name = { server: "Server", worker: "Worker", database: "Database", scheduler: "Scheduler" };
  return Object.fromEntries(Object.entries(ok).map(([k, v]) =>
    [`prefect.${k}`, { group: "prefect", name: name[k] || k, ok: v }]));
};

test("the workflow server does not change the banner", () => {
  const s = fresh({ a: { group: "public", ok: true },
    ...prefect({ worker: false, components: false, flows: null }) });
  assert.equal(banner(s, now).level, "ok");
  assert.equal(banner(fresh(prefect()), now).level, "missing");
});

test("componentsStatus", () => {
  assert.deepEqual(componentsStatus(prefect()), { level: "ok", text: "up" });
  assert.deepEqual(componentsStatus(prefect({ worker: false, database: null, components: false })),
    { level: "down", text: "down (Worker)" });
  assert.deepEqual(componentsStatus(prefect({ scheduler: null, components: null })),
    { level: "nodata", text: "unknown (Scheduler)" });
  assert.deepEqual(componentsStatus(undefined), { level: "nodata", text: "unknown" });
  assert.deepEqual(componentsStatus({ ...prefect({ components: false }), "prefect.worker": null }),
    { level: "down", text: "down" });
});

test("flowsStatus", () => {
  const f = { total: 6, last_ok: 5, scheduled: 6, late: 0, ok: 5 };
  assert.deepEqual(flowsStatus(prefect({ flows: false }), f), { level: "down", text: "1 error",
    detail: "5 of 6 last runs OK \u00b7 6 of 6 scheduled \u00b7 0 late" });
  assert.equal(flowsStatus(prefect(), { ...f, last_ok: 6, ok: 6 }).text, "up");
  assert.equal(flowsStatus(prefect({ flows: null }), null).text, "unknown");
  assert.equal(flowsStatus(prefect({ flows: null }), { ...f, total: 0 }).text, "no scheduled flows");
  for (const k of ["ok", "total", "last_ok", "scheduled", "late"]) {
    assert.deepEqual(flowsStatus(prefect(), { ...f, [k]: undefined }),
      { level: "nodata", text: "unknown", detail: null }, k);
  }
  assert.equal(flowsStatus(prefect(), { ...f, ok: null }).text, "unknown");
});

test("latencyPoints sorts, limits to 48 hours and drops incomplete samples", () => {
  const p = latencyPoints([["2026-11-30T16:05:00Z", 0.1, 1, 10],
    ["2026-11-30T15:05:00Z", 0.2, 2, 5], ["2026-11-27T15:05:00Z", 1, 1, 1],
    ["2026-11-30T14:05:00Z", 0.1, 1], ["2026-11-30T13:05:00Z", 0.1, null, 2], ["bad", 1, 1, 1], null]);
  assert.deepEqual(p.map((q) => q.v), [[0.2, 2, 5], [0.1, 1, 10]]);
  assert.deepEqual(latencyPoints(null), []);
  assert.deepEqual(latencyPoints(undefined), []);
});

test("seconds", () => {
  assert.deepEqual([0.059, 0.916, 1, 10].map(seconds), ["0.06 s", "0.92 s", "1.0 s", "10.0 s"]);
});

test("averageValue accepts only finite non-negative numbers", () => {
  assert.equal(averageValue(1235), 1235);
  assert.equal(averageValue(0), 0);
  for (const bad of [null, undefined, "12", NaN, Infinity, -1, {}]) {
    assert.equal(averageValue(bad), null);
  }
});

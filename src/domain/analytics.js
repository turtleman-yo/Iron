import { resultCounts } from './actual.js';
import { getCompletedSessions } from "./history.js";
import { getSessionSummary } from "./progress.js";

export const ANALYTICS_PERIODS = ["week", "month", "all"];

function midnight(value) {
  const date = new Date(value);
  date.setHours(0, 0, 0, 0);
  return date;
}

function dayKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

// Календарное расстояние: переходы летнего времени не превращают сутки в 23/25 долей дня.
function dayNumber(date) {
  const utc = new Date(0);
  utc.setUTCFullYear(date.getFullYear(), date.getMonth(), date.getDate());
  return utc.getTime() / 86400000;
}

export function getPeriodBounds(period, now = new Date()) {
  if (!ANALYTICS_PERIODS.includes(period)) throw new Error("Неизвестный период аналитики.");
  const clock = new Date(now);
  if (!Number.isFinite(clock.getTime())) throw new Error("Некорректное время расчёта.");
  const today = midnight(clock);
  if (period === "all") return { start: null, end: null, today, now: clock };
  const start = midnight(clock);
  if (period === "week") start.setDate(start.getDate() - (start.getDay() + 6) % 7);
  else start.setDate(1);
  const end = new Date(start);
  if (period === "week") end.setDate(end.getDate() + 7);
  else end.setMonth(end.getMonth() + 1);
  return { start, end, today, now: clock };
}

function chartBins(start, today, activeDates, monthly) {
  if (!start) return [];
  const counts = new Map();
  for (const key of activeDates) {
    const bucket = monthly ? key.slice(0, 7) : key;
    counts.set(bucket, (counts.get(bucket) ?? 0) + 1);
  }
  const cursor = new Date(start);
  if (monthly) cursor.setDate(1);
  const bins = [];
  while (cursor <= today) {
    const key = monthly ? dayKey(cursor).slice(0, 7) : dayKey(cursor);
    bins.push({ key, startedAt: cursor.toISOString(), activeDays: counts.get(key) ?? 0 });
    if (monthly) cursor.setMonth(cursor.getMonth() + 1);
    else cursor.setDate(cursor.getDate() + 1);
  }
  return bins;
}

// Только проверенные снимки, без чтения/записи хранилища и без обращения к каталогу.
export function getAnalytics(sessions, period = "month", now = new Date()) {
  if (new Set(sessions.map((s) => s.id)).size !== sessions.length) {
    throw new Error("Повторяющиеся идентификаторы занятий.");
  }
  const bounds = getPeriodBounds(period, now);
  const completed = getCompletedSessions(sessions);
  const futureCount = completed.filter((s) => Date.parse(s.completedAt) > bounds.now.getTime()).length;
  const selected = completed.filter((s) => {
    const started = Date.parse(s.startedAt);
    return Date.parse(s.completedAt) <= bounds.now.getTime() &&
      (bounds.start === null || started >= bounds.start.getTime() && started < bounds.end.getTime());
  });
  const total = { sessions: selected, futureCount, count: selected.length, planned: 0, completed: 0,
    skipped: 0, pending: 0, full: 0, partial: 0, zero: 0, noAssignments: 0 };
  const activeDates = new Set();
  let durationMs = 0;
  for (const session of selected) {
    const summary = getSessionSummary(session);
    total.planned += summary.total;
    total.completed += summary.completed;
    total.skipped += summary.skipped;
    total.pending += summary.pending;
    durationMs += Date.parse(session.completedAt) - Date.parse(session.startedAt);
    const counts=resultCounts(session.blocks.flatMap(b=>b.exercises));
    if (summary.total === 0) total.noAssignments++;
    else if (summary.completed === summary.total) total.full++;
    else {
      total.partial++;
      if (counts.totalDone === 0) total.zero++;
    }
    if (counts.totalDone > 0) activeDates.add(dayKey(new Date(session.startedAt)));
  }
  const firstDay = selected.length === 0 ? null : bounds.start ?? midnight(selected.at(-1).startedAt);
  return { ...total, percent: total.planned === 0 ? null : Math.round(total.completed / total.planned * 100),
    durationSeconds: Math.floor(durationMs / 1000), activeDays: activeDates.size,
    elapsedDays: firstDay === null ? 0 : dayNumber(bounds.today) - dayNumber(firstDay) + 1,
    chart: chartBins(firstDay, bounds.today, activeDates, period === "all"),
    chartUnit: period === "all" ? "month" : "day" };
}

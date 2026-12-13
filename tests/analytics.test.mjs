import test, { after } from "node:test";
import assert from "node:assert/strict";
import { getAnalytics, getPeriodBounds } from "../src/domain/analytics.js";
import { analyticsSession as session } from "./fixtures/analytics-sessions.mjs";
import { analyticsMarkup } from "../src/ui/analytics.js";
import { historyCardMarkup } from "../src/ui/history.js";
import { analyticsHref, resultHref, normalizePeriod } from "../src/ui/routes.js";
import { formatDurationClock } from "../src/ui/format.js";
import { loadSessions, SESSION_STORAGE_KEY } from "../src/storage/session-store.js";
import { createLegacySession } from "./fixtures/recovery-v1.mjs";
const previousTZ = process.env.TZ;
process.env.TZ = "UTC";
after(() => { if (previousTZ === undefined) delete process.env.TZ; else process.env.TZ = previousTZ; });
const now = new Date("2026-12-13T12:00:00Z");
const calc = (sessions, period = "month", clock = now) => getAnalytics(sessions, period, clock);
function freeze(value) { if (value && typeof value === "object") { Object.freeze(value); Object.values(value).forEach(freeze); } return value; }

test("компактная длительность сохраняет секунды и часы сверх суток", () => {
  assert.equal(formatDurationClock(0), "0:00:00");
  assert.equal(formatDurationClock(90123), "25:02:03");
  assert.match(analyticsMarkup(calc([session()]), "month"), /aria-label="1 ч 0 мин 0 сек"/);
});

test("пустой период имеет нулевые счётчики без ложного процента и графика", () => {
  const a = calc([]);
  assert.equal(a.count, 0); assert.equal(a.percent, null); assert.equal(a.durationSeconds, 0);
  assert.equal(a.activeDays, 0); assert.equal(a.elapsedDays, 0); assert.deepEqual(a.chart, []);
  assert.match(analyticsMarkup(a, "month"), /Нет завершённых занятий за период/);
  assert.doesNotMatch(analyticsMarkup(a, "month"), /<svg/);
});

test("фильтры календарные: понедельник, месяц, границы года и високосный февраль", () => {
  let b = getPeriodBounds("week", now);
  assert.equal(b.start.toISOString(), "2026-12-07T00:00:00.000Z");
  assert.equal(b.end.toISOString(), "2026-12-14T00:00:00.000Z");
  b = getPeriodBounds("week", new Date("2027-01-01T10:00:00Z"));
  assert.equal(b.start.toISOString(), "2026-12-28T00:00:00.000Z");
  b = getPeriodBounds("month", new Date("2024-02-29T10:00:00Z"));
  assert.equal(b.start.toISOString(), "2024-02-01T00:00:00.000Z");
  assert.equal(b.end.toISOString(), "2024-03-01T00:00:00.000Z");
  assert.equal(getPeriodBounds("all", now).start, null);
  assert.throws(() => getPeriodBounds("bad", now)); assert.throws(() => getPeriodBounds("week", new Date(NaN)));
});

test("левая граница включена, предшествующая дата исключена, правая граница не включена", () => {
  const before = session({ id: "before", startedAt: "2026-12-06T23:59:59Z", completedAt: "2026-12-07T00:01:00Z" });
  const left = session({ id: "left", startedAt: "2026-12-07T00:00:00Z", completedAt: "2026-12-07T00:01:00Z" });
  const right = session({ id: "right", startedAt: "2026-12-14T00:00:00Z", completedAt: "2026-12-14T01:00:00Z" });
  assert.deepEqual(calc([before, left, right], "week").sessions.map((s) => s.id), ["left"]);
  const b = getPeriodBounds("week", now); assert.equal(b.end.getTime(), Date.parse(right.startedAt));
});

test("активные и будущее завершение исключены; завершение ровно now включено", () => {
  const active = { ...session({ id: "active" }), status: "in_progress", completedAt: null };
  const future = session({ id: "future", completedAt: "2026-12-13T12:00:00.001Z" });
  const exact = session({ id: "now", completedAt: now.toISOString() });
  const a = calc([active, future, exact]);
  assert.equal(a.count, 1); assert.equal(a.sessions[0].id, "now"); assert.equal(a.futureCount, 1);
  assert.match(analyticsMarkup(a, "month"), /Проверьте часы устройства/);
});

test("процент взвешен: 7/14 + 24/24 = 82%, есть совместимость снимков v1/v2", () => {
  const legacy = createLegacySession(); legacy.id = "v1";
  legacy.startedAt = "2026-12-09T10:00:00Z"; legacy.completedAt = "2026-12-09T11:00:00Z"; legacy.status = "completed";
  let remaining = 7;
  for (const b of legacy.blocks) for (const e of b.exercises) {
    for (const s of e.sets) if (remaining-- > 0) { s.status = "completed"; s.completedAt = legacy.completedAt; }
    e.status = e.sets.every((s) => s.status === "completed") ? "completed" : e.sets.some((s) => s.status === "completed") ? "in_progress" : "pending";
  }
  const v2 = session({ id: "v2", completed: 24 }); v2.programVersion = 2;
  const raw = JSON.stringify({ schemaVersion: 1, sessions: [legacy, v2] });
  const a = calc(loadSessions({ getItem: () => raw }));
  assert.equal(a.completed, 31); assert.equal(a.planned, 38); assert.equal(a.percent, 82);
  assert.equal(a.full, 1); assert.equal(a.partial, 1);
});

test("пропуски и pending отдельны; нулевое выполнение — занятие, но не день регулярности", () => {
  const a = calc([session({ id: "partial", completed: 1, skipped: 2, pending: 1 }), session({ id: "zero", completed: 0, pending: 2 })]);
  assert.equal(a.count, 2); assert.equal(a.completed, 1); assert.equal(a.skipped, 2); assert.equal(a.pending, 3);
  assert.equal(a.planned, 6); assert.equal(a.percent, 17); assert.equal(a.partial, 2); assert.equal(a.zero, 1);
  assert.equal(a.activeDays, 1);
  const zero = calc([session({ completed: 0, pending: 2 })]);
  assert.equal(zero.count, 1); assert.equal(zero.percent, 0); assert.equal(zero.activeDays, 0);
  assert.ok(zero.chart.every((bin) => bin.activeDays === 0));
});

test("две тренировки в день дают две тренировки и один день; месяцы всего времени включают пробелы", () => {
  const a = calc([session({ id: "a" }), session({ id: "b" }), session({ id: "c", startedAt: "2026-10-10T10:00:00Z", completedAt: "2026-10-10T11:00:00Z" })], "all");
  assert.equal(a.count, 3); assert.equal(a.activeDays, 2);
  assert.deepEqual(a.chart.map((b) => [b.key, b.activeDays]), [["2026-10", 1], ["2026-11", 0], ["2026-12", 1]]);
  assert.equal(a.chart.reduce((sum, b) => sum + b.activeDays, 0), a.activeDays);
});

test("длительности суммируются до округления, включая перекрытия и перерывы", () => {
  const a = calc([session({ id: "a", completedAt: "2026-12-10T10:00:00.500Z" }), session({ id: "b", completedAt: "2026-12-10T10:00:00.500Z" })]);
  assert.equal(a.durationSeconds, 1);
  const b = calc([session({ id: "a" }), session({ id: "b" })]);
  assert.equal(b.durationSeconds, 7200); // Интервалы не объединяются.
});

test("занятие через полночь/месяц целиком относится к началу", () => {
  const s = session({ startedAt: "2026-01-31T23:50:00Z", completedAt: "2026-02-01T00:10:00Z" });
  const clock = new Date("2026-02-01T12:00:00Z");
  assert.equal(calc([s], "month", clock).count, 0);
  const a = calc([s], "all", clock);
  assert.equal(a.durationSeconds, 1200); assert.equal(a.chart[0].key, "2026-01"); assert.equal(a.chart[0].activeDays, 1);
  assert.equal(a.chart[1].activeDays, 0);
});

test("назначения отсутствуют отдельно от нулевого выполнения; стороны не удваивают подход", () => {
  const s = session({ completed: 0 });
  const a = calc([s]); assert.equal(a.count, 1); assert.equal(a.noAssignments, 1);
  assert.equal(a.partial, 0); assert.equal(a.zero, 0); assert.equal(a.percent, null);
  const sided = session(); sided.blocks[0].exercises[0].perSide = true;
  assert.equal(calc([sided]).completed, 1); assert.equal(calc([sided]).planned, 1);
});

test("DST не меняет календарный знаменатель и число дневных групп", () => {
  process.env.TZ = "America/New_York";
  try {
    for (const clock of [new Date("2026-03-08T12:00:00-04:00"), new Date("2026-11-01T12:00:00-05:00")]) {
      const b = getPeriodBounds("week", clock);
      const s = session({ startedAt: b.start.toISOString(), completedAt: new Date(b.start.getTime() + 1000).toISOString() });
      const a = calc([s], "week", clock);
      assert.equal(a.elapsedDays, 7); assert.equal(a.chart.length, 7);
      assert.equal(new Set(a.chart.map((bin) => bin.key)).size, 7);
    }
  } finally { process.env.TZ = "UTC"; }
});

test("текущий часовой пояс меняет группировку без записи в снимок", () => {
  const s = session({ startedAt: "2026-11-30T23:30:00Z", completedAt: "2026-12-01T00:10:00Z" });
  const raw = JSON.stringify(s);
  assert.equal(calc([s]).count, 0);
  process.env.TZ = "Europe/Moscow";
  try { assert.equal(calc([s]).count, 1); } finally { process.env.TZ = "UTC"; }
  assert.equal(JSON.stringify(s), raw);
});

test("повторяющиеся ID отвергаются, расчёт не изменяет данные и фактическую нагрузку", () => {
  const s = session(); const before = JSON.stringify(s);
  assert.throws(() => calc([s, s]), /Повторяющиеся/);
  const a = calc(freeze([s])); analyticsMarkup(a, "month");
  assert.equal(JSON.stringify(s), before); assert.equal(s.blocks[0].exercises[0].sets[0].actualReps, null);
});

test("фильтры и отрисовка не пишут в единый адаптер, ошибка не выдаётся за нули", () => {
  const raw = JSON.stringify({ schemaVersion: 1, sessions: [session()] }); let writes = 0;
  const storage = { getItem: (key) => { assert.equal(key, SESSION_STORAGE_KEY); return raw; }, setItem: () => writes++ };
  for (const period of ["week", "month", "all"]) analyticsMarkup(calc(loadSessions(storage), period), period);
  assert.equal(writes, 0); assert.equal(storage.getItem(SESSION_STORAGE_KEY), raw);
  const markup = analyticsMarkup(null, "month");
  assert.match(markup, /Аналитика недоступна/); assert.doesNotMatch(markup, /data-metric=/);
});

test("ссылки сохраняют Analytics/период, история остаётся совместимой; текст экранируется", () => {
  assert.equal(analyticsHref("week"), "#/analytics?period=week"); assert.equal(normalizePeriod('"bad'), "month");
  const s = session({ id: 'a/"x' }); s.programName = '<img src=x onerror="alert(1)">';
  assert.ok(historyCardMarkup(s).includes(resultHref(s.id)));
  const markup = analyticsMarkup(calc([s], "week"), "week");
  assert.ok(markup.includes(`#/session/${encodeURIComponent(s.id)}/summary?from=analytics&amp;period=week`));
  assert.doesNotMatch(markup, /<img/); assert.match(markup, /&lt;img/);
  assert.match(markup, /Значения графика/); assert.match(markup, /role="img"/);
});

test("нулевой график не заявляет максимум 1; подписи не множатся на длинном периоде", () => {
  const a = calc([session({ completed: 0, pending: 2 })], "all");
  assert.match(analyticsMarkup(a, "all"), /Максимум за месяц: 0/);
  const long = calc([session({ startedAt: "2020-01-01T10:00:00Z", completedAt: "2020-01-01T11:00:00Z" })], "all");
  const markup = analyticsMarkup(long, "all");
  assert.equal((markup.match(/<text /g) ?? []).length, 5);
  assert.equal(long.chart.reduce((sum, bin) => sum + bin.activeDays, 0), 1);
});

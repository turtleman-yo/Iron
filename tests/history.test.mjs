import test from "node:test";
import assert from "node:assert/strict";
import { createSession, completeSession, toggleSetCompletion, togglePainSkip } from "../src/domain/session.js";
import { exercises } from "../src/data/exercises.js";
import { recoveryProgram } from "../src/data/recovery-program.js";
import { createLegacySession } from "./fixtures/recovery-v1.mjs";
import { getCompletedSessions, getHistoryEntry } from "../src/domain/history.js";
import { historyCardMarkup } from "../src/ui/history.js";
import { formatSessionDate, formatDuration } from "../src/ui/format.js";
import { loadSessions, SESSION_STORAGE_KEY } from "../src/storage/session-store.js";

function finished(id = "one", count = 0) {
  const session = createSession(recoveryProgram, exercises);
  session.id = id;
  session.startedAt = "2026-12-12T10:00:00.000Z";
  for (const block of session.blocks) for (const exercise of block.exercises) for (const set of exercise.sets) {
    if (count-- > 0) toggleSetCompletion(session, block.id, exercise.exerciseId, set.number);
  }
  completeSession(session, "2026-12-13T11:02:03.000Z");
  return session;
}
function freeze(value) {
  if (value && typeof value === "object") { Object.freeze(value); Object.values(value).forEach(freeze); }
  return value;
}

test("история пуста без завершённых занятий; активные сессии исключены", () => {
  assert.deepEqual(getCompletedSessions([]), []);
  assert.deepEqual(getCompletedSessions([createSession(recoveryProgram, exercises)]), []);
});

test("история сортируется по абсолютной дате начала, при равенстве по ID, не изменяя вход", () => {
  const a = finished("a"); const b = finished("b"); const newest = finished("newest");
  newest.startedAt = "2026-12-12T15:00:00+03:00";
  b.completedAt = "2026-12-14T11:00:00Z"; // Завершение не задаёт порядок.
  const input = freeze([b, a, newest, createSession(recoveryProgram, exercises)]);
  const before = JSON.stringify(input);
  assert.deepEqual(getCompletedSessions(input).map((s) => s.id), ["newest", "a", "b"]);
  assert.equal(JSON.stringify(input), before);
});

test("полное, частичное и нулевое выполнение различаются; пропуск не повышает процент", () => {
  const full = getHistoryEntry(finished("full", 24));
  assert.equal(full.percent, 100); assert.equal(full.execution, "full");
  const session = createSession(recoveryProgram, exercises);
  const block = session.blocks[0]; const exercise = block.exercises[0];
  toggleSetCompletion(session, block.id, exercise.exerciseId, 1);
  togglePainSkip(session, block.id, exercise.exerciseId);
  completeSession(session);
  const partial = getHistoryEntry(session);
  assert.equal(partial.completed, 1); assert.equal(partial.skipped, 1);
  assert.equal(partial.pending, 22); assert.equal(partial.percent, 4); assert.equal(partial.execution, "partial");
  const zero = getHistoryEntry(finished());
  assert.equal(zero.percent, 0); assert.equal(zero.execution, "zero");
});

test("итоги берутся из старого снимка и произвольной программы, включая пустые назначения", () => {
  const legacy = createLegacySession();
  legacy.programId = "custom-program"; legacy.programName = "Моя тренировка";
  completeSession(legacy);
  const before = JSON.stringify(legacy);
  const entry = getHistoryEntry(freeze(legacy));
  assert.equal(entry.name, "Моя тренировка"); assert.equal(entry.total, 14);
  assert.equal(JSON.stringify(legacy), before);
  const empty = finished(); empty.blocks = [];
  assert.equal(getHistoryEntry(empty).percent, null);
  assert.equal(getHistoryEntry(empty).execution, "no_assignments");
  assert.doesNotMatch(historyCardMarkup(empty), /<progress/);
});

test("длительность включает перерывы и переход даты, а фактические показатели остаются неизвестными", () => {
  const session = finished("long", 1);
  assert.equal(getHistoryEntry(session).durationSeconds, 90123);
  assert.equal(formatDuration(90123), "25 ч 2 мин 3 сек");
  assert.equal(session.blocks[0].exercises[0].sets[0].actualReps, null);
});

test("чтение, сортировка, расчёты и карточки не записывают и не изменяют LocalStorage", () => {
  const raw = JSON.stringify({ schemaVersion: 1, sessions: [finished("new", 24), finished("old")] });
  let writes = 0;
  const storage = { getItem(key) { assert.equal(key, SESSION_STORAGE_KEY); return raw; }, setItem() { writes++; } };
  for (const session of getCompletedSessions(loadSessions(storage))) historyCardMarkup(session);
  assert.equal(writes, 0); assert.equal(storage.getItem(SESSION_STORAGE_KEY), raw);
});

test("ошибки чтения и повреждённые данные не превращаются в пустой список", () => {
  assert.throws(() => loadSessions({ getItem() { throw new Error("SecurityError"); } }), /SecurityError/);
  for (const raw of ["{broken", '{"schemaVersion":2,"sessions":[]}']) {
    assert.throws(() => loadSessions({ getItem() { return raw; }, setItem() { assert.fail("Unexpected write"); } }));
  }
});

test("карточка экранирует пользовательское название и кодирует ID в ссылке с возвратом", () => {
  const session = finished('a/"<id>'); session.programName = '<img src=x onerror="alert(1)">';
  const markup = historyCardMarkup(session);
  assert.doesNotMatch(markup, /<img/); assert.match(markup, /&lt;img/);
  assert.ok(markup.includes(`#/session/${encodeURIComponent(session.id)}/summary?from=history`));
  assert.match(markup, /Нет выполненных подходов/); assert.match(markup, /включая перерывы/);
});

test("дата отображается в текущем часовом поясе устройства без изменения снимка", () => {
  const previous = process.env.TZ;
  try {
    process.env.TZ = "UTC";
    assert.match(formatSessionDate("2026-12-12T23:30:00Z"), /12 декабря/);
    process.env.TZ = "Europe/Moscow";
    assert.match(formatSessionDate("2026-12-12T23:30:00Z"), /13 декабря/);
  } finally { if (previous === undefined) delete process.env.TZ; else process.env.TZ = previous; }
});

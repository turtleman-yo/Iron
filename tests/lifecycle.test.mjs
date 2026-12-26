import test from "node:test";
import assert from "node:assert/strict";
import { exercises } from "../src/data/exercises.js";
import { recoveryProgram } from "../src/data/recovery-program.js";
import { createSession, completeSession, toggleSetCompletion, togglePainSkip } from "../src/domain/session.js";
import { getSessionSummary } from "../src/domain/progress.js";
import { SESSION_STORAGE_KEY, loadSessions, saveSessions, startOrResumeSession, updateActiveSession } from "../src/storage/session-store.js";

const blockId = recoveryProgram.blocks[0].id;
const exerciseId = recoveryProgram.blocks[0].exercises[0].exerciseId;
const mark = (session) => toggleSetCompletion(session, blockId, exerciseId, 1);

function memoryStorage() {
  const data = new Map();
  return {
    writes: 0,
    failWrite: false,
    getItem(key) { return data.get(key) ?? null; },
    setItem(key, value) {
      if (this.failWrite) throw new Error("QuotaExceededError");
      this.writes++;
      data.set(key, value);
    },
  };
}

test("явное начало сохраняет уникальную сессию с нулевым независимым снимком", () => {
  const storage = memoryStorage();
  assert.deepEqual(loadSessions(storage), []);
  assert.equal(storage.writes, 0);
  const program = structuredClone(recoveryProgram);
  const session = startOrResumeSession(program, exercises, storage);
  assert.ok(session.id);
  assert.ok(Number.isFinite(Date.parse(session.startedAt)));
  assert.deepEqual(getSessionSummary(session), { total: 24, completed: 0, skipped: 0, pending: 24, durationSeconds: null });
  program.blocks[0].exercises[0].reps = 999;
  assert.equal(session.blocks[0].exercises[0].sets[0].plannedReps, 10);
  assert.deepEqual(loadSessions(storage), [session]);
});

test("повторное начало, в том числе с новой версией шаблона, продолжает ту же сессию без записи", () => {
  const storage = memoryStorage();
  const first = startOrResumeSession(recoveryProgram, exercises, storage);
  updateActiveSession(first.id, mark, storage);
  const raw = storage.getItem(SESSION_STORAGE_KEY);
  const writes = storage.writes;
  const next = startOrResumeSession({ ...recoveryProgram, version: recoveryProgram.version + 1 }, exercises, storage);
  assert.equal(next.id, first.id);
  assert.equal(next.programVersion, recoveryProgram.version);
  assert.equal(getSessionSummary(next).completed, 1);
  assert.equal(storage.writes, writes);
  assert.equal(storage.getItem(SESSION_STORAGE_KEY), raw);
});

test("перезагрузка и следующий день восстанавливают сессию без сброса даты и прогресса", () => {
  const storage = memoryStorage();
  const session = createSession(recoveryProgram, exercises);
  session.startedAt = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  mark(session);
  saveSessions([session], storage);
  const restored = startOrResumeSession(recoveryProgram, exercises, storage);
  assert.deepEqual(restored, session);
  assert.notEqual(restored, session);
  assert.equal(getSessionSummary(restored).completed, 1);
  assert.equal(loadSessions(storage).length, 1);
});

test("частичное завершение сохраняет все состояния и длительность между датами", () => {
  const storage = memoryStorage();
  const session = createSession(recoveryProgram, exercises);
  session.startedAt = "2026-12-12T10:00:00.000Z";
  mark(session);
  togglePainSkip(session, blockId, exerciseId);
  saveSessions([session], storage);
  const setsBefore = JSON.stringify(session.blocks);
  const completed = updateActiveSession(session.id, (candidate) => completeSession(candidate, "2026-12-13T11:02:03.000Z"), storage);
  assert.equal(completed.status, "completed");
  assert.equal(completed.completedAt, "2026-12-13T11:02:03.000Z");
  assert.equal(JSON.stringify(completed.blocks), setsBefore);
  assert.deepEqual(getSessionSummary(completed), { total: 24, completed: 1, skipped: 1, pending: 22, durationSeconds: 90123 });
});

test("полностью выполненное занятие завершается с 24 выполненными подходами", () => {
  const storage = memoryStorage();
  const session = startOrResumeSession(recoveryProgram, exercises, storage);
  const completed = updateActiveSession(session.id, (candidate) => {
    for (const block of candidate.blocks) for (const exercise of block.exercises) for (const set of exercise.sets) {
      toggleSetCompletion(candidate, block.id, exercise.exerciseId, set.number);
    }
    completeSession(candidate);
  }, storage);
  assert.equal(getSessionSummary(completed).completed, 24);
  assert.equal(getSessionSummary(completed).pending, 0);
});

test("можно завершить занятие без выполненных подходов", () => {
  const storage = memoryStorage();
  const session = startOrResumeSession(recoveryProgram, exercises, storage);
  const result = updateActiveSession(session.id, completeSession, storage);
  assert.equal(getSessionSummary(result).pending, 24);
  assert.equal(result.status, "completed");
});

test("новое занятие имеет новый ID, а завершённое остаётся неизменным", () => {
  const storage = memoryStorage();
  const first = startOrResumeSession(recoveryProgram, exercises, storage);
  updateActiveSession(first.id, mark, storage);
  const completed = updateActiveSession(first.id, completeSession, storage);
  const before = JSON.stringify(completed);
  const next = startOrResumeSession(recoveryProgram, exercises, storage);
  assert.notEqual(next.id, first.id);
  assert.equal(getSessionSummary(next).completed, 0);
  updateActiveSession(next.id, mark, storage);
  assert.equal(JSON.stringify(loadSessions(storage)[0]), before);
  assert.equal(loadSessions(storage).length, 2);
});

test("повторное завершение и изменение завершённой записи отклоняются", () => {
  const storage = memoryStorage();
  const session = startOrResumeSession(recoveryProgram, exercises, storage);
  const completed = updateActiveSession(session.id, completeSession, storage);
  const raw = storage.getItem(SESSION_STORAGE_KEY);
  assert.throws(() => updateActiveSession(session.id, completeSession, storage), /завершено/);
  assert.throws(() => completeSession(completed), /уже завершено/);
  const changed = structuredClone(completed);
  changed.completedAt = new Date(Date.parse(changed.completedAt) + 1000).toISOString();
  assert.throws(() => saveSessions([changed], storage), /нельзя перезаписать/);
  assert.equal(storage.getItem(SESSION_STORAGE_KEY), raw);
});

test("удаление активного занятия, второй активный ID и изменение назначения запрещены", () => {
  const storage = memoryStorage();
  const session = startOrResumeSession(recoveryProgram, exercises, storage);
  const raw = storage.getItem(SESSION_STORAGE_KEY);
  assert.throws(() => saveSessions([], storage), /Удаление/);
  assert.throws(() => saveSessions([session, createSession(recoveryProgram, exercises)], storage), /активное занятие/);
  assert.throws(() => updateActiveSession(session.id, (candidate) => { candidate.blocks[0].exercises[0].sets[0].plannedReps = 99; }, storage), /Снимок/);
  assert.equal(storage.getItem(SESSION_STORAGE_KEY), raw);
});

test("ошибка записи при старте, отметке и завершении не меняет сохранённые данные", () => {
  const storage = memoryStorage();
  storage.failWrite = true;
  assert.throws(() => startOrResumeSession(recoveryProgram, exercises, storage), /Quota/);
  assert.equal(storage.getItem(SESSION_STORAGE_KEY), null);
  storage.failWrite = false;
  const session = startOrResumeSession(recoveryProgram, exercises, storage);
  const raw = storage.getItem(SESSION_STORAGE_KEY);
  storage.failWrite = true;
  assert.throws(() => updateActiveSession(session.id, mark, storage), /Quota/);
  assert.throws(() => updateActiveSession(session.id, completeSession, storage), /Quota/);
  assert.equal(storage.getItem(SESSION_STORAGE_KEY), raw);
  assert.equal(session.status, "in_progress");
  assert.equal(getSessionSummary(session).completed, 0);
});

test("повреждённое и неизвестное хранилище не перезаписывается", () => {
  for (const raw of ["{broken", '{"schemaVersion":2,"sessions":[]}', '{"schemaVersion":1,"sessions":[null]}']) {
    const storage = memoryStorage();
    storage.setItem(SESSION_STORAGE_KEY, raw);
    assert.throws(() => loadSessions(storage));
    assert.throws(() => startOrResumeSession(recoveryProgram, exercises, storage));
    assert.throws(() => saveSessions([], storage));
    assert.equal(storage.getItem(SESSION_STORAGE_KEY), raw);
  }
});

test("повреждение вложенных подходов и недоступное чтение обнаруживаются до записи", () => {
  const storage = memoryStorage();
  const broken = createSession(recoveryProgram, exercises);
  broken.blocks[0].exercises[0].sets[0].status = "unknown";
  const raw = JSON.stringify({ schemaVersion: 1, sessions: [broken] });
  storage.setItem(SESSION_STORAGE_KEY, raw);
  assert.throws(() => startOrResumeSession(recoveryProgram, exercises, storage));
  assert.equal(storage.getItem(SESSION_STORAGE_KEY), raw);
  storage.getItem = () => { throw new Error("SecurityError"); };
  assert.throws(() => startOrResumeSession(recoveryProgram, exercises, storage), /SecurityError/);
});

test("завершение раньше начала не меняет сессию", () => {
  const session = createSession(recoveryProgram, exercises);
  const before = JSON.stringify(session);
  assert.throws(() => completeSession(session, "2000-01-01T00:00:00.000Z"), /дату и время/);
  assert.equal(JSON.stringify(session), before);
});

test("обновление не клонирует завершённые занятия и сохраняет расширения v1", (t) => {
  const storage = memoryStorage();
  const finished = createSession(recoveryProgram, exercises);
  completeSession(finished);
  const history = Array.from({ length: 50 }, (_, i) => ({ ...finished, id: String(i), extension: i }));
  storage.setItem(SESSION_STORAGE_KEY, JSON.stringify({ schemaVersion: 1, sessions: history, extension: 42 }));
  const clone = structuredClone;
  const copies = t.mock.method(globalThis, "structuredClone", value => clone(value));
  const active = startOrResumeSession(recoveryProgram, exercises, storage);
  updateActiveSession(active.id, mark, storage);
  assert.equal(copies.mock.calls.some(call => call.arguments[0]?.status === "completed"), false);
  const data = JSON.parse(storage.getItem(SESSION_STORAGE_KEY));
  assert.equal(data.extension, 42);
  assert.deepEqual(data.sessions.slice(0, -1), history);
  assert.equal(getSessionSummary(data.sessions.at(-1)).completed, 1);
});

test("конфликт записи во время обновления не затирает более свежий факт", () => {
  const storage = memoryStorage();
  const active = startOrResumeSession(recoveryProgram, exercises, storage);
  assert.throws(() => updateActiveSession(active.id, () => {
    updateActiveSession(active.id, mark, storage);
  }, storage), /изменил/);
  assert.equal(storage.writes, 2);
  assert.equal(getSessionSummary(loadSessions(storage)[0]).completed, 1);
});

test("изменённая история проверяется даже после успешной записи", () => {
  const storage = memoryStorage();
  const first = startOrResumeSession(recoveryProgram, exercises, storage);
  updateActiveSession(first.id, completeSession, storage);
  const active = startOrResumeSession(recoveryProgram, exercises, storage);
  const data = JSON.parse(storage.getItem(SESSION_STORAGE_KEY));
  data.sessions[0].blocks[0].exercises[0].sets[0].status = "unknown";
  const raw = JSON.stringify(data);
  storage.setItem(SESSION_STORAGE_KEY, raw);
  assert.throws(() => updateActiveSession(active.id, mark, storage), /подход/);
  assert.equal(storage.getItem(SESSION_STORAGE_KEY), raw);
});

import test from "node:test";
import assert from "node:assert/strict";
import { exercises } from "../src/data/exercises.js";
import { recoveryProgram } from "../src/data/recovery-program.js";
import { createSession, completeSession, toggleSetCompletion, togglePainSkip } from "../src/domain/session.js";
import { getBlockProgress, getSessionSummary } from "../src/domain/progress.js";
import { loadSessions, saveSessions, startOrResumeSession, updateActiveSession } from "../src/storage/session-store.js";
import { createLegacySession, legacyExercises } from "./fixtures/recovery-v1.mjs";

const prescriptions = recoveryProgram.blocks.flatMap((block) => block.exercises);
function storageFor(sessions = []) {
  let raw = JSON.stringify({ schemaVersion: 1, sessions });
  return { getItem: () => raw, setItem: (_, value) => { raw = value; } };
}

test("финальная Recovery v2 содержит точные назначения 12 упражнений и 24 подходов", () => {
  assert.equal(recoveryProgram.version, 2);
  assert.equal(exercises.length, 12);
  assert.equal(new Set(exercises.map((exercise) => exercise.id)).size, 12);
  assert.deepEqual(recoveryProgram.blocks.map((block) => block.exercises.length), [4, 3, 5]);
  assert.equal(prescriptions.reduce((sum, item) => sum + item.sets, 0), 24);
  assert.deepEqual(prescriptions.map((item) => [item.exerciseId, item.sets, item.reps, item.durationSeconds, item.perSide ?? false]), [
    ["scapular-push-up", 2, 10, null, false], ["cat-cow", 2, 10, null, false],
    ["chin-tuck", 2, 10, null, false], ["shoulder-external-rotation", 2, 12, null, false],
    ["open-book", 2, 8, null, true], ["dead-bug", 2, 8, null, true],
    ["downward-facing-dog", 2, null, 20, false], ["glute-bridge", 2, 12, null, false],
    ["straight-leg-raise", 2, 10, null, true], ["knee-to-wall", 2, 10, null, true],
    ["single-leg-balance", 2, null, 30, true], ["calf-raise", 2, 15, null, false],
  ]);
  assert.ok(legacyExercises.every((old) => exercises.some((current) => current.id === old.id)));
});

test("у всех упражнений четыре раздела техники, у собаки явно указана нагрузка на плечи", () => {
  for (const exercise of exercises) for (const field of ["start", "movement", "mistakes", "precautions"]) {
    assert.ok(typeof exercise.technique[field] === "string" && exercise.technique[field].length > 0);
  }
  assert.match(exercises.find((exercise) => exercise.id === "downward-facing-dog").warning, /плечевые суставы/);
});

test("новый снимок независимо сохраняет технику, стороны, секунды и названия", () => {
  const catalog = structuredClone(exercises);
  const program = structuredClone(recoveryProgram);
  const session = createSession(program, catalog);
  const openBook = session.blocks[1].exercises[0];
  assert.equal(openBook.perSide, true);
  assert.equal(openBook.sets.length, 2);
  assert.equal(openBook.sets[0].plannedReps, 8);
  assert.equal(session.blocks[1].exercises[2].sets[0].plannedDurationSeconds, 20);
  assert.equal(session.blocks[2].exercises[3].sets[0].plannedDurationSeconds, 30);
  const before = JSON.stringify(session);
  catalog[4].technique.start = "Изменено";
  catalog[4].name = "Изменено";
  program.blocks[1].exercises[0].perSide = false;
  assert.equal(JSON.stringify(session), before);
});

test("отметка обеих сторон считается одним подходом; пропуск не увеличивает прогресс", () => {
  const session = createSession(recoveryProgram, exercises);
  const block = recoveryProgram.blocks[2];
  const exercise = session.blocks[2].exercises[1];
  toggleSetCompletion(session, block.id, exercise.exerciseId, 1);
  assert.deepEqual(getBlockProgress(block, session), { total: 10, completed: 1, skipped: 0, percent: 10 });
  togglePainSkip(session, block.id, exercise.exerciseId);
  assert.deepEqual(getBlockProgress(block, session), { total: 10, completed: 1, skipped: 1, percent: 10 });
  assert.equal(getSessionSummary(session).total, 24);
  assert.equal(getSessionSummary(session).completed, 1);
});

test("чтение и продолжение старого активного снимка не дописывает новые поля и упражнения", () => {
  const legacy = createLegacySession();
  const storage = storageFor([legacy]);
  const raw = storage.getItem();
  assert.deepEqual(loadSessions(storage), [legacy]);
  assert.deepEqual(startOrResumeSession(recoveryProgram, exercises, storage), legacy);
  assert.equal(storage.getItem(), raw);
  const resumed = updateActiveSession(legacy.id, (session) => toggleSetCompletion(session, "lower-back-pelvis", "open-book", 1), storage);
  assert.equal(resumed.programVersion, 1);
  assert.equal(getSessionSummary(resumed).total, 14);
  assert.equal(resumed.blocks[2].exercises.length, 0);
  assert.equal(resumed.blocks[0].exercises[3].name, "Наружная ротация плеча");
  assert.equal(resumed.blocks[1].exercises[0].sets[0].plannedReps, null);
  assert.equal(Object.hasOwn(resumed.blocks[1].exercises[0], "perSide"), false);
  assert.equal(Object.hasOwn(resumed.blocks[1].exercises[0], "technique"), false);
  assert.equal(Object.hasOwn(resumed.blocks[1].exercises[0], "warning"), false);
});

test("после завершения старой сессии новое занятие использует v2 без изменения истории", () => {
  const legacy = createLegacySession();
  completeSession(legacy);
  const storage = storageFor([legacy]);
  const before = JSON.stringify(legacy);
  const current = startOrResumeSession(recoveryProgram, exercises, storage);
  assert.equal(current.programVersion, 2);
  assert.notEqual(current.id, legacy.id);
  assert.equal(getSessionSummary(current).total, 24);
  assert.equal(JSON.stringify(loadSessions(storage)[0]), before);
});

test("стороны и инструкции уже начатого занятия защищены от перезаписи", () => {
  const session = createSession(recoveryProgram, exercises);
  const storage = storageFor([session]);
  const before = storage.getItem();
  for (const change of [
    (candidate) => { candidate.blocks[1].exercises[0].perSide = false; },
    (candidate) => { candidate.blocks[1].exercises[0].technique.movement = "Другая техника"; },
    (candidate) => { candidate.blocks[1].exercises[2].warning = "Другое предупреждение"; },
  ]) {
    assert.throws(() => updateActiveSession(session.id, change, storage), /Снимок/);
    assert.equal(storage.getItem(), before);
  }
  const old = createLegacySession();
  const oldStorage = storageFor([old]);
  assert.throws(() => updateActiveSession(old.id, (candidate) => { candidate.blocks[1].exercises[0].perSide = true; }, oldStorage), /Снимок/);
});

test("ошибочные метаданные инструкций не сохраняются", () => {
  for (const change of [
    (session) => { session.blocks[0].exercises[0].perSide = "yes"; },
    (session) => { session.blocks[0].exercises[0].technique = {}; },
    (session) => { session.blocks[0].exercises[0].warning = 123; },
  ]) {
    const storage = storageFor();
    const session = createSession(recoveryProgram, exercises);
    change(session);
    const before = storage.getItem();
    assert.throws(() => saveSessions([session], storage), /инструкции|инструкц/);
    assert.equal(storage.getItem(), before);
  }
});

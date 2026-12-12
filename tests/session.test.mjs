import test from "node:test";
import assert from "node:assert/strict";
import { exercises } from "../src/data/exercises.js";
import { recoveryProgram } from "../src/data/recovery-program.js";
import { createSession, toggleSetCompletion, togglePainSkip } from "../src/domain/session.js";
import { getBlockProgress } from "../src/domain/progress.js";

const block = recoveryProgram.blocks[0];
const exerciseId = block.exercises[0].exerciseId;
const session = () => createSession(recoveryProgram, exercises);

test("отметка и отмена меняют статус, время и прогресс, не выдумывая фактическую нагрузку", () => {
  const result = session();
  const exercise = result.blocks[0].exercises[0];
  toggleSetCompletion(result, block.id, exerciseId, 1);
  assert.equal(exercise.status, "in_progress");
  assert.equal(exercise.sets[0].status, "completed");
  assert.ok(Number.isFinite(Date.parse(exercise.sets[0].completedAt)));
  assert.equal(exercise.sets[0].actualReps, null);
  assert.equal(exercise.sets[0].actualDurationSeconds, null);
  assert.deepEqual(getBlockProgress(block, result), { total: 8, completed: 1, skipped: 0, percent: 13 });
  toggleSetCompletion(result, block.id, exerciseId, 1);
  assert.equal(exercise.status, "pending");
  assert.equal(exercise.sets[0].status, "pending");
  assert.equal(exercise.sets[0].completedAt, null);
  assert.equal(getBlockProgress(block, result).completed, 0);
});

test("полностью выполненное упражнение и блок возвращаются в работу после отмены", () => {
  const result = session();
  for (const exercise of block.exercises) {
    for (let number = 1; number <= exercise.sets; number++) {
      toggleSetCompletion(result, block.id, exercise.exerciseId, number);
    }
  }
  assert.ok(result.blocks[0].exercises.every((exercise) => exercise.status === "completed"));
  assert.equal(getBlockProgress(block, result).percent, 100);
  toggleSetCompletion(result, block.id, exerciseId, 2);
  assert.equal(result.blocks[0].exercises[0].status, "in_progress");
  assert.equal(getBlockProgress(block, result).completed, 7);
  assert.equal(result.status, "in_progress");
  assert.equal(result.completedAt, null);
});

test("пропуск сохраняет выполненное и не повышает прогресс, отмена пропуска не выполняет подходы", () => {
  const result = session();
  const exercise = result.blocks[0].exercises[0];
  toggleSetCompletion(result, block.id, exerciseId, 1);
  const completedAt = exercise.sets[0].completedAt;
  togglePainSkip(result, block.id, exerciseId);
  assert.equal(exercise.status, "skipped_pain");
  assert.equal(exercise.skipReason, "pain");
  assert.ok(Number.isFinite(Date.parse(exercise.skippedAt)));
  assert.deepEqual(exercise.sets.map((set) => set.status), ["completed", "skipped_pain"]);
  assert.equal(exercise.sets[0].completedAt, completedAt);
  assert.deepEqual(getBlockProgress(block, result), { total: 8, completed: 1, skipped: 1, percent: 13 });
  assert.throws(() => toggleSetCompletion(result, block.id, exerciseId, 2), /отмените пропуск/);
  togglePainSkip(result, block.id, exerciseId);
  assert.equal(exercise.status, "in_progress");
  assert.equal(exercise.skipReason, null);
  assert.equal(exercise.skippedAt, null);
  assert.deepEqual(exercise.sets.map((set) => set.status), ["completed", "pending"]);
  toggleSetCompletion(result, block.id, exerciseId, 2);
  assert.equal(exercise.status, "completed");
});

test("полный пропуск даёт 0%, пустой блок не делит на ноль", () => {
  const result = session();
  togglePainSkip(result, block.id, exerciseId);
  assert.deepEqual(getBlockProgress(block, result), { total: 8, completed: 0, skipped: 2, percent: 0 });
  togglePainSkip(result, block.id, exerciseId);
  assert.equal(result.blocks[0].exercises[0].status, "pending");
  assert.deepEqual(getBlockProgress({ id: "empty", exercises: [] }, result), { total: 0, completed: 0, skipped: 0, percent: 0 });
});

test("неверные действия и изменение завершённой сессии отклоняются без изменения данных", () => {
  const result = session();
  const before = JSON.stringify(result);
  assert.throws(() => toggleSetCompletion(result, block.id, exerciseId, 99));
  assert.throws(() => togglePainSkip(result, "missing-block", exerciseId));
  assert.equal(JSON.stringify(result), before);
  result.status = "completed";
  assert.throws(() => toggleSetCompletion(result, block.id, exerciseId, 1), /незавершённое/);
});

test("переходы между блоками не меняют шаблоны, каталог и неизвестные назначения", () => {
  const programBefore = JSON.stringify(recoveryProgram);
  const catalogBefore = JSON.stringify(exercises);
  const program = structuredClone(recoveryProgram);
  program.blocks[1].exercises[0].reps = null;
  program.blocks[1].exercises[0].durationSeconds = null;
  const result = createSession(program, exercises);
  toggleSetCompletion(result, block.id, exerciseId, 1);
  const otherBlock = recoveryProgram.blocks[1];
  toggleSetCompletion(result, otherBlock.id, otherBlock.exercises[0].exerciseId, 1);
  togglePainSkip(result, block.id, block.exercises[1].exerciseId);
  assert.equal(getBlockProgress(block, result).completed, 1);
  assert.equal(getBlockProgress(otherBlock, result).completed, 1);
  assert.equal(result.blocks[1].exercises[0].sets[0].plannedReps, null);
  assert.equal(result.blocks[1].exercises[0].sets[0].plannedDurationSeconds, null);
  assert.equal(JSON.stringify(recoveryProgram), programBefore);
  assert.equal(JSON.stringify(exercises), catalogBefore);
});

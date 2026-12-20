import { createId } from './id.js';

// Снимок назначений независим от шаблона программы.
export function createSession(program, catalog) {
  const exercisesById = new Map(catalog.map((exercise) => [exercise.id, exercise]));

  return {
    schemaVersion: 1,
    id: createId(),
    programId: program.id,
    programVersion: program.version,
    programName: program.name,
    startedAt: new Date().toISOString(),
    completedAt: null,
    status: "in_progress",
    blocks: program.blocks.map((block) => ({
      id: block.id,
      name: block.name,
      exercises: block.exercises.map((prescription) => {
        const exercise = exercisesById.get(prescription.exerciseId);
        if (!exercise) {
          throw new Error(`Неизвестное упражнение: ${prescription.exerciseId}`);
        }

        return {
          exerciseId: exercise.id,
          name: exercise.name,
          perSide: prescription.perSide ?? false,
          technique: exercise.technique ? structuredClone(exercise.technique) : null,
          warning: exercise.warning ?? null,
          status: "pending",
          skippedAt: null,
          skipReason: null,
          sets: Array.from({ length: prescription.sets }, (_, index) => ({
            id: `${exercise.id}-set-${index + 1}`,
            number: index + 1,
            plannedReps: prescription.reps,
            plannedDurationSeconds: prescription.durationSeconds,
            actualReps: null,
            actualDurationSeconds: null,
            status: "pending",
            completedAt: null,
          })),
        };
      }),
    })),
  };
}

export function findActiveSession(sessions, programId) {
  return sessions.find((session) => session.programId === programId && session.status === "in_progress") ?? null;
}

export function completeSession(session, completedAt = new Date().toISOString()) {
  if (session.status !== "in_progress" || session.completedAt !== null) {
    throw new Error("Занятие уже завершено.");
  }
  const end = Date.parse(completedAt);
  const start = Date.parse(session.startedAt);
  if (!Number.isFinite(end) || !Number.isFinite(start) || end < start) {
    throw new Error("Проверьте дату и время устройства: завершение раньше начала занятия.");
  }
  session.status = "completed";
  session.completedAt = new Date(end).toISOString();
}

function findExercise(session, blockId, exerciseId) {
  if (session.status !== "in_progress") {
    throw new Error("Изменять можно только незавершённое занятие.");
  }
  const exercise = session.blocks.find((block) => block.id === blockId)
    ?.exercises.find((item) => item.exerciseId === exerciseId);
  if (!exercise) throw new Error("Упражнение не найдено в занятии.");
  return exercise;
}

function updateExerciseStatus(exercise) {
  exercise.status = exercise.sets.length > 0 && exercise.sets.every((set) => set.status === "completed")
    ? "completed"
    : exercise.sets.some((set) => set.status === "completed") ? "in_progress" : "pending";
}

// Изменяется только переданный снимок. Фактические повторы и время не выдумываются.
export function toggleSetCompletion(session, blockId, exerciseId, setNumber) {
  const exercise = findExercise(session, blockId, exerciseId);
  if (exercise.status === "skipped_pain") {
    throw new Error("Сначала отмените пропуск упражнения.");
  }
  const set = exercise.sets.find((item) => item.number === setNumber);
  if (!set || !["pending", "completed"].includes(set.status)) {
    throw new Error("Подход недоступен для отметки.");
  }
  const completed = set.status !== "completed";
  set.status = completed ? "completed" : "pending";
  set.completedAt = completed ? new Date().toISOString() : null;
  updateExerciseStatus(exercise);
}

export function togglePainSkip(session, blockId, exerciseId) {
  const exercise = findExercise(session, blockId, exerciseId);
  if (exercise.status === "skipped_pain") {
    for (const set of exercise.sets) {
      if (set.status === "skipped_pain") set.status = "pending";
    }
    exercise.skipReason = null;
    exercise.skippedAt = null;
    updateExerciseStatus(exercise);
    return;
  }
  if (exercise.sets.length === 0 || exercise.sets.every((set) => set.status === "completed")) {
    throw new Error("В упражнении нет невыполненных подходов для пропуска.");
  }
  for (const set of exercise.sets) {
    if (set.status !== "completed") {
      set.status = "skipped_pain";
      set.completedAt = null;
    }
  }
  exercise.status = "skipped_pain";
  exercise.skipReason = "pain";
  exercise.skippedAt = new Date().toISOString();
}


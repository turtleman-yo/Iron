import { createId } from './id.js';
import { isWorkoutTemplate, legacyWorkoutTemplate, validateWorkoutTemplate, assertPrescription, WORKOUT_MODEL_VERSION } from './workout-template.js';
import { validatePlanTemplate } from './builder.js';
import { validateCustomExercise } from './exercise-catalog.js';

// One constructor for every workout; the stored shape extends the v1 envelope.
export function createSession(source, catalog) {
  const template = validateWorkoutTemplate(isWorkoutTemplate(source) ? source : legacyWorkoutTemplate(source));
  const builder = Object.hasOwn(template, 'archived');
  if (builder) {
    validatePlanTemplate(template);
    if (template.archived) throw new Error('Восстановите тренировку из архива.');
  }
  const exercisesById = new Map();
  for (const exercise of catalog) {
    if (!exercise || typeof exercise.id !== 'string' || !exercise.id || typeof exercise.name !== 'string' || !exercise.name || exercisesById.has(exercise.id)) throw new Error('Некорректный каталог упражнений.');
    if (exercise.origin === 'custom') validateCustomExercise(exercise);
    exercisesById.set(exercise.id, exercise);
  }
  return {
    schemaVersion: 1, workoutModelVersion: WORKOUT_MODEL_VERSION,
    id: createId(), templateId: template.id, templateVersion: template.version, trainingProgramId: template.trainingProgramId ?? null,
    // Historical aliases keep History/Analytics and old snapshots compatible.
    programId: template.id, programVersion: template.version, programName: template.name,
    startedAt: new Date().toISOString(), completedAt: null, status: 'in_progress',
    blocks: template.blocks.map(block => ({ id: block.id, name: block.name, exercises: block.items.map(item => {
      const exercise = exercisesById.get(item.exerciseId);
      if (!exercise) throw new Error(`Неизвестное упражнение: ${item.exerciseId}`);
      const measurementMode = builder ? item.measurementMode : exercise.measurementMode ?? null;
      item.sets.forEach(set => assertPrescription(set, measurementMode));
      return {
        itemId: item.id, exerciseId: exercise.id, name: exercise.name, perSide: item.perSide,
        origin: exercise.origin ?? 'builtin', exerciseVersion: exercise.version ?? null,
        category: exercise.category ?? null, measurementMode, units: structuredClone(builder ? item.units : exercise.units ?? null),
        ...(builder ? { load: item.load, dumbbells: item.dumbbells } : {}),
        primaryMuscles: structuredClone(exercise.primaryMuscles ?? null), secondaryMuscles: structuredClone(exercise.secondaryMuscles ?? null),
        equipment: structuredClone(exercise.equipment ?? null), unilateral: exercise.unilateral ?? null,
        technique: structuredClone(exercise.technique ?? null), warning: exercise.warning ?? null, notes: exercise.notes ?? null,
        status: 'pending', skippedAt: null, skipReason: null,
        sets: item.sets.map((set, index) => ({
          id: createId(), prescriptionId: set.id, number: index + 1,
          ...(builder ? { plannedType: set.type, plannedRange: structuredClone(set.range), plannedBand: set.band } : {}),
          plannedReps: set.reps ?? null, plannedDurationSeconds: set.durationSeconds ?? null,
          plannedWeightKg: set.weightKg ?? null, plannedDistanceMeters: set.distanceMeters ?? null, plannedRestSeconds: set.restSeconds ?? null,
          actualReps: null, actualDurationSeconds: null, actualWeightKg: null, actualDistanceMeters: null,
          status: 'pending', completedAt: null,
        })),
      };
    }) })),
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
  for (const block of session.blocks) for (const item of block.exercises) {
    delete item.extraDraft;
    for (const set of [...item.sets,...(item.extraSets ?? [])]) delete set.factDraft;
  }
  session.status = "completed";
  session.completedAt = new Date(end).toISOString();
}

function findExercise(session, blockId, exerciseId) {
  if (session.status !== "in_progress") {
    throw new Error("Изменять можно только незавершённое занятие.");
  }
  const items = session.blocks.find(block => block.id === blockId)?.exercises ?? [];
  const exact = items.find(item => item.itemId === exerciseId);
  const matches = exact ? [exact] : items.filter(item => item.exerciseId === exerciseId);
  if (matches.length !== 1) throw new Error('Элемент не найден или неоднозначен: используйте itemId.');
  return matches[0];
}

export function updateExerciseStatus(exercise) {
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
  const set = exercise.sets.find(item => typeof setNumber === "string" ? item.id === setNumber : item.number === setNumber);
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


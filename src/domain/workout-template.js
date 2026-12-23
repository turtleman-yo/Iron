import { createId } from './id.js';
import { MODES } from './exercise-catalog.js';

export const WORKOUT_MODEL_VERSION = 1;
export const isWorkoutTemplate = template => template?.kind === 'workout-template';
const text = value => typeof value === 'string' && value.trim().length > 0;
const positive = value => value == null || Number.isSafeInteger(value) && value > 0;
const quantity = value => value == null || typeof value === 'number' && Number.isFinite(value) && value >= 0;
const unique = values => new Set(values).size === values.length;

export function assertPrescription(set, mode = null) {
  if (!set || !text(set.id) || !positive(set.reps) || !positive(set.durationSeconds) ||
    !positive(set.restSeconds) || !quantity(set.weightKg) || !quantity(set.distanceMeters)) {
    throw new Error('Некорректное назначение подхода.');
  }
  const allowed = { reps: ['reps'], duration: ['durationSeconds'], weight_reps: ['weightKg', 'reps'], distance_duration: ['distanceMeters', 'durationSeconds'] };
  if (mode !== null && !Object.hasOwn(MODES, mode)) throw new Error('Неизвестный режим измерения.');
  if (mode && ['reps', 'durationSeconds', 'weightKg', 'distanceMeters'].some(key => set[key] != null && !allowed[mode].includes(key))) {
    throw new Error('Назначение не соответствует режиму измерения упражнения.');
  }
}

export function validateWorkoutTemplate(template) {
  if (!isWorkoutTemplate(template) || template.schemaVersion !== 1 || !text(template.id) ||
    !Number.isSafeInteger(template.version) || template.version < 1 || !text(template.name) ||
    !(template.trainingProgramId == null || text(template.trainingProgramId)) || !Array.isArray(template.blocks)) {
    throw new Error('Неизвестный или повреждённый шаблон тренировки.');
  }
  const blockIds = [], itemIds = [], prescriptionIds = [];
  for (const block of template.blocks) {
    if (!block || !text(block.id) || !text(block.name) || !Array.isArray(block.items)) throw new Error('Некорректный блок шаблона.');
    blockIds.push(block.id);
    for (const item of block.items) {
      if (!item || !text(item.id) || !text(item.exerciseId) || item.id === item.exerciseId ||
        typeof item.perSide !== 'boolean' || !Array.isArray(item.sets) || !item.sets.length) throw new Error('Некорректный элемент тренировки.');
      itemIds.push(item.id);
      for (const set of item.sets) { assertPrescription(set); prescriptionIds.push(set.id); }
    }
  }
  if (!unique(blockIds) || !unique(itemIds) || !unique(prescriptionIds)) throw new Error('Повторяющиеся идентификаторы шаблона.');
  return template;
}

// Compatibility input only. IDs are created once on explicit session creation,
// never derived from an exercise name or its array position and never backfilled.
export function legacyWorkoutTemplate(program) {
  if (!program || program.schemaVersion !== 1 || !Array.isArray(program.blocks)) throw new Error('Неизвестный шаблон тренировки.');
  return validateWorkoutTemplate({
    kind: 'workout-template', schemaVersion: 1, id: program.id, version: program.version, name: program.name, trainingProgramId: null,
    blocks: program.blocks.map(block => ({ id: block.id, name: block.name, items: block.exercises.map(item => {
      if (!Number.isSafeInteger(item.sets) || item.sets < 1) throw new Error('Некорректное число подходов.');
      return { id: createId(), exerciseId: item.exerciseId, perSide: item.perSide ?? false,
        sets: Array.from({ length: item.sets }, () => ({ id: createId(), reps: item.reps, durationSeconds: item.durationSeconds,
          weightKg: null, distanceMeters: null, restSeconds: null })) };
    }) })),
  });
}

// One read-only presentation of canonical templates and stored v1/v2 snapshots.
export function savedPrescription(item, set) {
  return { id: set.prescriptionId ?? set.id, reps: set.plannedReps, durationSeconds: set.plannedDurationSeconds,
    weightKg: set.plannedWeightKg ?? null, distanceMeters: set.plannedDistanceMeters ?? null,
    restSeconds: set.plannedRestSeconds ?? null,
    ...(Object.hasOwn(item, 'load') ? { load: item.load, dumbbells: item.dumbbells, measurementMode: item.measurementMode,
      type: set.plannedType, range: set.plannedRange, band: set.plannedBand } : {}) };
}

export function workoutBlocks(source) {
  if (!isWorkoutTemplate(source)) return source.blocks.map(block => ({ ...block, exercises: block.exercises.map(item => ({
    itemId: item.itemId, exerciseId: item.exerciseId, sets: item.sets.length, perSide: item.perSide ?? false,
    prescriptions: item.sets.map(set => savedPrescription(item, set)),
  })) }));
  return source.blocks.map(block => ({ id: block.id, name: block.name, exercises: block.items.map(item => ({
    itemId: item.id, exerciseId: item.exerciseId, sets: item.sets.length, perSide: item.perSide, prescriptions: item.load ? item.sets.map(set => ({
      ...set, load: item.load, dumbbells: item.dumbbells, measurementMode: item.measurementMode,
    })) : item.sets,
  })) }));
}

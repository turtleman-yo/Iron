import { createId } from './id.js';
import { MODE_UNITS } from './exercise-catalog.js';
import { validateWorkoutTemplate, assertPrescription } from './workout-template.js';

export const loads = {
  none: 'Без внешнего веса', bar: 'Штанга', dumbbell: 'Гантели', machine: 'Тренажёр',
  assistance: 'Противовес', resistance: 'Резинка · сопротивление', support: 'Резинка · помощь',
};
export const isBand = load => ['resistance', 'support'].includes(load);
export const isTimed = mode => ['duration', 'distance_duration'].includes(mode);


export function newDraft() {
  return { kind: 'workout-template', schemaVersion: 1, id: createId(), version: 0, name: '',
    archived: false, blocks: [{ id: createId(), name: 'Упражнения', items: [] }] };
}

export function duplicate(template) {
  const copy = structuredClone(template);
  copy.id = createId();
  copy.name += ' · копия';
  copy.archived = false;
  copy.version = 0;
  for (const block of copy.blocks) {
    block.id = createId();
    for (const item of block.items) {
      item.id = createId();
      for (const set of item.sets) set.id = createId();
    }
  }
  return copy;
}

export function newItem(exercise) {
  const measurementMode = exercise.measurementMode;
  return { id: createId(), exerciseId: exercise.id, measurementMode,
    units: MODE_UNITS[measurementMode] ?? null, perSide: exercise.unilateral === true,
    load: measurementMode === 'weight_reps' ? null : 'none', dumbbells: null, sets: [] };
}

export function configure(item, mode, load) {
  const changedMode = isTimed(mode) !== isTimed(item.measurementMode);
  if (item.load !== load) {
    item.dumbbells = null;
    for (const set of item.sets) {
      set.weightKg = null;
      set.band = null;
    }
  }
  if (changedMode) for (const set of item.sets) {
    set.reps = set.durationSeconds = set.range = null;
  }
  item.measurementMode = mode;
  item.units = MODE_UNITS[mode] ?? null;
  item.load = load;
}

export function integer(value, label) {
  if (value === '' || value == null) return null;
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(+value) || +value < 1)
    throw new Error(label + ' — целое число больше нуля.');
  return +value;
}

export function planSet(item, form) {
  const timed = isTimed(item.measurementMode);
  const low = integer(form.low, timed ? 'Секунды' : 'Повторения');
  const high = form.interval ? integer(form.high, 'Верхняя граница') : null;
  if (form.interval && ((low === null) !== (high === null) || low > high))
    throw new Error('Заполните обе границы по возрастанию или оставьте обе пустыми.');
  const raw = String(form.weight ?? '').trim().replace(',', '.');
  if (raw && (!/^\d+([.]\d+)?$/.test(raw) || !Number.isFinite(+raw)))
    throw new Error('Проверьте вес. Например, 12,5.');
  const set = { id: form.id ?? createId(), type: form.type, range: high === null ? null : [low, high],
    reps: timed || form.interval ? null : low, durationSeconds: timed && !form.interval ? low : null,
    weightKg: raw ? +raw : null, band: form.band?.trim() || null,
    restSeconds: integer(form.rest, 'Отдых'), distanceMeters: null };
  validatePlan(item, set);
  return set;
}

export function validatePlan(item, set) {
  const mode = item.measurementMode;
  const units = MODE_UNITS[mode];
  if (!Object.hasOwn(MODE_UNITS, mode) || !Object.hasOwn(loads, item.load) ||
      !units || !item.units || Object.keys(units).length !== Object.keys(item.units).length ||
      !Object.entries(units).every(([key, value]) => item.units[key] === value) ||
      (mode === 'weight_reps') !== (item.load !== 'none' && !isBand(item.load)) ||
      (isTimed(mode) && item.load !== 'none')) throw new Error('Выберите режим и оборудование.');
  if (item.dumbbells !== null && (item.load !== 'dumbbell' || !Number.isSafeInteger(item.dumbbells) || item.dumbbells < 1))
    throw new Error('Проверьте количество гантелей.');
  assertPrescription(set, mode);
  if (!['warmup', 'work'].includes(set.type) ||
      (set.band !== null && (!isBand(item.load) || typeof set.band !== 'string' || !set.band.trim())))
    throw new Error('Некорректный тип подхода или резинка.');
  if (item.load === 'assistance' && set.weightKg === 0) throw new Error('Помощь должна быть больше нуля.');
  const r = set.range;
  if (r !== null && (!Array.isArray(r) || r.length !== 2 || !r.every(n => Number.isSafeInteger(n) && n > 0) ||
      r[0] > r[1] || set.reps != null || set.durationSeconds != null)) throw new Error('Проверьте диапазон.');
}

export function validatePlanTemplate(template) {
  validateWorkoutTemplate(template);
  if (template.blocks.length !== 1 || !template.blocks[0].items.length || typeof template.archived !== 'boolean')
    throw new Error('Добавьте упражнения.');
  for (const item of template.blocks[0].items) for (const set of item.sets) validatePlan(item, set);
  return template;
}

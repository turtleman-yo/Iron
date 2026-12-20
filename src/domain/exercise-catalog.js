import { createId } from './id.js';

// Exercise definitions, independent from prescriptions and workout results.
export const CATEGORIES = Object.freeze({ strength: "Силовое", mobility: "Мобильность", cardio: "Кардио", balance: "Баланс", other: "Другое" });
export const MODES = Object.freeze({ reps: "Повторения", duration: "Длительность", weight_reps: "Вес + повторения", distance_duration: "Дистанция + длительность" });
export const MODE_UNITS = Object.freeze({ reps: Object.freeze({ reps: "count" }), duration: Object.freeze({ duration: "s" }), weight_reps: Object.freeze({ weight: "kg", reps: "count" }), distance_duration: Object.freeze({ distance: "m", duration: "s" }) });
export const UNIT_LABELS = Object.freeze({ count: "повторения", s: "секунды", kg: "килограммы", m: "метры" });
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export class CatalogError extends Error {}
function optionalText(value, label, max = 5000) {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value !== "string" || value.length > max) throw new CatalogError(`Проверьте поле «${label}».`);
  return value.trim() || null;
}
function tags(value, label) {
  if (value == null) return null;
  if (!Array.isArray(value) || value.length > 30) throw new CatalogError(`Проверьте поле «${label}».`);
  const result = [];
  for (const tag of value) {
    const text = optionalText(tag, label, 100);
    if (text && !result.some((v) => v.toLocaleLowerCase("ru") === text.toLocaleLowerCase("ru"))) result.push(text);
  }
  return result.length ? result : null;
}
export function normalizeExercise(input) {
  if (!input || typeof input !== "object") throw new CatalogError("Не удалось прочитать упражнение.");
  const name = optionalText(input.name, "Название", 160);
  if (!name) throw new CatalogError("Введите название упражнения.");
  if (!Object.hasOwn(CATEGORIES, input.category)) throw new CatalogError("Выберите категорию.");
  if (!Object.hasOwn(MODES, input.measurementMode)) throw new CatalogError("Выберите режим измерения.");
  if (![null, undefined, true, false].includes(input.unilateral)) throw new CatalogError("Проверьте одностороннее выполнение.");
  return { name, category: input.category, measurementMode: input.measurementMode,
    units: { ...MODE_UNITS[input.measurementMode] },
    primaryMuscles: tags(input.primaryMuscles, "Основные группы мышц"), secondaryMuscles: tags(input.secondaryMuscles, "Дополнительные группы мышц"),
    equipment: tags(input.equipment, "Оборудование"), unilateral: input.unilateral ?? null,
    technique: optionalText(input.technique, "Техника"), notes: optionalText(input.notes, "Заметки") };
}
export function createCustomExercise(input, id = createId()) {
  if (typeof id !== "string" || !uuid.test(id)) throw new CatalogError("Не удалось создать идентификатор упражнения.");
  return { ...normalizeExercise(input), id, origin: "custom", version: 1, archived: false };
}
export function validateCustomExercise(record) {
  if (!record || record.origin !== "custom" || typeof record.id !== "string" || !uuid.test(record.id) || !Number.isSafeInteger(record.version) || record.version < 1 || typeof record.archived !== "boolean") throw new CatalogError("Неизвестный или повреждённый каталог упражнений.");
  const normal = normalizeExercise(record);
  for (const [key, value] of Object.entries(normal)) {
    const valid = key === "units" ? record.units && Object.keys(record.units).length === Object.keys(value).length && Object.entries(value).every(([unit, symbol]) => record.units[unit] === symbol)
      : JSON.stringify(value) === JSON.stringify(record[key]);
    if (!valid) throw new CatalogError("Неизвестные или повреждённые поля упражнения.");
  }
  return record;
}
export function reviseExercise(record, input) {
  validateCustomExercise(record);
  if (record.version === Number.MAX_SAFE_INTEGER) throw new CatalogError("Версия упражнения не поддерживается.");
  return { ...record, ...normalizeExercise(input), version: record.version + 1 };
}
export function archiveExercise(record, archived) {
  validateCustomExercise(record);
  if (typeof archived !== "boolean") throw new CatalogError("Неизвестное состояние архива.");
  return record.archived === archived ? { ...record } : { ...reviseExercise(record, record), archived };
}
export function catalogEntries(builtins, custom) {
  const ids = new Set(builtins.map((e) => e.id));
  for (const e of custom) {
    validateCustomExercise(e);
    if (ids.has(e.id)) throw new CatalogError("Повторяющийся идентификатор упражнения.");
    ids.add(e.id);
  }
  return [...builtins.map((e) => ({ id: e.id, name: e.name, origin: "builtin", version: null, archived: false,
    category: null, primaryMuscles: null, secondaryMuscles: null, equipment: null,
    measurementMode: null, units: null, unilateral: null, technique: e.technique ? structuredClone(e.technique) : null, warning: e.warning ?? null, notes: null })), ...custom];
}
export function filterExercises(entries, { query = "", category = "all", view = "all" } = {}) {
  const normalized = (s) => s.normalize("NFKC").toLocaleLowerCase("ru").replaceAll("ё", "е").trim();
  const q = normalized(query);
  return entries.filter((e) => (view === "archive" ? e.archived : !e.archived) &&
    (view !== "custom" || e.origin === "custom") && (category === "all" || (category === "unknown" ? e.category === null : e.category === category)) && normalized(e.name).includes(q));
}
// Future Builder: archive affects new choices only. Existing references still resolve by ID.
export const resolveExercise = (entries, id) => entries.find((e) => e.id === id) ?? null;
export const selectableExercises = (entries) => entries.filter((e) => !e.archived);

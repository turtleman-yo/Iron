import { createCustomExercise, reviseExercise, archiveExercise, validateCustomExercise, CatalogError } from "../domain/exercise-catalog.js";
export const CATALOG_STORAGE_KEY = "iron:custom-exercises:v1";
function loadEnvelope(storage) {
  const raw = storage.getItem(CATALOG_STORAGE_KEY);
  if (raw === null) return { schemaVersion: 1, exercises: [] };
  let data;
  try { data = JSON.parse(raw); } catch { throw new CatalogError("Каталог повреждён. Исходные данные сохранены."); }
  if (!data || data.schemaVersion !== 1 || !Array.isArray(data.exercises)) throw new CatalogError("Версия каталога не поддерживается. Исходные данные сохранены.");
  const ids = new Set();
  for (const record of data.exercises) {
    validateCustomExercise(record);
    if (ids.has(record.id)) throw new CatalogError("Каталог содержит повторяющиеся идентификаторы.");
    ids.add(record.id);
  }
  return data;
}
export function loadCustomExercises(storage = globalThis.localStorage) {
  return loadEnvelope(storage).exercises;
}
export function addCustomExercise(input, storage = globalThis.localStorage) {
  const envelope = loadEnvelope(storage);
  const entries = envelope.exercises;
  const record = createCustomExercise(input);
  if (entries.some((e) => e.id === record.id)) throw new CatalogError("Идентификатор уже существует. Повторите сохранение.");
  storage.setItem(CATALOG_STORAGE_KEY, JSON.stringify({ ...envelope, exercises: [...entries, record] }));
  return record;
}
function change(id, expectedVersion, operation, storage) {
  const envelope = loadEnvelope(storage);
  const entries = envelope.exercises;
  const record = entries.find((e) => e.id === id);
  if (!record) throw new CatalogError("Упражнение не найдено. Данные не изменены.");
  if (record.version !== expectedVersion) throw new CatalogError("Упражнение изменено в другом окне. Сохраните введённый текст и откройте упражнение заново.");
  const updated = operation(record);
  storage.setItem(CATALOG_STORAGE_KEY, JSON.stringify({ ...envelope, exercises: entries.map((e) => e.id === id ? updated : e) }));
  return updated;
}
export const editCustomExercise = (id, version, input, storage = globalThis.localStorage) => change(id, version, (e) => reviseExercise(e, input), storage);
export const setExerciseArchived = (id, version, archived, storage = globalThis.localStorage) => change(id, version, (e) => archiveExercise(e, archived), storage);

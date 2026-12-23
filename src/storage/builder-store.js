import { MODES } from '../domain/exercise-catalog.js';
import { loads, validatePlan, validatePlanTemplate } from '../domain/builder.js';

export const BUILDER_KEY = 'iron:workout-templates:v1';
const uuid = value => /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(value);

function validate(data) {
  if (data?.schemaVersion !== 1 || !Array.isArray(data.templates) ||
      !Number.isSafeInteger(data.revision) || data.revision < 0 ||
      new Set(data.templates.map(t => t.id)).size !== data.templates.length)
    throw new Error('Неизвестный формат шаблонов.');
  for (const t of [...data.templates, ...(data.draft === null ? [] : [data.draft])]) {
    if (!uuid(t.id) || t.kind !== 'workout-template' || t.schemaVersion !== 1 ||
        typeof t.archived !== 'boolean' || typeof t.name !== 'string' || !Number.isSafeInteger(t.version) || t.version < 0 ||
        t.blocks.length !== 1 || !uuid(t.blocks[0].id) || !Array.isArray(t.blocks[0].items))
      throw new Error('Повреждён шаблон.');
    for (const item of t.blocks[0].items) {
      if (!uuid(item.id) || typeof item.perSide !== 'boolean' ||
          !(item.measurementMode === null || Object.hasOwn(MODES,item.measurementMode)) ||
          !(item.load === null || Object.hasOwn(loads,item.load)) || typeof item.exerciseId !== 'string' || !Array.isArray(item.sets) ||
          item.sets.some(set => !uuid(set.id))) throw new Error('Повреждены назначения.');
      if (t === data.draft && item.load && item.measurementMode)
        for (const set of item.sets) validatePlan(item, set);
    }
    if (t !== data.draft) validatePlanTemplate(t);
  }
  return data;
}

export function loadBuilder(storage = globalThis.localStorage) {
  const raw = storage.getItem(BUILDER_KEY);
  if (raw === null) return { schemaVersion: 1, revision: 0, templates: [], draft: null };
  try { return validate(JSON.parse(raw)); }
  catch { throw new Error('Не удалось прочитать шаблоны. Исходные данные сохранены.'); }
}

// One write commits a template and clears its draft together.
export function writeBuilder(previous, changes, storage = globalThis.localStorage) {
  const current = loadBuilder(storage);
  if (current.revision !== previous.revision) throw new Error('Шаблоны изменились в другом окне. Обновите страницу.');
  const next = validate({ ...current, ...changes, revision: current.revision + 1 });
  try { storage.setItem(BUILDER_KEY, JSON.stringify(next)); }
  catch { throw new Error('Не удалось сохранить изменения. Проверьте свободное место и повторите.'); }
  return next;
}

export function saveTemplate(data, draft, storage) {
  const existing = data.templates.find(t => t.id === draft.id);
  if ((existing?.version ?? 0) !== draft.version) throw new Error('Версия шаблона изменилась.');
  const template = validatePlanTemplate({ ...draft, name: draft.name.trim(), version: draft.version + 1 });
  return writeBuilder(data, { templates: [template, ...data.templates.filter(t => t.id !== draft.id)], draft: null }, storage);
}

import { isBand } from './builder.js';
import { createId } from './id.js';

export function fields(item, set) {
  const result = [];
  if (isBand(item.load)) result.push(['actualBand', item.load === 'support' ? 'Резинка · помощь' : 'Резинка · сопротивление', 'text']);
  if (item.units?.weight && !isBand(item.load)) result.push(['actualWeightKg',
    item.load === 'assistance' ? 'Помощь, кг' : item.load === 'dumbbell' ? 'На гантель, кг' : 'Вес, кг', 'decimal']);
  if (item.units?.reps || (!item.units && (set?.plannedReps != null || set?.plannedDurationSeconds == null)))
    result.push(['actualReps', 'Повторы', 'numeric']);
  if (item.units?.duration || (!item.units && (set?.plannedDurationSeconds != null || set?.plannedReps == null)))
    result.push(['actualDurationSeconds', 'Время, сек', 'numeric']);
  return result;
}

export function parseActual(item, set, input) {
  const values = {};
  for (const [key,label,mode] of fields(item,set)) {
    const raw = String(input[key] ?? '').trim();
    if (!raw) values[key] = null;
    else if (mode === 'text' && raw.length <= 100) values[key] = raw;
    else {
      const n = Number(raw.replace(',', '.'));
      const valid = mode === 'numeric' ? /^\d+$/.test(raw) && Number.isSafeInteger(n) && n > 0
        : mode === 'decimal' && /^\d+([.,]\d+)?$/.test(raw) && Number.isFinite(n) && (item.load !== 'assistance' || n > 0);
      if (!valid) throw new Error('Проверьте поле «' + label + '».');
      values[key] = n;
    }
  }
  return values;
}

export function previousResult(item,id) {
  return [...item.sets,...(item.extraSets ?? [])].filter(s => s.id !== id && s.status === 'completed' &&
    fields(item,s).some(([k]) => s[k] != null)).sort((a,b) => (b.resultOrder ?? 0)-(a.resultOrder ?? 0) ||
      Date.parse(b.completedAt)-Date.parse(a.completedAt))[0];
}

export function resultCounts(items) {
  const planned = items.flatMap(i=>i.sets).filter(s=>s.status==='completed');
  const extra = items.flatMap(i=>i.extraSets ?? []).filter(s=>s.status==='completed');
  const all = [...planned,...extra];
  const count = type => all.filter(s => (s.plannedType ?? s.type) === type).length;
  return {extra:extra.length, totalDone:all.length, warmups:count('warmup'), work:count('work')};
}

export function newExtra(item) {
  return {id:createId(),itemId:item.itemId ?? item.exerciseId,type:'work',status:'pending',completedAt:null,
    actualWeightKg:null,actualDurationSeconds:null,actualReps:null,actualDistanceMeters:null};
}

export function recordResult(item, set, input, withoutMeasurement=false) {
  if (item.status === 'skipped_pain') throw new Error('Сначала отмените пропуск.');
  const values = parseActual(item,set,withoutMeasurement ? {} : input);
  if (!withoutMeasurement && Object.values(values).every(v=>v===null)) throw new Error('Введите факт или выберите «Выполнено без замера».');
  if (withoutMeasurement && set.actualDistanceMeters != null) throw new Error('Сохранён замер дистанции.');
  const order = Math.max(0,...[...item.sets,...(item.extraSets ?? [])].map(s=>s.resultOrder ?? 0))+1;
  Object.assign(set, values, {status:'completed',completedAt:set.completedAt ?? new Date().toISOString(),resultOrder:order});
  delete set.factDraft;
}

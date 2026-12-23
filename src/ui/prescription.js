import { loads, isTimed } from '../domain/builder.js';
import { escapeHtml } from './format.js';

export function prescriptionMetrics(set) {
  const parts = [];
  if (set.type) parts.push(set.type === 'warmup' ? 'Разминка' : 'Рабочий');
  if (set.range) parts.push(set.range.join('–') + (isTimed(set.measurementMode) ? ' сек' : ' повт.'));
  if (set.load && set.load !== 'none') parts.push(loads[set.load]);
  if (set.band) parts.push(set.band);
  if (set.dumbbells) parts.push('Гантелей: ' + set.dumbbells);
  if (set.reps != null) parts.push(`${set.reps} повт.`);
  if (set.durationSeconds != null) parts.push(`${set.durationSeconds} сек`);
  if (set.weightKg != null) parts.push(`${set.weightKg} кг${set.load === "dumbbell" ? " на гантель" : ""}`);
  if (set.distanceMeters != null) parts.push(`${set.distanceMeters} м`);
  if (set.restSeconds != null) parts.push(`отдых ${set.restSeconds} сек`);
  return parts.join(' · ') || 'Не задано';
}

export function hasIndividualPrescriptions(item) {
  const values = item.prescriptions.map(prescriptionMetrics);
  return values.some(value => value !== values[0]);
}

export function prescriptionMarkup(item) {
  const individual = hasIndividualPrescriptions(item);
  const first = item.prescriptions[0];
  const count = item.sets;
  const ending = count % 100 >= 11 && count % 100 <= 14 ? 'подходов' : count % 10 === 1 ? 'подход' : count % 10 >= 2 && count % 10 <= 4 ? 'подхода' : 'подходов';
  const metrics = first ? prescriptionMetrics(first) : 'Не задано';
  return `<p class="prescription">${count} ${ending}${individual ? ' · Индивидуальные назначения' : metrics !== 'Не задано' ? ` × ${escapeHtml(metrics)}` : ''}${item.perSide ? ' на каждую сторону' : ''}</p>${metrics === 'Не задано' && !individual ? '<p class="prescription-note">Повторы и длительность: <span>Не задано</span></p>' : ''}`;
}

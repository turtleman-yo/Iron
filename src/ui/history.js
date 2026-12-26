import { countsMarkup } from './actual.js';
import { getHistoryEntry } from "../domain/history.js";
import { escapeHtml, formatSessionDate, formatDuration, formatDurationShort } from "./format.js";
import { resultHref } from "./routes.js";

const compactLabels = { full: 'Полностью', partial: 'Частично', zero: 'Без выполнения', no_assignments: 'Нет назначений' };
const executionLabels = {
  full: "Все подходы выполнены",
  partial: "Частичное выполнение",
  zero: "Нет выполненных подходов",
  no_assignments: "Нет назначений",
};

// Одна карточка для истории и результатов выбранного периода Analytics.
export function historyCardMarkup(session, context = {}, { compact = false } = {}) {
  const entry = getHistoryEntry(session);
  const breakdown = countsMarkup(session.blocks.flatMap(b=>b.exercises));
  if (compact) return `<li><a class="block-card history-card history-card-compact" data-history-id="${escapeHtml(entry.id)}" data-execution="${entry.execution}" href="${escapeHtml(resultHref(entry.id, context))}"><div class="card-heading"><h2 class="history-title">${escapeHtml(entry.name)}</h2><span class="badge" aria-label="${executionLabels[entry.execution]}">${compactLabels[entry.execution]}</span></div><p class="history-date"><time datetime="${escapeHtml(entry.startedAt)}">${escapeHtml(formatSessionDate(entry.startedAt))}</time></p><p class="history-state">Подходы: <span class="numeric">${entry.completed} из ${entry.total}</span></p>${breakdown}<p class="history-duration" aria-label="${escapeHtml(formatDuration(entry.durationSeconds))}, от начала до завершения, включая перерывы">${formatDurationShort(entry.durationSeconds)}</p></a></li>`;
  return `<li>
    <a class="block-card history-card" data-history-id="${escapeHtml(entry.id)}" data-execution="${entry.execution}"
      href="${escapeHtml(resultHref(entry.id, context))}">
      <h2 class="history-title">${escapeHtml(entry.name)}</h2>
      <p class="history-date">Начато <time datetime="${escapeHtml(entry.startedAt)}">${escapeHtml(formatSessionDate(entry.startedAt))}</time></p>
      <p class="history-state">${executionLabels[entry.execution]}</p>
      ${breakdown}<div class="progress-info"><span>Подходы: ${entry.completed} из ${entry.total}</span>
        <span class="progress-value">${entry.percent === null ? "Нет назначений" : `${entry.percent}%`}</span></div>
      ${entry.total > 0 ? `<progress class="block-progress" value="${entry.completed}" max="${entry.total}" aria-label="Выполнено ${entry.completed} из ${entry.total} подходов"></progress>` : ""}
      <p class="history-duration">${formatDuration(entry.durationSeconds)}</p>
      <p class="progress-note">От начала до завершения, включая перерывы</p>
    </a>
  </li>`;
}

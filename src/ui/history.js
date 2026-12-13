import { getHistoryEntry } from "../domain/history.js";
import { escapeHtml, formatSessionDate, formatDuration } from "./format.js";

const executionLabels = {
  full: "Все подходы выполнены",
  partial: "Частичное выполнение",
  zero: "Нет выполненных подходов",
  no_assignments: "Нет назначений",
};

// Разметка карточки переиспользуется будущим списком результатов Analytics.
export function historyCardMarkup(session) {
  const entry = getHistoryEntry(session);
  return `<li>
    <a class="block-card history-card" data-history-id="${escapeHtml(entry.id)}" data-execution="${entry.execution}"
      href="#/session/${encodeURIComponent(entry.id)}/summary?from=history">
      <h2 class="history-title">${escapeHtml(entry.name)}</h2>
      <p class="history-date">Начато <time datetime="${escapeHtml(entry.startedAt)}">${escapeHtml(formatSessionDate(entry.startedAt))}</time></p>
      <p class="history-state">${executionLabels[entry.execution]}</p>
      <div class="progress-info"><span>Подходы: ${entry.completed} из ${entry.total}</span>
        <span class="progress-value">${entry.percent === null ? "Нет назначений" : `${entry.percent}%`}</span></div>
      ${entry.total > 0 ? `<progress class="block-progress" value="${entry.completed}" max="${entry.total}" aria-label="Выполнено ${entry.completed} из ${entry.total} подходов"></progress>` : ""}
      <p class="history-duration">${formatDuration(entry.durationSeconds)}</p>
      <p class="progress-note">От начала до завершения, включая перерывы</p>
    </a>
  </li>`;
}

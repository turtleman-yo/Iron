import { resultCounts } from './actual.js';
import { getSessionSummary } from "./progress.js";

// Вход — проверенные адаптером снимки. Отбор и сортировка не меняют исходный массив.
export function getCompletedSessions(sessions) {
  return sessions.filter((session) => session.status === "completed").sort((left, right) => {
    const dateOrder = Date.parse(right.startedAt) - Date.parse(left.startedAt);
    return dateOrder || (left.id < right.id ? -1 : left.id > right.id ? 1 : 0);
  });
}

export function getHistoryEntry(session) {
  const summary = getSessionSummary(session);
  return {
    id: session.id,
    name: session.programName,
    startedAt: session.startedAt,
    ...summary,
    percent: summary.total === 0 ? null : Math.round(summary.completed / summary.total * 100),
    execution: summary.total === 0 ? "no_assignments" : resultCounts(session.blocks.flatMap(b=>b.exercises)).totalDone === 0 ? "zero"
      : summary.completed === summary.total ? "full" : "partial",
  };
}

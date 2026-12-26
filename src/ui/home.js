import { countsMarkup } from './actual.js';
import { getSessionSummary } from '../domain/progress.js';
import { getCompletedSessions } from '../domain/history.js';
import { escapeHtml, formatSessionDate } from './format.js';
import { historyCardMarkup } from './history.js';

// Presentation only: elapsed wall-clock time is never written to a session.
export function elapsedTime(startedAt, now = new Date()) {
  const seconds = Math.floor((now.getTime() - Date.parse(startedAt)) / 1000);
  if (!Number.isFinite(seconds) || seconds < 0) return null;
  const minutes = Math.floor(seconds / 60), hours = Math.floor(minutes / 60);
  return hours ? `${hours} ч ${String(minutes % 60).padStart(2, '0')} мин` : `${minutes} мин`;
}
export function progressRing(completed, total) {
  if (!total) return '<p class="muted">Нет назначений.<br>Процент не определён.</p>';
  const percent = Math.round(completed / total * 100), circumference = 2 * Math.PI * 54;
  return `<div class="progress-ring" role="progressbar" aria-label="Выполнение подходов" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${completed}" aria-valuetext="Выполнено ${completed} из ${total}, ${percent}%"><svg viewBox="0 0 128 128" aria-hidden="true"><circle class="ring-track" cx="64" cy="64" r="54"/><circle class="ring-value" cx="64" cy="64" r="54" stroke-dasharray="${circumference}" stroke-dashoffset="${circumference * (1 - completed / total)}"/></svg><span class="ring-label numeric">${percent}%</span></div>`;
}
export function updateHomeElapsed(root, now = new Date()) {
  root.querySelectorAll('[data-elapsed-start]').forEach(node => { node.textContent = elapsedTime(node.dataset.elapsedStart, now) ?? '—'; });
}
export function homeMarkup(sessions, { resumeHref, canResume = true, now = new Date() } = {}) {
  const current = sessions?.find(session => session.status === 'in_progress');
  const last = sessions === null ? null : getCompletedSessions(sessions)[0];
  let content;
  if (current) {
    const summary = getSessionSummary(current);
    content = `<section class="card home-active" aria-label="Текущее занятие"><div class="card-heading"><h2>${escapeHtml(current.programName)}</h2><span class="badge active">В процессе</span></div><div class="home-metrics">${progressRing(summary.completed, summary.total)}<div class="home-values"><p class="home-count numeric">${summary.total ? `${summary.completed}<span> / ${summary.total}</span>` : '—'}</p><p class="caption">${summary.total ? 'подходов выполнено' : 'назначений нет'}</p><p class="home-elapsed numeric" data-elapsed-start="${escapeHtml(current.startedAt)}">${elapsedTime(current.startedAt, now) ?? '—'}</p></div></div>${countsMarkup(current.blocks.flatMap(b=>b.exercises))}<p class="home-time-note">С начала занятия, включая перерывы</p><a class="button full" href="${escapeHtml(resumeHref ?? '#/workouts')}">${canResume ? 'Продолжить' : 'К тренировкам'}</a><details class="home-time-details"><summary>Подробнее о времени</summary><p>Начато <time datetime="${escapeHtml(current.startedAt)}">${escapeHtml(formatSessionDate(current.startedAt))}</time>. Это прошедшее время с момента начала, а не время нагрузки. Включает перерывы и время, когда приложение было закрыто. При переходе через полночь отсчёт не сбрасывается.</p></details></section>`;
  } else {
    content = `<section class="card home-empty"><h2>${sessions === null ? 'Занятия недоступны' : 'С чего начнём?'}</h2><p class="settings-copy">${sessions === null ? 'Попробуйте открыть экран позже. Данные не изменены.' : 'Выбери программу, когда будешь готов к занятию.'}</p><a class="button full" href="#/workouts">Выбрать тренировку</a></section>`;
  }
  return `<h1 class="page-title" tabindex="-1">Твой ритм.</h1><div class="shell-stack">${content}</div>${last ? `<div class="home-section-heading"><h2>Последнее занятие</h2><a href="#/history">Вся история</a></div><ol class="block-list home-history">${historyCardMarkup(last, {}, { compact: true })}</ol>` : ''}`;
}

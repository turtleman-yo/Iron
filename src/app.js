import { rows, openActual, resultDetails, countsMarkup } from './ui/actual.js';
import { homeMarkup, updateHomeElapsed } from './ui/home.js';
import { mountShellGeometry } from './ui/shell-geometry.js';
import { loadBuilder } from './storage/builder-store.js';
import { builderCards, bindCards, mountBuilder } from './ui/builder.js';
import { exercises } from "./data/exercises.js";
import { recoveryTemplate, workoutTemplates, resolveWorkoutTemplate } from "./data/workout-templates.js";
import { workoutBlocks } from "./domain/workout-template.js";
import { catalogEntries } from "./domain/exercise-catalog.js";
import { loadCustomExercises } from "./storage/exercise-catalog-store.js";
import { prescriptionMarkup, prescriptionMetrics } from "./ui/prescription.js";
import { getBlockProgress, getSessionSummary } from "./domain/progress.js";
import { findActiveSession, completeSession, togglePainSkip } from "./domain/session.js";
import { loadSessions, startOrResumeSession, updateActiveSession } from "./storage/session-store.js";
import { getCompletedSessions } from "./domain/history.js";
import { historyCardMarkup } from "./ui/history.js";
import { escapeHtml, formatSessionDate, formatDuration } from "./ui/format.js";
import { getAnalytics } from "./domain/analytics.js";
import { analyticsMarkup } from "./ui/analytics.js";
import { analyticsHref, parseAppRoute, withTheme, workoutHref, sessionBlockHref, resumeSessionHref } from "./ui/routes.js";
import { APP_NAVIGATION, bottomNavigation } from "../design-system/components/bottom-navigation.js";
import { mountExerciseLibrary } from "./ui/exercise-library.js";
import { mountViewport } from "./ui/viewport.js";
import { historyState } from "./ui/history-state.js";

const app = document.querySelector("#app");
const offlineStatus = document.querySelector("#offline-status");
const exercisesById = new Map(exercises.map((exercise) => [exercise.id, exercise]));
let activeSession = null;
let currentTemplate = recoveryTemplate;
let progressAvailable = true;
let library = null;
let theme = "dark";
let renderedHash = null;
const scrollArea = document.querySelector("#shell-content");
const bottomNav = document.querySelector("#bottom-navigation");
const shell = document.querySelector(".iron-shell");
let offlineMessage = offlineStatus.textContent;

const arrow = '<svg class="arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';

function plural(count, forms) {
  const lastTwo = count % 100;
  const last = count % 10;
  return `${count} ${forms[lastTwo >= 11 && lastTwo <= 14 ? 2 : last === 1 ? 0 : last >= 2 && last <= 4 ? 1 : 2]}`;
}

const exerciseCount = (count) => plural(count, ["упражнение", "упражнения", "упражнений"]);
const setCount = (count) => plural(count, ["подход", "подхода", "подходов"]);
const totalSets = (block) => block.exercises.reduce((total, exercise) => total + exercise.sets, 0);

// Представление назначений из активного снимка: новая версия шаблона не меняет занятие.
function programBlocks() {
  return workoutBlocks(activeSession ?? currentTemplate ?? recoveryTemplate);
}

let builderData = null;
function lookupTemplate(id) {
  return resolveWorkoutTemplate(id) ?? builderData?.templates.find(t => t.id === id) ?? null;
}

function readProgress(route) {
  currentTemplate = null;
  try { builderData = loadBuilder(); }
  catch { builderData = null; }
  try {
    const sessions = loadSessions();
    currentTemplate = lookupTemplate(route.name === 'workout' ? route.id : 'recovery');
    activeSession = route.name === 'session-block'
      ? sessions.find(session => session.id === route.id && session.status === 'in_progress') ?? null
      : findActiveSession(sessions, currentTemplate?.id ?? 'recovery');
    if (activeSession && route.name === 'session-block') currentTemplate = lookupTemplate(activeSession.templateId ?? activeSession.programId);
    // Проверяем читаемость прогресса до отрисовки, не скрывая повреждение истории.
    programBlocks().forEach((block) => getBlockProgress(block, activeSession));
    progressAvailable = true;
    document.querySelector("#storage-error").hidden = true;
    return sessions;
  } catch (error) {
    activeSession = null;
    progressAvailable = false;
    const notice = document.querySelector("#storage-error");
    notice.textContent = "Не удалось прочитать сохранённые занятия. Данные не изменены.";
    notice.hidden = false;
    console.error("Ошибка чтения прогресса:", error);
    return null;
  }
}

function progressMarkup(block) {
  if (totalSets(block) === 0) {
    return '<p class="empty-card-note">Упражнения пока не добавлены</p>';
  }
  if (!progressAvailable) return '<p class="empty-card-note">Прогресс недоступен</p>';

  const progress = getBlockProgress(block, activeSession);
  const note = progress.skipped > 0
    ? `Пропущено при боли: ${progress.skipped}`
    : progress.completed === 0 ? "Ещё не начато" : progress.completed === progress.total ? "Все подходы выполнены" : "В процессе";
  return `<div class="progress-info">
      <span>${progress.completed} из ${setCount(progress.total)}</span>
      <span class="progress-value">${progress.percent}%</span>
    </div>
    <progress class="block-progress" value="${progress.completed}" max="${progress.total}"
      aria-label="${escapeHtml(block.name)}: выполнено ${progress.completed} из ${setCount(progress.total)}"></progress>
    <p class="progress-note">${note}</p>
    ${activeSession ? countsMarkup(activeSession.blocks.find(b=>b.id===block.id)?.exercises??[]) : ''}`;
}

function sessionControls() {
  return `<div class="session-controls" data-session-id="${escapeHtml(activeSession.id)}">
    <button class="secondary-button" type="button" data-action="request-finish">Завершить занятие</button>
    <p class="session-error" role="alert" hidden></p>
  </div>`;
}

function startControls(hasCompleted = false) {
  return `<div class="session-controls">
    <button class="primary-link" type="button" data-action="start-session" ${progressAvailable ? "" : "disabled"}>${hasCompleted ? "Начать новое занятие" : "Начать занятие"}</button>
    <p class="session-error" role="alert" hidden></p>
  </div>`;
}

function renderRecovery(sessions) {
  document.title = `${currentTemplate.id === "recovery" ? "Recovery" : currentTemplate.name} — IRON`;
  const blocks = programBlocks();
  const recovery = currentTemplate.id === "recovery";
  const title = recovery ? "Recovery" : activeSession?.programName ?? currentTemplate.name;
  let plan = '';
  if (!recovery && !activeSession) {
    try {
      const entries = catalogEntries(exercises, loadCustomExercises());
      plan = blocks.flatMap(block => block.exercises).map(item => {
        const exercise = entries.find(e => e.id === item.exerciseId);
        return `<li class="card stack"><strong>${escapeHtml(exercise?.name ?? 'Упражнение недоступно')}</strong>
          ${exercise?.warning ? `<p class="exercise-warning">${escapeHtml(exercise.warning)}</p>` : ''}
          ${item.perSide ? '<span>На каждую сторону</span>' : ''}
          ${item.prescriptions.map((set,index) => `<p>${index+1}. ${escapeHtml(prescriptionMetrics(set))}</p>`).join('')}</li>`;
      }).join('');
    } catch { plan = '<li class="notice danger">Не удалось прочитать библиотеку упражнений.</li>'; }
  }
  const count = blocks.reduce((total, block) => total + block.exercises.length, 0);
  const nextBlock = blocks.find((block) => {
    const progress = getBlockProgress(block, activeSession);
    return progress.total > progress.completed + progress.skipped;
  }) ?? blocks.find((block) => block.exercises.length > 0);
  app.innerHTML = `${backLink("#/workouts", "Тренировки")}<p class="eyebrow">${recovery ? "Мобильность и восстановление" : "Тренировка"}</p>
    <h1 class="page-title" tabindex="-1">${escapeHtml(title)}</h1>
    ${recovery ? '<p class="page-description">Восстановление в твоём темпе.</p>' : ""}
    <section class="session-panel" aria-label="Текущее занятие">
      ${activeSession ? `<p class="session-heading">Занятие продолжается</p>
        <p class="session-description">Начато ${escapeHtml(formatSessionDate(activeSession.startedAt))}</p>
        <a class="primary-link" href="${nextBlock ? sessionBlockHref(activeSession.id, nextBlock.id) : "#/"}">Продолжить занятие</a>
        ${sessionControls()}` : `<p class="session-heading">${progressAvailable ? recovery ? "Готовы к восстановлению?" : "Готовы к тренировке?" : "Занятие недоступно"}</p>
        ${currentTemplate.archived ? '<p>Восстановите тренировку из архива для запуска.</p>' : startControls(sessions?.some((session) => session.programId === currentTemplate.id && session.status === "completed"))}`}
    </section>
    <div class="section-summary"><span>${recovery ? "Блоки восстановления" : "План тренировки"}</span><span>${exerciseCount(count)}</span></div>
    <ul class="block-list">${plan || blocks.map((block, index) => `<li>
      <a class="block-card" href="${activeSession ? sessionBlockHref(activeSession.id, block.id) : recovery ? `#/recovery/${encodeURIComponent(block.id)}` : workoutHref(currentTemplate.id)}" aria-labelledby="title-${escapeHtml(block.id)}">
        <div class="card-top"><span class="block-number" aria-hidden="true">${String(index + 1).padStart(2, "0")}</span>${arrow}</div>
        <h2 class="block-name" id="title-${escapeHtml(block.id)}">${escapeHtml(block.name)}</h2>
        <p class="block-meta">${exerciseCount(block.exercises.length)} · ${setCount(totalSets(block))}</p>
        ${progressMarkup(block)}
      </a>
    </li>`).join("")}</ul>`;
}

function renderHome(sessions) {
  document.title = 'Главная — IRON';
  const current = sessions?.find(session => session.status === 'in_progress');
  app.innerHTML = homeMarkup(sessions, { resumeHref: current ? resumeSessionHref(current) : undefined });
}

function renderWorkouts() {
  document.title = 'Тренировки — IRON';
  app.innerHTML = `<h1 class="page-title" tabindex="-1">Тренировки</h1>
    <div class="shell-stack">${builderData ? builderCards(builderData) : '<div class="notice danger">Не удалось прочитать шаблоны. Данные не изменены.</div>'}
    ${workoutTemplates.map(template => { const blocks = workoutBlocks(template); return `<a class="card" href="${workoutHref(template.id)}"><div class="shell-row"><strong>${escapeHtml(template.id === 'recovery' ? 'Recovery' : template.name)}</strong>${arrow}</div>${template.id === 'recovery' ? '<p class="settings-copy">Мобильность и восстановление</p>' : ''}<p class="caption">${exerciseCount(blocks.reduce((n,b)=>n+b.exercises.length,0))} · ${setCount(blocks.reduce((n,b)=>n+totalSets(b),0))}</p></a>`; }).join('')}
    <a class="card" href="#/exercises"><div class="shell-row"><span><strong>Библиотека упражнений</strong><small>Встроенные и пользовательские</small></span>${arrow}</div></a></div>`;
  if (builderData) bindCards(app.querySelector('#builder-list'),builderData,() => renderRoute({moveFocus:true}));
}

function progressNavigation(active) {
  return `<nav class="section-nav" aria-label="Разделы прогресса"><a href="#/history" ${active === "history" ? 'aria-current="page"' : ""}>История</a><a href="${analyticsHref()}" ${active === "analytics" ? 'aria-current="page"' : ""}>Аналитика</a></nav>`;
}

function renderSettings() {
  document.title = "Настройки — IRON";
  app.innerHTML = `<h1 class="page-title" tabindex="-1">Настройки</h1><div class="shell-stack">
    <section class="card"><h2>Оформление</h2><div class="segments" role="group" aria-label="Цветовая тема"><button type="button" class="segment" data-shell-theme="dark" aria-pressed="${theme === "dark"}">Тёмная</button><button type="button" class="segment" data-shell-theme="light" aria-pressed="${theme === "light"}">Светлая</button></div><details class="settings-details"><summary>Как сохраняется тема</summary><p class="caption">Тема сохраняется в текущей ссылке. Новый запуск с главного экрана начинается с тёмной темы.</p></details></section>
    <section class="card"><h2>Данные на устройстве</h2><p class="settings-copy">Занятия и пользовательские упражнения хранятся локально в этом браузере. Облачная синхронизация не подключена.</p></section>
    <section class="card"><h2>Офлайн</h2><p id="settings-offline" class="settings-copy" role="status">${escapeHtml(offlineMessage)}</p></section></div>`;
}

function techniqueMarkup(technique) {
  const sections = [
    ["start", "Исходное положение"], ["movement", "Движение"],
    ["mistakes", "Основные ошибки"], ["precautions", "Меры предосторожности"],
  ];
  return `<details class="technique">
    <summary>Техника выполнения</summary>
    ${typeof technique === "string" ? `<p class="technique-unavailable">${escapeHtml(technique)}</p>` : technique ? `<dl>${sections.map(([key, title]) => `<div><dt>${title}</dt><dd>${escapeHtml(technique[key])}</dd></div>`).join("")}</dl>`
      : '<p class="technique-unavailable">В этом занятии техника не задана.</p>'}
  </details>`;
}

function exerciseMarkup(block, prescription, index) {
  const saved = activeSession?.blocks.find((item) => item.id === block.id)
    ?.exercises.find(item => prescription.itemId ? item.itemId === prescription.itemId : item.exerciseId === prescription.exerciseId);
  const definition = exercisesById.get(prescription.exerciseId);
  const name = saved?.name ?? definition?.name ?? "Упражнение недоступно";
  const technique = saved ? saved.technique : definition?.technique;
  // Предупреждение — общая мера безопасности, в том числе для старого занятия.
  const warning = saved ? saved.warning ?? (prescription.exerciseId === "downward-facing-dog" ? definition?.warning : null) : definition?.warning;
  const status = saved?.status ?? "pending";
  const skipped = status === "skipped_pain";
  const disabled = !progressAvailable || !activeSession;
  const itemKey = saved?.itemId ?? prescription.itemId ?? prescription.exerciseId;

  return `<li class="exercise" data-exercise-id="${escapeHtml(prescription.exerciseId)}" data-item-id="${escapeHtml(itemKey)}" data-block-id="${escapeHtml(block.id)}" data-status="${escapeHtml(status)}">
    <div class="exercise-header">
      <span class="exercise-number" aria-hidden="true">${String(index + 1).padStart(2, "0")}</span>
      <div class="exercise-content">
        <h3 class="exercise-name">${escapeHtml(name)}</h3>
        ${prescriptionMarkup(prescription)}
      </div>
    </div>
    ${prescription.perSide ? '<p class="side-note">Один подход — обе стороны. Отмечайте после выполнения обеих сторон.</p>' : ""}
    ${warning ? `<p class="exercise-warning">${escapeHtml(warning)}</p>` : ""}
    ${status === "completed" ? '<p class="exercise-state">✓ Упражнение выполнено</p>' : skipped ? '<p class="exercise-state is-skipped">Пропущено из-за боли</p>' : ""}
    ${saved ? rows(saved) : ''}
    ${status !== "completed" ? `<button type="button" class="skip-button" data-action="toggle-pain" ${disabled ? "disabled" : ""}>
      ${skipped ? "Отменить пропуск" : "Пропустить из-за боли"}
    </button>` : ""}
    <p class="exercise-error" role="alert" hidden></p>
    ${techniqueMarkup(technique)}
  </li>`;
}

function backLink(href = "#/", label = "На главный экран") {
  return `<a class="back-link" href="${escapeHtml(href)}">${arrow}<span>${escapeHtml(label)}</span></a>`;
}

function renderBlock(block) {
  document.title = `${block.name} — IRON`;
  const overview = currentTemplate ? { href: workoutHref(currentTemplate.id), label: currentTemplate.id === 'recovery' ? 'К программе Recovery' : 'К тренировке' } : { href: '#/workouts', label: 'Тренировки' };
  const recovery = (activeSession?.programId ?? currentTemplate?.id) === 'recovery';
  app.innerHTML = `${backLink(overview.href, overview.label)}
    <p class="eyebrow">${escapeHtml(recovery ? "Recovery" : activeSession?.programName ?? currentTemplate.name)}</p>
    <h1 class="page-title" tabindex="-1">${escapeHtml(block.name)}</h1>
    <p class="page-description">${exerciseCount(block.exercises.length)} · ${setCount(totalSets(block))}</p>
    ${recovery ? '<p class="recovery-safety">Не медицинское назначение. При боли прекратите упражнение и используйте пропуск.</p>' : '<p class="recovery-safety">При боли прекратите упражнение и используйте пропуск.</p>'}
    ${block.exercises.length === 0 ? `<section class="empty-state" aria-labelledby="empty-title">
      <span class="empty-symbol" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="12" cy="12" r="8"/><path d="M8 12h8"/></svg></span>
      <h2 id="empty-title">Здесь пока нет упражнений</h2>
      <p>Этот блок ещё не заполнен.</p>
      <a class="primary-link" href="${escapeHtml(overview.href)}">${escapeHtml(overview.label)}</a>
    </section>` : `${activeSession ? `<p class="session-description">Начато ${escapeHtml(formatSessionDate(activeSession.startedAt))}</p>`
      : `<p class="session-description">Начните занятие, чтобы отмечать подходы.</p>${startControls()}`}
      <div class="block-summary" role="status" aria-live="polite" aria-atomic="true">${progressMarkup(block)}</div>
      <h2 class="list-heading">Упражнения</h2>
      <ol class="exercise-list">${block.exercises.map((prescription, index) => exerciseMarkup(block, prescription, index)).join("")}</ol>
      ${activeSession ? sessionControls() : ""}`}`;
}

let historyVisible = 20;
let historyReturnScroll = 0;
let historyReturnPending = false;
let historyResultHash = null;
let historyEntries = [];

function renderHistory(sessions) {
  document.title = "История тренировок — IRON";
  const completed = sessions === null ? null : getCompletedSessions(sessions);
  historyEntries = completed ?? [];
  app.innerHTML = `
    <h1 class="page-title" tabindex="-1">Прогресс</h1>${progressNavigation("history")}<h2 class="list-heading">История тренировок</h2>
    ${completed === null ? `<section class="empty-state"><h2>История недоступна</h2>
      <p>Не удалось прочитать сохранённые занятия. Попробуйте открыть историю позже. Данные не изменены.</p>
      <a class="primary-link" href="#/">На главный экран</a></section>`
      : completed.length === 0 ? `<section class="empty-state"><h2>Пока нет завершённых тренировок</h2>
        <p>После завершения занятия здесь появятся его результаты. Текущее занятие можно продолжить на главном экране.</p>
        <a class="primary-link" href="#/workouts">К тренировкам</a></section>`
        : `<p class="history-time-note">По дате начала · время включает перерывы</p>
          <ol class="block-list history-list">${completed.slice(0, historyVisible).map((session) => historyCardMarkup(session, {}, { compact: true })).join("")}</ol>${completed.length > historyVisible ? '<button type="button" class="button secondary full" data-history-more>Показать ещё</button><span class="sr-only" role="status" data-history-status></span>' : ""}`}`;
}

function renderAnalytics(sessions, period) {
  document.title = "Аналитика — IRON";
  let stats = null;
  if (sessions !== null) {
    try { stats = getAnalytics(sessions, period, new Date()); }
    catch (error) { console.error("Ошибка расчёта аналитики:", error); }
  }
  app.innerHTML = `${progressNavigation("analytics")}${analyticsMarkup(stats, period)}`;
}

function renderResult(session, returnTo = { href: "#/history", label: "В историю тренировок" }) {
  const summary = getSessionSummary(session);
  const duration = formatDuration(summary.durationSeconds);
  document.title = "Итоги занятия — IRON";
  app.innerHTML = `<p class="eyebrow">Итоги занятия</p>
    <h1 class="page-title" tabindex="-1">Занятие завершено</h1>
    <div class="session-panel">
      <p class="session-heading">${escapeHtml(session.programName)}</p>
      <p class="session-description">Начало: <time datetime="${escapeHtml(session.startedAt)}">${escapeHtml(formatSessionDate(session.startedAt))}</time></p>
      <p class="session-description">Завершение: <time datetime="${escapeHtml(session.completedAt)}">${escapeHtml(formatSessionDate(session.completedAt))}</time></p>
      <p class="result-duration" data-result="duration">${duration}</p>
      <p class="session-description">Время от начала до завершения, включая перерывы.</p>
    </div>
    <dl class="result-stats">
      <div><dt>Выполнено по плану</dt><dd data-result="completed">${summary.completed}</dd></div>
      <div><dt>Пропущено при боли</dt><dd data-result="skipped">${summary.skipped}</dd></div>
      <div><dt>Не выполнено</dt><dd data-result="pending">${summary.pending}</dd></div>
    </dl>
    ${resultDetails(session)}
    <a class="primary-link" href="${escapeHtml(returnTo.href)}">${escapeHtml(returnTo.label)}</a>`;
}

function handleExerciseAction(event) {
  const button = event.target.closest("button[data-action]");
  if (!button || button.disabled) return;
  const card = button.closest(".exercise");
  if (!card || !activeSession) return;
  const block = programBlocks().find(item => item.id === card.dataset.blockId);
  const index = block?.exercises.findIndex(item => (item.itemId ?? item.exerciseId) === card.dataset.itemId);
  if (!block || index === -1) return;

  try {
    const refresh = session => {
      activeSession = session;
      progressAvailable = true;
      document.querySelector("#storage-error").hidden = true;
      const current = app.querySelectorAll(".exercise")[index];
      if (!current) return;
      const open = current.querySelector("details")?.open;
      current.outerHTML = exerciseMarkup(block, block.exercises[index], index);
      app.querySelector(".block-summary").innerHTML = progressMarkup(block);
      const updated = app.querySelectorAll(".exercise")[index];
      if (open) updated.querySelector("details").open = true;
      if (button.dataset.action==='toggle-pain') updated.querySelector('[data-action="toggle-pain"]')?.focus({preventScroll:true});
    };
    if (button.dataset.action==='actual') {
      openActual(activeSession,block.id,card.dataset.itemId,button.dataset.setId,refresh);
    } else if (button.dataset.action==='toggle-pain') {
      refresh(updateActiveSession(activeSession.id,candidate=>togglePainSkip(candidate,block.id,card.dataset.itemId)));
    }
  } catch (error) {
    const notice = card.querySelector(".exercise-error");
    notice.textContent = "Изменение не сохранено. Отметка не применена — попробуйте ещё раз.";
    notice.hidden = false;
    console.error("Ошибка сохранения подхода:", error);
  }
}

function handleSessionAction(event) {
  const button = event.target.closest("button[data-action]");
  if (!button || button.disabled || button.closest(".exercise")) return;
  const controls = button.closest(".session-controls");
  if (!controls) return;
  try {
    if (button.dataset.action === "start-session") {
      if (!resolveWorkoutTemplate(currentTemplate.id)) {
        const latest = loadBuilder().templates.find(t => t.id === currentTemplate.id);
        if (!latest || latest.archived || latest.version !== currentTemplate.version) throw new Error('Шаблон изменился. Откройте его заново.');
      }
      const started = startOrResumeSession(currentTemplate, catalogEntries(exercises, loadCustomExercises()));
      if (currentTemplate.id !== 'recovery') {
        location.hash = withTheme(resumeSessionHref(started),theme);
        return;
      }
      renderRoute({ moveFocus: true });
    } else if (button.dataset.action === "request-finish") {
      const session = loadSessions().find((item) => item.id === controls.dataset.sessionId && item.status === "in_progress");
      if (!session) throw new Error("Занятие уже завершено или недоступно.");
      const summary = getSessionSummary(session);
      controls.innerHTML = `<div class="finish-confirmation">
        <h2 class="session-heading" tabindex="-1">Завершить занятие?</h2>
        <p class="session-description">По плану: ${summary.completed}. Пропущено: ${summary.skipped}. Не выполнено: ${summary.pending}. Черновики не засчитываются и будут удалены.</p>${countsMarkup(session.blocks.flatMap(b=>b.exercises))}
        <button class="primary-link" type="button" data-action="confirm-finish">Сохранить и завершить</button>
        <button class="secondary-button" type="button" data-action="cancel-finish">Продолжить выполнение</button>
      </div><p class="session-error" role="alert" hidden></p>`;
      controls.querySelector("h2").focus({ preventScroll: true });
    } else if (button.dataset.action === "cancel-finish") {
      controls.outerHTML = sessionControls();
      app.querySelector('[data-action="request-finish"]').focus({ preventScroll: true });
    } else if (button.dataset.action === "confirm-finish") {
      const completed = updateActiveSession(controls.dataset.sessionId, completeSession);
      window.location.hash = withTheme(`#/session/${encodeURIComponent(completed.id)}/summary`, theme);
    }
  } catch (error) {
    const notice = controls.querySelector(".session-error");
    notice.textContent = error.name === 'ActiveSessionConflictError' ? error.message : 'Действие не сохранено. Результаты не изменены — попробуйте ещё раз.';
    if (error.name === 'ActiveSessionConflictError') {
      let existing;
      try { existing = loadSessions().find(session => session.id === error.sessionId); } catch { /* The original conflict remains visible if a later read fails. */ }
      if (existing) { const link = document.createElement('a'); link.className = 'back-link'; link.href = withTheme(resumeSessionHref(existing), theme); link.textContent = 'Продолжить активное занятие'; notice.append(document.createElement('br'), link); }
    }
    notice.hidden = false;
    console.error("Ошибка изменения занятия:", error);
  }
}

function decorateLinks(root = document) {
  root.querySelectorAll('a[href^="#/"]').forEach(link => link.setAttribute("href", withTheme(link.getAttribute("href"), theme)));
}

function saveScroll(immediate = false) {
  if (renderedHash !== location.hash) return;
  historyState.saveScroll(location.hash, scrollArea.scrollTop, immediate);
}

function finishRender(moveFocus, restoreScroll) {
  decorateLinks();
  renderedHash = location.hash;
  if (moveFocus) {
    app.querySelector("h1")?.focus({ preventScroll: true });
    scrollArea.scrollTop = restoreScroll ?? 0;
  }
  saveScroll(true);
}

function renderRoute({ moveFocus = false, preserveForm = false } = {}) {
  let route = parseAppRoute(location.hash);
  if (historyReturnPending && route.name !== "history" && route.name !== "result") historyReturnPending = false;
  if (historyReturnPending && route.name === "result" && historyResultHash && location.hash !== historyResultHash) historyReturnPending = false;
  if (["dark", "light"].includes(route.theme)) theme = route.theme;
  const canonicalHash = withTheme(route.name === "progress"
    ? "#/history" + (route.params.size ? `?${route.params}` : "")
    : location.hash || "#/", theme);
  historyState.replaceUrl(canonicalHash);
  route = parseAppRoute(canonicalHash);
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]').content = getComputedStyle(document.documentElement).getPropertyValue("--color-background-canvas").trim();
  let restoreHistoryScroll;
  const restoreScroll = historyState.readScroll(location.hash);
  bottomNav.innerHTML = bottomNavigation(route.section, APP_NAVIGATION.map(item => ({ ...item, href: withTheme(item.href, theme) })));
  shell.dataset.builder = String(route.name === 'builder');
  bottomNav.hidden = false;
  shell.dataset.training = "false";
  if (route.name === "library") {
    document.title = "Библиотека упражнений — IRON";
    document.querySelector("#storage-error").hidden = true;
    if (library?.host.isConnected && library.path === route.path && (preserveForm || library.hash === location.hash)) {
      library.setTheme(theme);
      if (!preserveForm) library.refresh();
      finishRender(false);
      return;
    }
    library?.destroy();
    const mounted = mountExerciseLibrary(app, location.hash, { moveFocus, theme });
    library = { ...mounted, path: route.path, hash: location.hash };
    const currentHost = mounted.host;
    mounted.ready.then(() => {
      if (currentHost.isConnected) finishRender(moveFocus, restoreScroll);
    });
    return;
  }
  library?.destroy();
  library = null;
  if (route.name === 'builder') {
    bottomNav.hidden = true;
    shell.dataset.training = 'true';
    document.title = 'Конструктор тренировки — IRON';
    document.querySelector('#storage-error').hidden = true;
    if (preserveForm && app.querySelector('.builder')) return;
    try { mountBuilder(app); }
    catch (error) {
      app.innerHTML = `${backLink('#/workouts','Тренировки')}<h1 class="page-title">Редактор недоступен</h1><p class="notice danger">${escapeHtml(error.message)}</p>`;
    }
    finishRender(moveFocus,restoreScroll);
    return;
  }
  const sessions = readProgress(route);
  const block = route.name === "block" ? programBlocks().find(item => item.id === route.id) : route.name === "session-block" && activeSession ? programBlocks().find(item => item.id === route.blockId) : null;
  const result = route.name === "result" ? sessions?.find(session => session.status === "completed" && session.id === route.id) : null;
  if (route.name === "home") renderHome(sessions);
  else if (route.name === "workouts") renderWorkouts();
  else if ((route.name === "recovery" || route.name === "workout") && currentTemplate) renderRecovery(sessions);
  else if (route.name === 'workout' && (!builderData || !progressAvailable)) {
    app.innerHTML = `${backLink('#/workouts','Тренировки')}<h1 class="page-title">Тренировка недоступна</h1><p class="notice danger">Не удалось прочитать данные. Обновите страницу.</p>`;
  }
  else if (route.name === "history") {
    if (!historyReturnPending && !preserveForm && renderedHash !== location.hash) historyVisible = 20;
    renderHistory(sessions);
    if (historyReturnPending) { restoreHistoryScroll = historyReturnScroll; historyReturnPending = false; }
  }
  else if (route.name === "analytics") renderAnalytics(sessions, route.period);
  else if (route.name === "settings") renderSettings();
  else if (block) {
    renderBlock(block);
    bottomNav.hidden = Boolean(activeSession && block.exercises.length);
    shell.dataset.training = String(bottomNav.hidden);
  } else if (result) {
    const returnTo = route.params.get("from") === "analytics" ? { href: analyticsHref(route.period), label: "К аналитике" }
      : route.params.get("from") === "history" ? { href: "#/history", label: "В историю тренировок" }
      : result.programId === recoveryTemplate.id ? { href: "#/workouts/recovery", label: "К программе Recovery" } : undefined;
    renderResult(result, returnTo);
  } else {
    bottomNav.innerHTML = bottomNavigation(null, APP_NAVIGATION.map(item => ({ ...item, href: withTheme(item.href, theme) })));
    document.title = "Экран не найден — IRON";
    app.innerHTML = `${backLink()}<h1 class="page-title" tabindex="-1">Экран не найден</h1><p class="page-description">Проверьте ссылку или вернитесь на главный экран.</p>`;
  }
  finishRender(moveFocus, restoreHistoryScroll ?? restoreScroll);
}

function updateDate() {
  const now = new Date();
  const time = document.querySelector("#current-date");
  time.dateTime = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  time.textContent = `${new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long' }).format(now)} · ${new Intl.DateTimeFormat('ru-RU', { weekday: 'short' }).format(now)}`;
  time.setAttribute('aria-label', new Intl.DateTimeFormat('ru-RU', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(now));
  updateHomeElapsed(app, now);
}

function setOfflineMessage(message) {
  offlineMessage = message;
  offlineStatus.textContent = message;
  const settingsStatus = app.querySelector("#settings-offline");
  if (settingsStatus) settingsStatus.textContent = message;
}

async function prepareOfflineShell() {
  if (!("serviceWorker" in navigator)) {
    setOfflineMessage("Офлайн-режим недоступен. Откройте приложение через HTTPS или localhost.");
    return;
  }
  try {
    await navigator.serviceWorker.register("./service-worker.js");
    await navigator.serviceWorker.ready;
    setOfflineMessage("Доступно офлайн");
    offlineStatus.parentElement.dataset.ready = "true";
  } catch (error) {
    setOfflineMessage("Офлайн-режим не подготовлен. Проверьте соединение и перезагрузите страницу.");
    console.error("Ошибка регистрации Service Worker:", error);
  }
}

app.addEventListener("click", event => {
  const more = event.target.closest('[data-history-more]');
  if (more) {
    const list = app.querySelector('.history-list');
    const next = historyEntries.slice(historyVisible, historyVisible + 20);
    list.insertAdjacentHTML('beforeend', next.map(session => historyCardMarkup(session, {}, { compact: true })).join(''));
    historyVisible += next.length;
    app.querySelector("[data-history-status]").textContent = `Показано ${historyVisible} из ${historyEntries.length}`;
    decorateLinks(list);
    if (historyVisible >= historyEntries.length) {
      const firstAdded = list.children[historyVisible - next.length]?.querySelector("a");
      more.remove();
      firstAdded?.focus({ preventScroll: true });
    }
  }
  if (event.target.closest('.history-list a[data-history-id]')) {
    historyReturnScroll = scrollArea.scrollTop;
    historyReturnPending = true;
    historyResultHash = event.target.closest("a").href.split("#")[1];
    historyResultHash = "#" + historyResultHash;
  }
});
app.addEventListener("click", handleExerciseAction);
app.addEventListener("click", handleSessionAction);
window.addEventListener("hashchange", () => renderRoute({ moveFocus: true }));
window.addEventListener("storage", () => renderRoute({ preserveForm: true }));
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) {
    updateDate();
    renderRoute({ preserveForm: true });
  } else saveScroll(true);
});
scrollArea.addEventListener("scroll", () => saveScroll(), { passive: true });
document.addEventListener("click", event => {
  const button = event.target.closest("[data-shell-theme]");
  if (button) {
    theme = button.dataset.shellTheme;
    historyState.replaceUrl(withTheme(location.hash, theme));
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]').content = getComputedStyle(document.documentElement).getPropertyValue("--color-background-canvas").trim();
    app.querySelectorAll("[data-shell-theme]").forEach(item => item.setAttribute("aria-pressed", String(item.dataset.shellTheme === theme)));
    bottomNav.innerHTML = bottomNavigation("settings", APP_NAVIGATION.map(item => ({ ...item, href: withTheme(item.href, theme) })));
    decorateLinks();
    renderedHash = location.hash;
    saveScroll(true);
  }
  const link = event.composedPath().find(node => node instanceof HTMLAnchorElement);
  const href = link?.getAttribute("href");
  if (href && (href === location.hash || href.replace(/^#\/progress(?=\?|$)/, "#/history") === location.hash)) event.preventDefault();
  saveScroll(true);
});
mountViewport(shell);
mountShellGeometry(shell);
window.setInterval(updateDate, 60_000);
updateDate();
renderRoute();
prepareOfflineShell();


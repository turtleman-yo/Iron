import { exercises } from "./data/exercises.js";
import { recoveryProgram } from "./data/recovery-program.js";
import { getBlockProgress, getSessionSummary } from "./domain/progress.js";
import { findActiveSession, completeSession, toggleSetCompletion, togglePainSkip } from "./domain/session.js";
import { loadSessions, startOrResumeSession, updateActiveSession } from "./storage/session-store.js";
import { getCompletedSessions } from "./domain/history.js";
import { historyCardMarkup } from "./ui/history.js";
import { escapeHtml, formatSessionDate, formatDuration } from "./ui/format.js";
import { getAnalytics } from "./domain/analytics.js";
import { analyticsMarkup } from "./ui/analytics.js";
import { analyticsHref, normalizePeriod } from "./ui/routes.js";
import { mountExerciseLibrary } from "./ui/exercise-library.js";

const app = document.querySelector("#app");
const offlineStatus = document.querySelector("#offline-status");
const exercisesById = new Map(exercises.map((exercise) => [exercise.id, exercise]));
let activeSession = null;
let progressAvailable = true;
let library = null;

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
  return activeSession ? activeSession.blocks.map((block) => ({
    id: block.id,
    name: block.name,
    exercises: block.exercises.map((exercise) => ({
      exerciseId: exercise.exerciseId,
      sets: exercise.sets.length,
      reps: exercise.sets[0]?.plannedReps ?? null,
      durationSeconds: exercise.sets[0]?.plannedDurationSeconds ?? null,
      perSide: exercise.perSide ?? false,
    })),
  })) : recoveryProgram.blocks;
}

function readProgress() {
  try {
    const sessions = loadSessions();
    activeSession = findActiveSession(sessions, recoveryProgram.id);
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
    <p class="progress-note">${note}</p>`;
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

function renderHome(sessions) {
  document.title = "IRON — восстановление";
  const blocks = programBlocks();
  const count = blocks.reduce((total, block) => total + block.exercises.length, 0);
  const nextBlock = blocks.find((block) => {
    const progress = getBlockProgress(block, activeSession);
    return progress.total > progress.completed + progress.skipped;
  }) ?? blocks.find((block) => block.exercises.length > 0);
  app.innerHTML = `<p class="eyebrow">Мобильность и восстановление</p>
    <h1 class="page-title" tabindex="-1">Recovery</h1>
    <p class="page-description">Восстановление в твоём темпе.</p>
    <section class="session-panel" aria-label="Текущее занятие">
      ${activeSession ? `<p class="session-heading">Занятие продолжается</p>
        <p class="session-description">Начато ${escapeHtml(formatSessionDate(activeSession.startedAt))}</p>
        <a class="primary-link" href="${nextBlock ? `#/recovery/${encodeURIComponent(nextBlock.id)}` : "#/"}">Продолжить занятие</a>
        ${sessionControls()}` : `<p class="session-heading">${progressAvailable ? "Готовы к восстановлению?" : "Занятие недоступно"}</p>
        ${startControls(sessions?.some((session) => session.programId === recoveryProgram.id && session.status === "completed"))}`}
    </section>
    <a class="secondary-button history-link" href="#/history">История тренировок</a>
    <a class="secondary-button history-link" href="#/analytics">Аналитика</a>
    <a class="secondary-button history-link" href="#/exercises">Библиотека упражнений</a>
    <div class="section-summary"><span>Блоки восстановления</span><span>${exerciseCount(count)}</span></div>
    <ul class="block-list">${blocks.map((block, index) => `<li>
      <a class="block-card" href="#/recovery/${encodeURIComponent(block.id)}" aria-labelledby="title-${escapeHtml(block.id)}">
        <div class="card-top"><span class="block-number" aria-hidden="true">${String(index + 1).padStart(2, "0")}</span>${arrow}</div>
        <h2 class="block-name" id="title-${escapeHtml(block.id)}">${escapeHtml(block.name)}</h2>
        <p class="block-meta">${exerciseCount(block.exercises.length)} · ${setCount(totalSets(block))}</p>
        ${progressMarkup(block)}
      </a>
    </li>`).join("")}</ul>`;
}

function prescriptionMarkup(prescription) {
  const metrics = [];
  if (prescription.reps !== null) metrics.push(plural(prescription.reps, ["повторение", "повторения", "повторений"]));
  if (prescription.durationSeconds !== null) metrics.push(`${prescription.durationSeconds} сек`);
  return `<p class="prescription">${setCount(prescription.sets)}${metrics.length ? ` × ${escapeHtml(metrics.join(" · "))}` : ""}${prescription.perSide ? " на каждую сторону" : ""}</p>
    ${metrics.length === 0 ? '<p class="prescription-note">Повторы и длительность: <span>Не задано</span></p>' : ""}`;
}

function techniqueMarkup(technique) {
  const sections = [
    ["start", "Исходное положение"], ["movement", "Движение"],
    ["mistakes", "Основные ошибки"], ["precautions", "Меры предосторожности"],
  ];
  return `<details class="technique">
    <summary>Техника выполнения</summary>
    ${technique ? `<dl>${sections.map(([key, title]) => `<div><dt>${title}</dt><dd>${escapeHtml(technique[key])}</dd></div>`).join("")}</dl>`
      : '<p class="technique-unavailable">В этом занятии техника не задана.</p>'}
  </details>`;
}

function exerciseMarkup(block, prescription, index) {
  const saved = activeSession?.blocks.find((item) => item.id === block.id)
    ?.exercises.find((item) => item.exerciseId === prescription.exerciseId);
  const definition = exercisesById.get(prescription.exerciseId);
  const name = saved?.name ?? definition.name;
  const technique = saved ? saved.technique : definition.technique;
  // Предупреждение — общая мера безопасности, в том числе для старого занятия.
  const warning = saved?.warning ?? definition?.warning;
  const status = saved?.status ?? "pending";
  const skipped = status === "skipped_pain";
  const disabled = !progressAvailable || !activeSession;
  const count = saved?.sets.length ?? prescription.sets;
  const assignment = saved ? {
    sets: count,
    reps: saved.sets[0]?.plannedReps ?? null,
    durationSeconds: saved.sets[0]?.plannedDurationSeconds ?? null,
    perSide: saved.perSide ?? false,
  } : prescription;

  return `<li class="exercise" data-exercise-id="${escapeHtml(prescription.exerciseId)}" data-status="${escapeHtml(status)}">
    <div class="exercise-header">
      <span class="exercise-number" aria-hidden="true">${String(index + 1).padStart(2, "0")}</span>
      <div class="exercise-content">
        <h3 class="exercise-name">${escapeHtml(name)}</h3>
        ${prescriptionMarkup(assignment)}
      </div>
    </div>
    ${assignment.perSide ? '<p class="side-note">Один подход — обе стороны. Отмечайте после выполнения обеих сторон.</p>' : ""}
    ${warning ? `<p class="exercise-warning">${escapeHtml(warning)}</p>` : ""}
    ${status === "completed" ? '<p class="exercise-state">✓ Упражнение выполнено</p>' : skipped ? '<p class="exercise-state is-skipped">Пропущено из-за боли</p>' : ""}
    <div class="set-list" role="group" aria-label="${escapeHtml(name)} — подходы">
      ${Array.from({ length: count }, (_, setIndex) => {
        const set = saved?.sets[setIndex];
        const completed = set?.status === "completed";
        const number = escapeHtml(set?.number ?? setIndex + 1);
        return `<button type="button" class="set-button" data-action="toggle-set" data-set-number="${number}"
          aria-label="${escapeHtml(name)}: подход ${number}${assignment.perSide ? ", обе стороны" : ""}" aria-pressed="${completed}" ${disabled || skipped ? "disabled" : ""}>
          <span class="set-button-title"><span>Подход ${number}</span><span aria-hidden="true">${completed ? "✓" : skipped ? "−" : "○"}</span></span>
          <span class="set-button-status">${completed ? "Выполнен" : skipped ? "Пропущен" : assignment.perSide ? "Обе стороны" : "Отметить"}</span>
        </button>`;
      }).join("")}
    </div>
    ${status !== "completed" ? `<button type="button" class="skip-button" data-action="toggle-pain" ${disabled ? "disabled" : ""}>
      ${skipped ? "Отменить пропуск" : "Пропустить из-за боли"}
    </button>` : ""}
    <p class="exercise-error" role="alert" hidden></p>
    ${techniqueMarkup(technique)}
  </li>`;
}

function backLink() {
  return `<a class="back-link" href="#/">${arrow}<span>На главный экран</span></a>`;
}

function renderBlock(block) {
  document.title = `${block.name} — IRON`;
  app.innerHTML = `${backLink()}
    <p class="eyebrow">Recovery</p>
    <h1 class="page-title" tabindex="-1">${escapeHtml(block.name)}</h1>
    <p class="page-description">${exerciseCount(block.exercises.length)} · ${setCount(totalSets(block))}</p>
    <p class="recovery-safety">Не медицинское назначение. При боли прекратите упражнение и используйте пропуск.</p>
    ${block.exercises.length === 0 ? `<section class="empty-state" aria-labelledby="empty-title">
      <span class="empty-symbol" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="12" cy="12" r="8"/><path d="M8 12h8"/></svg></span>
      <h2 id="empty-title">Здесь пока нет упражнений</h2>
      <p>Этот блок ещё не заполнен.</p>
      <a class="primary-link" href="#/">К блокам Recovery</a>
    </section>` : `${activeSession ? `<p class="session-description">Начато ${escapeHtml(formatSessionDate(activeSession.startedAt))}</p>`
      : `<p class="session-description">Начните занятие, чтобы отмечать подходы.</p>${startControls()}`}
      <div class="block-summary" role="status" aria-live="polite" aria-atomic="true">${progressMarkup(block)}</div>
      <h2 class="list-heading">Упражнения</h2>
      <ol class="exercise-list">${block.exercises.map((prescription, index) => exerciseMarkup(block, prescription, index)).join("")}</ol>
      ${activeSession ? sessionControls() : ""}`}`;
}

function renderHistory(sessions) {
  document.title = "История тренировок — IRON";
  const completed = sessions === null ? null : getCompletedSessions(sessions);
  app.innerHTML = `${backLink()}
    <p class="eyebrow">Твои занятия</p>
    <h1 class="page-title" tabindex="-1">История тренировок</h1>
    ${completed === null ? `<section class="empty-state"><h2>История недоступна</h2>
      <p>Не удалось прочитать сохранённые занятия. Попробуйте открыть историю позже. Данные не изменены.</p>
      <a class="primary-link" href="#/">На главный экран</a></section>`
      : completed.length === 0 ? `<section class="empty-state"><h2>Пока нет завершённых тренировок</h2>
        <p>После завершения занятия здесь появятся его результаты. Текущее занятие можно продолжить на главном экране.</p>
        <a class="primary-link" href="#/">К тренировкам</a></section>`
        : `<p class="page-description">Завершённые занятия — от новых к старым.</p>
          <ol class="block-list history-list">${completed.map((session) => historyCardMarkup(session)).join("")}</ol>`}`;
}

function renderAnalytics(sessions, period) {
  document.title = "Аналитика — IRON";
  let stats = null;
  if (sessions !== null) {
    try { stats = getAnalytics(sessions, period, new Date()); }
    catch (error) { console.error("Ошибка расчёта аналитики:", error); }
  }
  app.innerHTML = `${backLink()}${analyticsMarkup(stats, period)}`;
}

function renderResult(session, returnTo = { href: "#/", label: "На главный экран" }) {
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
      <div><dt>Выполнено подходов</dt><dd data-result="completed">${summary.completed}</dd></div>
      <div><dt>Пропущено при боли</dt><dd data-result="skipped">${summary.skipped}</dd></div>
      <div><dt>Не выполнено</dt><dd data-result="pending">${summary.pending}</dd></div>
    </dl>
    <a class="primary-link" href="${escapeHtml(returnTo.href)}">${escapeHtml(returnTo.label)}</a>`;
}

function handleExerciseAction(event) {
  const button = event.target.closest("button[data-action]");
  if (!button || button.disabled) return;
  const card = button.closest(".exercise");
  if (!card || !activeSession) return;
  const block = programBlocks().find((item) => window.location.hash === `#/recovery/${encodeURIComponent(item.id)}`);
  const index = block?.exercises.findIndex((item) => item.exerciseId === card.dataset.exerciseId);
  if (!block || index === -1) return;

  try {
    activeSession = updateActiveSession(activeSession.id, (candidate) => {
      if (button.dataset.action === "toggle-set") {
        toggleSetCompletion(candidate, block.id, card.dataset.exerciseId, Number(button.dataset.setNumber));
      } else if (button.dataset.action === "toggle-pain") {
        togglePainSkip(candidate, block.id, card.dataset.exerciseId);
      } else {
        throw new Error("Неизвестное действие.");
      }
    });
    progressAvailable = true;
    document.querySelector("#storage-error").hidden = true;
    const focusSelector = button.dataset.action === "toggle-set"
      ? `[data-action="toggle-set"][data-set-number="${button.dataset.setNumber}"]`
      : '[data-action="toggle-pain"]';
    const techniqueOpen = card.querySelector("details").open;
    card.outerHTML = exerciseMarkup(block, block.exercises[index], index);
    app.querySelector(".block-summary").innerHTML = progressMarkup(block);
    const updatedCard = app.querySelectorAll(".exercise")[index];
    updatedCard.querySelector("details").open = techniqueOpen;
    updatedCard.querySelector(focusSelector)?.focus({ preventScroll: true });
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
      startOrResumeSession(recoveryProgram, exercises);
      renderRoute({ moveFocus: true });
    } else if (button.dataset.action === "request-finish") {
      const session = loadSessions().find((item) => item.id === controls.dataset.sessionId && item.status === "in_progress");
      if (!session) throw new Error("Занятие уже завершено или недоступно.");
      const summary = getSessionSummary(session);
      controls.innerHTML = `<div class="finish-confirmation">
        <h2 class="session-heading" tabindex="-1">Завершить занятие?</h2>
        <p class="session-description">Выполнено: ${summary.completed}. Пропущено: ${summary.skipped}. Не выполнено: ${summary.pending}. Все результаты будут сохранены.</p>
        <button class="primary-link" type="button" data-action="confirm-finish">Сохранить и завершить</button>
        <button class="secondary-button" type="button" data-action="cancel-finish">Продолжить выполнение</button>
      </div><p class="session-error" role="alert" hidden></p>`;
      controls.querySelector("h2").focus({ preventScroll: true });
    } else if (button.dataset.action === "cancel-finish") {
      controls.outerHTML = sessionControls();
      app.querySelector('[data-action="request-finish"]').focus({ preventScroll: true });
    } else if (button.dataset.action === "confirm-finish") {
      const completed = updateActiveSession(controls.dataset.sessionId, completeSession);
      window.location.hash = `#/session/${encodeURIComponent(completed.id)}/summary`;
    }
  } catch (error) {
    const notice = controls.querySelector(".session-error");
    notice.textContent = "Действие не сохранено. Результаты не изменены — попробуйте ещё раз.";
    notice.hidden = false;
    console.error("Ошибка изменения занятия:", error);
  }
}

function renderRoute({ moveFocus = false } = {}) {
  const libraryPath = window.location.hash.split("?")[0];
  if (libraryPath === "#/exercises" || /^#\/exercises\/(new|[^/]+(?:\/edit)?)$/.test(libraryPath)) {
    if (library?.host.isConnected && library.path === libraryPath) {
      library.refresh();
      return;
    }
    library?.destroy();
    document.title = "Библиотека упражнений — IRON";
    document.querySelector("#storage-error").hidden = true;
    library = { ...mountExerciseLibrary(app, window.location.hash, { moveFocus }), path: libraryPath };
    return;
  }
  library?.destroy();
  library = null;
  const sessions = readProgress();
  const route = window.location.hash;
  const [path, search = ""] = route.split("?");
  const params = new URLSearchParams(search);
  const period = normalizePeriod(params.get("period"));
  const block = programBlocks().find((item) => route === `#/recovery/${encodeURIComponent(item.id)}`);
  const result = sessions?.find((session) => session.status === "completed" &&
    path === `#/session/${encodeURIComponent(session.id)}/summary`);
  if (route === "" || route === "#/") {
    renderHome(sessions);
  } else if (route === "#/history") {
    renderHistory(sessions);
  } else if (path === "#/analytics") {
    renderAnalytics(sessions, period);
  } else if (block) {
    renderBlock(block);
  } else if (result) {
    const returnTo = params.get("from") === "analytics" ? { href: analyticsHref(period), label: "К аналитике" }
      : params.get("from") === "history" ? { href: "#/history", label: "В историю тренировок" } : undefined;
    renderResult(result, returnTo);
  } else {
    document.title = "Экран не найден — IRON";
    app.innerHTML = `${backLink()}<h1 class="page-title" tabindex="-1">Экран не найден</h1><p class="page-description">Вернитесь к блокам восстановления.</p>`;
  }
  if (moveFocus) {
    app.querySelector("h1").focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }
}

function updateDate() {
  const now = new Date();
  const time = document.querySelector("#current-date");
  time.dateTime = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  time.textContent = new Intl.DateTimeFormat("ru-RU", { weekday: "long", day: "numeric", month: "long" }).format(now);
}

async function prepareOfflineShell() {
  if (!("serviceWorker" in navigator)) {
    offlineStatus.textContent = "Офлайн-режим недоступен. Откройте приложение через HTTPS или localhost.";
    return;
  }
  try {
    await navigator.serviceWorker.register("./service-worker.js");
    await navigator.serviceWorker.ready;
    offlineStatus.textContent = "Доступно офлайн";
    offlineStatus.parentElement.dataset.ready = "true";
  } catch (error) {
    offlineStatus.textContent = "Офлайн-режим не подготовлен. Проверьте соединение и перезагрузите страницу.";
    console.error("Ошибка регистрации Service Worker:", error);
  }
}

app.addEventListener("click", handleExerciseAction);
app.addEventListener("click", handleSessionAction);
window.addEventListener("hashchange", () => renderRoute({ moveFocus: true }));
window.addEventListener("storage", () => renderRoute());
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) {
    updateDate();
    renderRoute();
  }
});
window.setInterval(updateDate, 60_000);
updateDate();
renderRoute();
prepareOfflineShell();


import { exercises } from "./data/exercises.js";
import { recoveryProgram } from "./data/recovery-program.js";
import { getBlockProgress } from "./domain/progress.js";
import { createSession, toggleSetCompletion, togglePainSkip } from "./domain/session.js";
import { loadSessions, saveSessions } from "./storage/session-store.js";

const app = document.querySelector("#app");
const offlineStatus = document.querySelector("#offline-status");
const exercisesById = new Map(exercises.map((exercise) => [exercise.id, exercise]));
let activeSession = null;
let progressAvailable = true;

const arrow = '<svg class="arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]);
}

function plural(count, forms) {
  const lastTwo = count % 100;
  const last = count % 10;
  return `${count} ${forms[lastTwo >= 11 && lastTwo <= 14 ? 2 : last === 1 ? 0 : last >= 2 && last <= 4 ? 1 : 2]}`;
}

const exerciseCount = (count) => plural(count, ["упражнение", "упражнения", "упражнений"]);
const setCount = (count) => plural(count, ["подход", "подхода", "подходов"]);
const totalSets = (block) => block.exercises.reduce((total, exercise) => total + exercise.sets, 0);

function findActiveSession(sessions) {
  return sessions
    .filter((session) => session.programId === recoveryProgram.id &&
      session.programVersion === recoveryProgram.version && session.status === "in_progress")
    .sort((a, b) => String(b.startedAt).localeCompare(String(a.startedAt)))[0] ?? null;
}

function readProgress() {
  try {
    activeSession = findActiveSession(loadSessions());
    // Проверяем читаемость прогресса до отрисовки, не скрывая повреждение истории.
    recoveryProgram.blocks.forEach((block) => getBlockProgress(block, activeSession));
    progressAvailable = true;
    document.querySelector("#storage-error").hidden = true;
  } catch (error) {
    activeSession = null;
    progressAvailable = false;
    const notice = document.querySelector("#storage-error");
    notice.textContent = "Не удалось прочитать сохранённый прогресс. Блоки доступны для просмотра, данные не изменены.";
    notice.hidden = false;
    console.error("Ошибка чтения прогресса:", error);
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

function renderHome() {
  document.title = "IRON — восстановление";
  const count = recoveryProgram.blocks.reduce((total, block) => total + block.exercises.length, 0);
  app.innerHTML = `<p class="eyebrow">Мобильность и восстановление</p>
    <h1 class="page-title" tabindex="-1">Recovery</h1>
    <p class="page-description">Восстановление в твоём темпе.</p>
    <div class="section-summary"><span>Блоки восстановления</span><span>${exerciseCount(count)}</span></div>
    <ul class="block-list">${recoveryProgram.blocks.map((block, index) => `<li>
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
  const missing = prescription.reps === null && prescription.durationSeconds === null
    ? "Повторы и длительность"
    : prescription.reps === null ? "Повторы" : prescription.durationSeconds === null ? "Длительность" : null;
  return `<p class="prescription">${setCount(prescription.sets)}${metrics.length ? ` × ${escapeHtml(metrics.join(" · "))}` : ""}</p>
    ${missing ? `<p class="prescription-note">${missing}: <span>Не задано</span></p>` : ""}`;
}

function exerciseMarkup(block, prescription, index) {
  const saved = activeSession?.blocks.find((item) => item.id === block.id)
    ?.exercises.find((item) => item.exerciseId === prescription.exerciseId);
  const name = saved?.name ?? exercisesById.get(prescription.exerciseId).name;
  const status = saved?.status ?? "pending";
  const skipped = status === "skipped_pain";
  const disabled = !progressAvailable;
  const count = saved?.sets.length ?? prescription.sets;
  const assignment = saved ? {
    sets: count,
    reps: saved.sets[0]?.plannedReps ?? null,
    durationSeconds: saved.sets[0]?.plannedDurationSeconds ?? null,
  } : prescription;

  return `<li class="exercise" data-exercise-id="${escapeHtml(prescription.exerciseId)}" data-status="${escapeHtml(status)}">
    <div class="exercise-header">
      <span class="exercise-number" aria-hidden="true">${String(index + 1).padStart(2, "0")}</span>
      <div class="exercise-content">
        <h3 class="exercise-name">${escapeHtml(name)}</h3>
        ${prescriptionMarkup(assignment)}
      </div>
    </div>
    ${status === "completed" ? '<p class="exercise-state">✓ Упражнение выполнено</p>' : skipped ? '<p class="exercise-state is-skipped">Пропущено из-за боли</p>' : ""}
    <div class="set-list" role="group" aria-label="${escapeHtml(name)} — подходы">
      ${Array.from({ length: count }, (_, setIndex) => {
        const set = saved?.sets[setIndex];
        const completed = set?.status === "completed";
        const number = escapeHtml(set?.number ?? setIndex + 1);
        return `<button type="button" class="set-button" data-action="toggle-set" data-set-number="${number}"
          aria-label="${escapeHtml(name)}: подход ${number}" aria-pressed="${completed}" ${disabled || skipped ? "disabled" : ""}>
          <span class="set-button-title"><span>Подход ${number}</span><span aria-hidden="true">${completed ? "✓" : skipped ? "−" : "○"}</span></span>
          <span class="set-button-status">${completed ? "Выполнен" : skipped ? "Пропущен" : "Отметить"}</span>
        </button>`;
      }).join("")}
    </div>
    ${status !== "completed" ? `<button type="button" class="skip-button" data-action="toggle-pain" ${disabled ? "disabled" : ""}>
      ${skipped ? "Отменить пропуск" : "Пропустить из-за боли"}
    </button>` : ""}
    <p class="exercise-error" role="alert" hidden></p>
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
    ${block.exercises.length === 0 ? `<section class="empty-state" aria-labelledby="empty-title">
      <span class="empty-symbol" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="12" cy="12" r="8"/><path d="M8 12h8"/></svg></span>
      <h2 id="empty-title">Здесь пока нет упражнений</h2>
      <p>Этот блок ещё не заполнен.</p>
      <a class="primary-link" href="#/">К блокам Recovery</a>
    </section>` : `<div class="block-summary" role="status" aria-live="polite" aria-atomic="true">${progressMarkup(block)}</div>
      <h2 class="list-heading">Упражнения</h2>
      <ol class="exercise-list">${block.exercises.map((prescription, index) => exerciseMarkup(block, prescription, index)).join("")}</ol>
      <p class="block-footnote">Назначения предварительные.</p>`}`;
}

function handleExerciseAction(event) {
  const button = event.target.closest("button[data-action]");
  if (!button || button.disabled) return;
  const card = button.closest(".exercise");
  const block = recoveryProgram.blocks.find((item) => window.location.hash === `#/recovery/${encodeURIComponent(item.id)}`);
  const index = block?.exercises.findIndex((item) => item.exerciseId === card.dataset.exerciseId);
  if (!block || index === -1) return;

  try {
    const sessions = loadSessions();
    const existing = findActiveSession(sessions);
    // Записываем изменённую копию; ошибка сохранения не меняет текущий экран и сессию.
    const candidate = existing ? structuredClone(existing) : createSession(recoveryProgram, exercises);
    if (button.dataset.action === "toggle-set") {
      toggleSetCompletion(candidate, block.id, card.dataset.exerciseId, Number(button.dataset.setNumber));
    } else if (button.dataset.action === "toggle-pain") {
      togglePainSkip(candidate, block.id, card.dataset.exerciseId);
    } else {
      return;
    }
    saveSessions(existing
      ? sessions.map((session) => session.id === candidate.id ? candidate : session)
      : [...sessions, candidate]);
    activeSession = candidate;
    progressAvailable = true;
    document.querySelector("#storage-error").hidden = true;
    const focusSelector = button.dataset.action === "toggle-set"
      ? `[data-action="toggle-set"][data-set-number="${button.dataset.setNumber}"]`
      : '[data-action="toggle-pain"]';
    card.outerHTML = exerciseMarkup(block, block.exercises[index], index);
    app.querySelector(".block-summary").innerHTML = progressMarkup(block);
    app.querySelectorAll(".exercise")[index].querySelector(focusSelector)?.focus({ preventScroll: true });
  } catch (error) {
    const notice = card.querySelector(".exercise-error");
    notice.textContent = "Изменение не сохранено. Отметка не применена — попробуйте ещё раз.";
    notice.hidden = false;
    console.error("Ошибка сохранения подхода:", error);
  }
}

function renderRoute({ moveFocus = false } = {}) {
  readProgress();
  const route = window.location.hash;
  const block = recoveryProgram.blocks.find((item) => route === `#/recovery/${encodeURIComponent(item.id)}`);
  if (route === "" || route === "#/") {
    renderHome();
  } else if (block) {
    renderBlock(block);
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


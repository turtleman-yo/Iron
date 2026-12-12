import { exercises } from "./data/exercises.js";
import { recoveryProgram } from "./data/recovery-program.js";
import { getBlockProgress } from "./domain/progress.js";
import { loadSessions } from "./storage/session-store.js";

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

function readProgress() {
  try {
    const sessions = loadSessions();
    activeSession = sessions
      .filter((session) => session.programId === recoveryProgram.id &&
        session.programVersion === recoveryProgram.version && session.status === "in_progress")
      .sort((a, b) => String(b.startedAt).localeCompare(String(a.startedAt)))[0] ?? null;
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
  return `<p class="prescription">${setCount(prescription.sets)}${metrics.length ? ` × ${metrics.join(" · ")}` : ""}</p>
    ${metrics.length === 0 ? '<p class="prescription-note">Повторы и длительность: уточнить</p>' : ""}`;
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
    </section>` : `<div class="block-summary">${progressMarkup(block)}</div>
      <h2 class="list-heading">Упражнения</h2>
      <ol class="exercise-list">${block.exercises.map((prescription, index) => `<li class="exercise">
        <span class="exercise-number" aria-hidden="true">${String(index + 1).padStart(2, "0")}</span>
        <div class="exercise-content">
          <h3 class="exercise-name">${escapeHtml(exercisesById.get(prescription.exerciseId).name)}</h3>
          ${prescriptionMarkup(prescription)}
        </div>
      </li>`).join("")}</ol>
      <p class="block-footnote">Назначения предварительные.</p>`}`;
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


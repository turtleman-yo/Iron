import { exercises as builtins } from "../data/exercises.js";
import { CATEGORIES, MODES, MODE_UNITS, UNIT_LABELS, catalogEntries, filterExercises, CatalogError } from "../domain/exercise-catalog.js";
import { loadCustomExercises, addCustomExercise, editCustomExercise, setExerciseArchived } from "../storage/exercise-catalog-store.js";
import { escapeHtml as esc } from "./format.js";

const asset = (path) => new URL(`../../${path}`, import.meta.url).href;
let theme = "dark";
let styleRequest;
const label = (map, key) => map[key] ?? "Не указано";
const options = (map, value, empty = "Выберите") => `<option value="">${empty}</option>` + Object.entries(map).map(([v, name]) => `<option value="${esc(v)}" ${v === value ? "selected" : ""}>${esc(name)}</option>`).join("");
const unitsLabel = (units) => units ? Object.values(units).map((u) => UNIT_LABELS[u]).join(" · ") : "Не указано";
const textTags = (tags) => tags?.join(", ") || "Не указано";
const message = (error) => error instanceof CatalogError ? error.message : "Не удалось сохранить каталог. Проверьте доступность хранилища. Введённые данные оставлены в форме.";
function routeState(hash) {
  const [path, query] = hash.split("?");
  const params = new URLSearchParams(query);
  return { path, params, query: params.get("q") ?? "", category: ["all", "unknown", ...Object.keys(CATEGORIES)].includes(params.get("category")) ? params.get("category") : "all", view: ["all", "custom", "archive"].includes(params.get("view")) ? params.get("view") : "all" };
}
function collectionStyles() {
  // Adapt only the token selectors to the shadow host, leaving every value canonical.
  styleRequest ??= fetch(asset("design-system/tokens/tokens.css")).then((r) => {
    if (!r.ok) throw new Error("Styles unavailable");
    return r.text();
  }).then((s) => s.replaceAll(":root", ":host").replaceAll('[data-theme="light"]', ':host([data-theme="light"])').replaceAll('[data-text-size="16"]', ':host([data-text-size="16"])')).catch((e) => { styleRequest = null; throw e; });
  return styleRequest;
}
export function mountExerciseLibrary(container, hash, { moveFocus = false } = {}) {
  const host = document.createElement("section");
  host.setAttribute("aria-label", "Библиотека упражнений");
  host.dataset.theme = theme;
  host.dataset.textSize = "16";
  container.replaceChildren(host);
  const root = host.attachShadow({ mode: "open" });
  const area = document.createElement("div");
  area.className = "library stack";
  area.innerHTML = '<p role="status">Загрузка библиотеки…</p>';
  root.append(area);
  let alive = true;
  let entries = [];
  let readError = false;
  let state = routeState(hash);
  if (["dark", "light"].includes(state.params.get("theme"))) theme = state.params.get("theme");
  host.dataset.theme = theme;
  const $ = (s) => root.querySelector(s);
  const focusHeading = () => { if (moveFocus) { $("h1")?.focus({ preventScroll: true }); window.scrollTo(0, 0); } };
  const header = (title) => `<a class="back" href="#/">← На главный экран</a><div class="library-top"><div class="title-row"><img src="${asset("design-system/assets/brand/icon.svg")}" alt=""><span class="eyebrow">Библиотека IRON</span></div><div class="segments theme-switch theme-control" role="group" aria-label="Оформление библиотеки"><button class="segment" data-theme="dark" aria-pressed="${theme === "dark"}">Тёмная</button><button class="segment" data-theme="light" aria-pressed="${theme === "light"}">Светлая</button></div></div><h1 tabindex="-1">${title}</h1>`;
  function read() {
    readError = false;
    try { entries = catalogEntries(builtins, loadCustomExercises()); }
    catch { entries = catalogEntries(builtins, []); readError = true; }
  }
  function alert(text, success = false) {
    const notice = $("#catalog-message");
    notice.className = `notice ${success ? "success" : "danger"}`;
    notice.textContent = text; notice.hidden = false;
  }
  function drawList() {
    const result = filterExercises(entries, state);
    $("#result-count").innerHTML = `${readError ? "Пользовательские данные недоступны · встроенных найдено" : "Найдено"}: <span class="numeric">${result.length}</span>`;
    if (readError && state.view !== "all") { $("#exercise-results").innerHTML = '<section class="card stack"><h2 class="workout-title">Пользовательские упражнения недоступны</h2><p>Попробуйте повторить чтение. Исходные данные сохранены.</p></section>'; return; }
    $("#exercise-results").innerHTML = result.length ? `<ul class="card-list">${result.map((e) => `<li class="card stack"><div class="spread"><span class="badge">${e.origin === "builtin" ? "Встроенное" : "Пользовательское"}</span>${e.archived ? '<span class="badge warning">В архиве</span>' : ""}</div><h2 class="workout-title">${esc(e.name)}</h2><div class="metas">${e.category === null && e.measurementMode === null ? "<p>Категория и режим не указаны</p>" : `<p>${label(CATEGORIES, e.category)} · ${label(MODES, e.measurementMode)}</p>`}</div><a class="button secondary compact" href="#/exercises/${encodeURIComponent(e.id)}">Подробнее<span class="sr-only"> — ${esc(e.name)}</span></a></li>`).join("")}</ul>` : `<section class="card stack"><h2 class="workout-title">${state.view === "archive" ? "В архиве нет подходящих упражнений" : state.query || state.category !== "all" ? "Упражнения не найдены" : "Пока нет своих упражнений"}</h2><p class="muted">${state.view === "archive" ? "Архивированные упражнения появятся здесь. Их можно будет восстановить." : state.query || state.category !== "all" ? "Измените запрос или категорию." : "Создайте первое упражнение — оно сохранится на этом устройстве."}</p></section>`;
  }
  function saveFilters() {
    const p = new URLSearchParams();
    if (theme === "light") p.set("theme", theme);
    if (state.query) p.set("q", state.query);
    if (state.category !== "all") p.set("category", state.category);
    if (state.view !== "all") p.set("view", state.view);
    history.replaceState(null, "", "#/exercises" + (p.size ? "?" + p : ""));
    for (const b of root.querySelectorAll("[data-view]")) b.setAttribute("aria-pressed", String(b.dataset.view === state.view));
    drawList();
  }
  function list() {
    area.innerHTML = `${header("Упражнения")}<p class="muted">Встроенные и ваши упражнения. Создание тренировок появится в Builder.</p><a class="button" href="#/exercises/new" ${readError ? 'aria-disabled="true" tabindex="-1"' : ""}>Создать упражнение</a><p id="catalog-message" class="notice danger" role="status" hidden></p>${readError ? '<div class="notice danger" role="alert"><strong>Пользовательский каталог недоступен</strong><p>Данные не изменены. Встроенные упражнения доступны для просмотра.</p><button class="button secondary compact" data-retry>Повторить чтение</button></div>' : ""}<div class="filters"><label class="field">Поиск по названию<input class="input" id="exercise-search" type="search" value="${esc(state.query)}" maxlength="160" placeholder="Найти упражнение"></label><label class="field">Категория<select class="select" id="category-filter"><option value="all">Все категории</option>${Object.entries(CATEGORIES).map(([v,n])=>`<option value="${v}" ${v === state.category ? "selected" : ""}>${n}</option>`).join("")}<option value="unknown" ${state.category === "unknown" ? "selected" : ""}>Не указана</option></select></label></div><div class="segments" role="group" aria-label="Состав библиотеки">${[["all","Все"],["custom","Мои"],["archive","Архив"]].map(([v,n])=>`<button class="segment" data-view="${v}" aria-pressed="${state.view === v}">${n}</button>`).join("")}</div><p id="result-count" class="caption" role="status" aria-live="polite"></p><div id="exercise-results"></div>`;
    $("#exercise-search").addEventListener("input", (e) => { state.query = e.target.value; saveFilters(); });
    $("#category-filter").addEventListener("change", (e) => { state.category = e.target.value; saveFilters(); });
    drawList();
  }
  function field(name, title, value = "", kind = "text") {
    const id = `exercise-${name}`;
    return `<label class="field" for="${id}">${title}${kind === "textarea" ? `<textarea class="input" id="${id}" name="${name}" maxlength="5000" rows="4">${esc(value ?? "")}</textarea>` : `<input class="input" id="${id}" name="${name}" type="text" maxlength="${name === "name" ? 160 : 3000}" value="${esc(value ?? "")}" ${name === "name" ? "required" : ""}>`}</label>`;
  }
  function form(entry = null) {
    if (readError) return unavailable();
    if (entry?.origin === "builtin") return detail(entry);
    area.innerHTML = `${header(entry ? "Редактировать упражнение" : "Новое упражнение")}<p class="muted">Обязательны только название, категория и режим измерения.</p><form id="exercise-form" class="stack"><p id="catalog-message" class="notice danger" role="alert" tabindex="-1" hidden></p>${field("name","Название",entry?.name)}<div class="form-columns stack"><label class="field" for="exercise-category">Категория<select class="select" id="exercise-category" name="category" required>${options(CATEGORIES,entry?.category)}</select></label><label class="field" for="exercise-measurementMode">Режим измерения<select class="select" id="exercise-measurementMode" name="measurementMode" required>${options(MODES,entry?.measurementMode)}</select></label></div><p class="field-hint">Категория не ограничивает режим измерения.</p><p class="caption" id="mode-units" aria-live="polite"></p><details class="optional" ${entry ? "open" : ""}><summary>Дополнительные параметры</summary><div class="stack">${field("primaryMuscles","Основные группы мышц",entry?.primaryMuscles?.join(", "))}${field("secondaryMuscles","Дополнительные группы мышц",entry?.secondaryMuscles?.join(", "))}${field("equipment","Оборудование",entry?.equipment?.join(", "))}<p class="field-hint">Перечислите через запятую. Неизвестные значения можно оставить пустыми.</p><label class="field" for="exercise-unilateral">Одностороннее выполнение<select class="select" name="unilateral" id="exercise-unilateral"><option value="">Не указано</option><option value="true" ${entry?.unilateral === true ? "selected" : ""}>Да, на каждую сторону</option><option value="false" ${entry?.unilateral === false ? "selected" : ""}>Нет</option></select></label>${field("technique","Описание техники",entry?.technique,"textarea")}${field("notes","Персональные заметки",entry?.notes,"textarea")}<p class="field-hint">Заметки хранятся только в локальном каталоге этого браузера.</p></div></details><div class="form-actions"><button class="button" type="submit">Сохранить</button><a class="button secondary" href="${entry ? `#/exercises/${encodeURIComponent(entry.id)}` : "#/exercises?view=custom"}">Отмена</a></div></form>`;
    const units = () => { $("#mode-units").textContent = `Единицы: ${unitsLabel(MODE_UNITS[$("#exercise-measurementMode").value])}`; };
    units(); $("#exercise-measurementMode").addEventListener("change",units);
    $("#exercise-form").addEventListener("submit",(event)=>{
      event.preventDefault();
      const data=Object.fromEntries(new FormData(event.currentTarget));
      for(const key of ["primaryMuscles","secondaryMuscles","equipment"]) data[key]=data[key].split(",").map(s=>s.trim()).filter(Boolean);
      data.unilateral=data.unilateral === "" ? null : data.unilateral === "true";
      try {
        const saved=entry ? editCustomExercise(entry.id,entry.version,data) : addCustomExercise(data);
        location.hash=`#/exercises/${encodeURIComponent(saved.id)}${theme === "light" ? "?theme=light" : ""}`;
      } catch(error) { alert(message(error)); $("#catalog-message").focus(); }
    });
  }
  function detail(entry) {
    const row=(name,value)=>`<div><dt>${name}</dt><dd>${esc(value)}</dd></div>`;
    const technique=typeof entry.technique === "string" ? `<p class="technique-text">${esc(entry.technique)}</p>` : entry.technique ? Object.entries({start:"Исходное положение",movement:"Движение",mistakes:"Основные ошибки",precautions:"Меры предосторожности"}).map(([key,title])=>`<h3>${title}</h3><p>${esc(entry.technique[key])}</p>`).join("") : "Не указано";
    area.innerHTML=`${header(esc(entry.name))}<a class="back" href="#/exercises${entry.archived ? '?view=archive' : ''}">← К библиотеке</a><div class="spread"><span class="badge">${entry.origin === "builtin" ? "Встроенное · только просмотр" : "Пользовательское"}</span>${entry.archived?'<span class="badge warning">В архиве</span>':""}</div><p id="catalog-message" class="notice danger" role="alert" hidden></p>${readError?'<p class="notice warning">Пользовательский каталог недоступен. Данные не изменены.</p>':""}<section class="card"><dl class="detail-fields">${row("Категория",label(CATEGORIES,entry.category))}${row("Режим измерения",label(MODES,entry.measurementMode))}${row("Единицы",unitsLabel(entry.units))}${row("Основные группы мышц",textTags(entry.primaryMuscles))}${row("Дополнительные группы мышц",textTags(entry.secondaryMuscles))}${row("Оборудование",textTags(entry.equipment))}${row("Одностороннее выполнение",entry.unilateral === null ? "Не указано" : entry.unilateral ? "Да, на каждую сторону" : "Нет")}</dl></section><details class="card optional"><summary>Техника выполнения</summary><div class="stack">${technique}</div></details>${entry.warning ? `<p class="notice warning">${esc(entry.warning)}</p>` : ""}${entry.origin === "custom" ? `<section class="card stack"><h2 class="workout-title">Персональные заметки</h2><p style="white-space:pre-wrap">${esc(entry.notes ?? "Не указано")}</p></section><div class="form-actions"><a class="button" href="#/exercises/${encodeURIComponent(entry.id)}/edit">Редактировать</a><button type="button" class="button secondary" data-archive="${entry.id}">${entry.archived ? "Восстановить" : "В архив"}</button></div><p class="caption">Версия <span class="numeric">${entry.version}</span> · UUID ${esc(entry.id)}</p>` : ""}`;
  }
  function unavailable() {
    area.innerHTML=`${header("Упражнение недоступно")}<div class="notice danger" role="alert">Не удалось прочитать упражнение. Исходные данные не изменены.</div><a class="button secondary" href="#/exercises">К библиотеке</a>`;
  }
  function render() {
    read();
    if(state.path==="#/exercises") list();
    else if(state.path==="#/exercises/new") form();
    else {
      let id;try{id=decodeURIComponent(state.path.split("/")[2])}catch{return unavailable()}
      const entry=entries.find(e=>e.id===id);
      if(!entry)unavailable();else if(state.path.endsWith("/edit"))form(entry);else detail(entry);
    }
    syncThemeLinks();
    focusHeading();
  }
  function syncThemeLinks() {
    for (const a of root.querySelectorAll('a[href^="#/exercises"]')) {
      const [path, query] = a.getAttribute("href").split("?");
      const p = new URLSearchParams(query);
      if (theme === "light") p.set("theme", "light"); else p.delete("theme");
      a.setAttribute("href", path + (p.size ? "?" + p : ""));
    }
  }
  root.addEventListener("click",event=>{
    const button=event.target.closest("button,a");if(!button)return;
    if(button.getAttribute("aria-disabled")==="true"){event.preventDefault();return;}
    if(button.dataset.theme){theme=button.dataset.theme;host.dataset.theme=theme;root.querySelectorAll("[data-theme]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.theme===theme)));const params=new URLSearchParams(location.hash.split("?")[1]);if(theme==="light")params.set("theme",theme);else params.delete("theme");history.replaceState(null,"",location.hash.split("?")[0]+(params.size?"?"+params:""));syncThemeLinks();return;}
    if(button.hasAttribute("data-view")){state.view=button.dataset.view;saveFilters();return;}
    if(button.hasAttribute("data-retry")){render();return;}
    if(button.dataset.archive){
      const entry=entries.find(e=>e.id===button.dataset.archive);
      if(!entry||entry.origin!=="custom")return;
      if(!entry.archived&&!window.confirm("Переместить упражнение в архив? Существующие связи и результаты сохранятся."))return;
      try{setExerciseArchived(entry.id,entry.version,!entry.archived);render();alert(entry.archived?"Упражнение восстановлено.":"Упражнение перемещено в архив.",true);}catch(e){alert(message(e));}
    }
  });
  const ready=collectionStyles().then(async tokens=>{
    if(!alive||!host.isConnected)return;
    const style=document.createElement("style");style.textContent=tokens;
    root.prepend(style);
    const sheets=["design-system/components/index.css","src/ui/exercise-library.css"].map(path=>new Promise((resolve,reject)=>{
      const link=document.createElement("link");link.rel="stylesheet";link.href=asset(path);link.onload=resolve;link.onerror=reject;root.prepend(link);
    }));
    await Promise.all(sheets);if(!alive||!host.isConnected)return;
    render();host.dataset.ready="true";
  }).catch(()=>{if(alive&&host.isConnected)area.innerHTML='<a href="#/">На главный экран</a><h1>Библиотека недоступна</h1><p role="alert">Не удалось открыть интерфейс. Попробуйте перезагрузить страницу.</p>';});
  return {ready,host,destroy(){alive=false;},refresh(){if(host.dataset.ready&&state.path==="#/exercises"){state=routeState(location.hash);read();render();}}};
}

import { navigate } from './history-state.js';
import { exercises } from '../data/exercises.js';
import { newDraft, duplicate, newItem, configure, loads, isBand, isTimed, planSet, integer } from '../domain/builder.js';
import { catalogEntries, filterExercises, MODES, CATEGORIES } from '../domain/exercise-catalog.js';
import { addCustomExercise, loadCustomExercises } from '../storage/exercise-catalog-store.js';
import { loadBuilder, writeBuilder, saveTemplate } from '../storage/builder-store.js';
import { escapeHtml as esc } from './format.js';
import { prescriptionMetrics } from './prescription.js';
import { workoutHref, withTheme } from './routes.js';

const catalog = () => catalogEntries(exercises, loadCustomExercises());
const href = path => withTheme(path, document.documentElement.dataset.theme);
const button = (action, text, style = 'secondary full', disabled = false) =>
  `<button type="button" class="button ${style}" data-build="${esc(action)}" ${disabled ? 'disabled' : ''}>${text}</button>`;
const link = (action, text) => button(action, text, 'ghost compact');
const hint = value => `<p class="caption">${esc(value)}</p>`;
const card = body => `<div class="card builder-list">${body}</div>`;
const row = (action, name, note, number = '', tail = '→', state = '') =>
  `<button class="builder-row" data-build="${esc(action)}" ${state}>
    ${number ? `<span class="badge numeric">${number}</span>` : ''}
    <span><strong class="sample-title">${esc(name)}</strong><small class="caption">${esc(note)}</small></span>
    <span class="accent" aria-hidden="true">${tail}</span></button>`;
const field = (key, title, value, mode = 'text', placeholder = '') =>
  `<label class="field">${title}<input class="${mode === 'text' ? 'select' : 'input'}" data-field="${key}"
    maxlength="${mode === 'text' ? 160 : 15}" inputmode="${mode}" value="${esc(value ?? '')}" placeholder="${placeholder}"></label>`;
const select = (key, label, options, value) =>
  `<label class="field">${label}<select class="select" data-field="${key}">${Object.entries(options).map(([id, title]) =>
    `<option value="${id}" ${id === value ? 'selected' : ''}>${esc(title)}</option>`).join('')}</select></label>`;
const segments = (key, choices, value) => `<div class="segments">${Object.entries(choices).map(([id, title]) =>
  `<button class="segment" data-build="${key}:${id}" aria-pressed="${id === value}">${title}</button>`).join('')}</div>`;
const count = n => n + (n % 100 >= 11 && n % 100 <= 14 ? ' подходов' :
  n % 10 === 1 ? ' подход' : [2,3,4].includes(n % 10) ? ' подхода' : ' подходов');

export function builderCards(data) {
  const cards = archived => data.templates.filter(t => t.archived === archived).map(t =>
    `<article class="card stack"><a href="${workoutHref(t.id)}" class="builder-row">
      <span><strong class="sample-title">${esc(t.name)}</strong><small class="caption">Упражнений · ${t.blocks[0].items.length} · ${count(t.blocks[0].items.flatMap(e => e.sets).length)}</small></span>→</a>
      <details><summary>Действия с тренировкой</summary><div class="cluster">${archived ? link('restore:'+t.id,'Восстановить') :
        link('edit:'+t.id,'Изменить') + link('duplicate:'+t.id,'Дублировать') + link('archive:'+t.id,'В архив')}</div></details></article>`).join('');
  const archived = cards(true);
  return `<div class="stack" id="builder-list">${data.draft ? button('continue','Продолжить черновик','full') : ''}
    ${button('create','+ Создать тренировку',data.draft ? 'secondary full' : 'full')}
    <div role="alert" class="notice danger" hidden></div>${cards(false)}
    ${archived ? '<details><summary>Архив тренировок</summary><div class="stack">'+archived+'</div></details>' : ''}</div>`;
}

export function bindCards(root, data, refresh) {
  root.onclick = event => {
    const command = event.target.closest('[data-build]')?.dataset.build;
    if (!command) return;
    const [action,id] = command.split(':');
    const template = data.templates.find(t => t.id === id);
    try {
      if (action === 'archive' || action === 'restore') {
        if (action === 'archive' && !confirm('Убрать тренировку в архив? Занятия и история сохранятся.')) return;
        writeBuilder(data, { templates: data.templates.map(t => t.id === id ? { ...t, archived: action === 'archive' } : t) });
        refresh();
        return;
      }
      if (action !== 'continue') {
        if (data.draft && !confirm('Заменить текущий черновик? Несохранённые изменения будут потеряны.')) return;
        const draft = action === 'edit' ? structuredClone(template) : action === 'duplicate' ? duplicate(template) : newDraft();
        writeBuilder(data, { draft });
      }
      navigate(href('#/builder'));
    } catch (error) {
      const alert = root.querySelector('[role=alert]');
      alert.hidden = false;
      alert.textContent = error.message;
    }
  };
}

export function mountBuilder(app) {
  let data = loadBuilder();
  if (!data.draft) {
    app.innerHTML = '<h1 class="page-title">Нет открытого черновика</h1><a class="button full" href="#/workouts">К тренировкам</a>';
    return;
  }
  let draft = structuredClone(data.draft);
  let entries = catalog();
  let screen = 'edit', ordering = false, item, form, position, custom;
  let query = '', view = 'all', category = 'all', chosen = [];
  const find = id => entries.find(e => e.id === id);
  const items = () => draft.blocks[0].items;
  const list = () => screen === 'edit' ? items() : item.sets;
  app.innerHTML = '<div class="builder stack"></div>';
  const host = app.firstElementChild;
  const scroll = document.querySelector('#shell-content');
  const alert = text => {
    const box = host.querySelector('[role=alert]');
    box.hidden = false;
    box.textContent = text;
    box.scrollIntoView({block:'nearest'});
  };
  function persist() { data = writeBuilder(data, { draft: structuredClone(draft) }); }
  function change(operation) {
    const before = structuredClone(draft);
    const index = items().indexOf(item);
    try { operation(); persist(); }
    catch (error) {
      draft = before;
      item = items()[index];
      throw error;
    }
  }
  function frame(title, body, action, label, disabled = false) {
    host.innerHTML = `<div><button class="builder-back" data-build="back">← Назад</button></div>
      <h1 class="page-title" tabindex="-1">${esc(title)}</h1>${body}
      <div class="builder-foot stack glass-panel"><div class="notice danger" role="alert" hidden></div>
      ${button(action,label,'full',disabled)}</div>`;
  }
  function go(next) {
    screen = next;
    ordering = false;
    render();
    host.querySelector('h1').focus({preventScroll:true});
    scroll.scrollTop = 0;
  }
  function rows(label, display) {
    const elements = list();
    return `<div class="spread"><h2 class="sample-title">${label}</h2>
      ${elements.length ? link('order',ordering ? 'Готово' : 'Порядок и удаление') : ''}</div>` +
      (elements.length ? card(elements.map((v,k) => {
        const [title,note] = display(v);
        if (!ordering) return row('open:'+v.id,title,note,k+1);
        return `<div class="builder-sort"><strong>${k+1}. ${esc(title)}</strong>${hint(note)}
          <div class="cluster">${button('up:'+v.id,'Выше','compact ghost',!k)}
          ${button('down:'+v.id,'Ниже','compact ghost',k===elements.length-1)}
          ${button('remove:'+v.id,'Убрать','compact danger')}</div></div>`;
      }).join('')) : '');
  }
  function edit() {
    const all = items().flatMap(e => e.sets);
    const warm = all.filter(v => v.type === 'warmup').length;
    const next = items().find(e => !e.sets.length || !e.measurementMode || !e.load);
    const empty = !items().length;
    frame(draft.version ? 'Редактор тренировки' : 'Новая тренировка',
      field('name','Название тренировки',draft.name,'text','Например, Силовая А') +
      rows('Упражнения', e => [find(e.exerciseId)?.name ?? 'Недоступное упражнение',
        [e.sets.length ? count(e.sets.length) : 'Настроить подходы', loads[e.load], e.perSide && 'На каждую сторону'].filter(Boolean).join(' · ')]) +
      (empty ? '<div class="card empty stack"><h2 class="workout-title">Добавьте упражнения</h2><p class="muted">Выберите одно или несколько из библиотеки.</p></div>' : button('library','+ Добавить упражнения')) +
      (all.length ? `<div class="card"><strong>${count(all.length)}</strong>${hint('Разминка · '+warm+' / Рабочие · '+(all.length-warm))}</div>` : '') +
      hint('Черновик сохраняется на этом устройстве. Для запуска сохраните тренировку.') + link('discard','Удалить черновик'),
      empty ? 'library' : next ? 'open:'+next.id : 'save',
      empty ? '+ Добавить упражнения' : next ? 'Настроить · '+esc(find(next.exerciseId)?.name ?? 'Упражнение') : 'Сохранить тренировку');
  }
  function results() {
    const matches = filterExercises(entries,{query,view,category});
    return matches.length ? card(matches.map(e => {
      const selected = chosen.includes(e.id);
      return row('choose:'+e.id,e.name,(e.origin === 'custom' ? 'Мои · ' : '') + (MODES[e.measurementMode] ?? 'Выберите режим после добавления'),
        '',selected ? '✓' : '+','aria-pressed="'+selected+'"');
    }).join('')) : hint('Совпадений нет. Измените поиск или создайте упражнение.');
  }
  function render() {
    if (screen === 'edit') return edit();
    if (screen === 'library') return frame('Выбор упражнений',
      field('query','Поиск',query,'text','Найти упражнение') +
      segments('view',{all:'Все',custom:'Мои'},view) +
      select('category','Категория',{all:'Все категории',...CATEGORIES,unknown:'Не указана'},category) +
      link('custom','+ Создать упражнение') + '<div id="builder-results">'+results()+'</div>',
      'add','Добавить · '+chosen.length,!chosen.length);
    if (screen === 'custom') return frame('Своё упражнение',
      field('name','Название',custom.name) + select('category','Категория',CATEGORIES,custom.category) +
      select('measurementMode','Режим измерения',MODES,custom.measurementMode) +
      segments('side',{both:'Обычно',each:'На сторону'},custom.unilateral ? 'each' : 'both') +
      hint('Упражнение сохранится в общей библиотеке.'),'create','Создать и выбрать');
    if (screen === 'exercise') {
      const mode = item.measurementMode;
      const ready = Boolean(mode && item.load);
      const hasSets = item.sets.length > 0;
      const equipment = mode === 'weight_reps' ? {bar:loads.bar,dumbbell:loads.dumbbell,machine:loads.machine,assistance:loads.assistance} :
        {none:loads.none,resistance:loads.resistance,support:loads.support};
      return frame(find(item.exerciseId)?.name ?? 'Упражнение',
        select('measurementMode','Режим измерения',{'':'Выберите режим',...MODES},mode ?? '') +
        (mode && !isTimed(mode) ? select('load','Учёт нагрузки',{'':'Выберите оборудование',...equipment},item.load ?? '') : '') +
        (item.load === 'dumbbell' ? field('dumbbells','Количество гантелей',item.dumbbells,'numeric','Не задано') : '') +
        (item.perSide ? hint('Один подход учитывает обе стороны.') : '') +
        rows('Подходы',set=>[set.type === 'warmup' ? 'Разминка' : 'Рабочий',
          prescriptionMetrics({...set,measurementMode:mode,load:item.load,dumbbells:item.dumbbells,type:null})]) +
        (hasSets ? button('newset','+ Добавить подход','secondary full',!ready) : hint('Создайте первый подход. Затем его можно скопировать.')),
        hasSets ? 'done' : 'newset',hasSets ? 'Готово' : '+ Добавить подход',!ready);
    }
    const weight = {bar:'Вес с грифом, кг',dumbbell:'Кг на гантель',machine:'Вес, кг',assistance:'Помощь, кг'}[item.load];
    const timed = isTimed(item.measurementMode);
    frame('Подход '+(position+1),hint(find(item.exerciseId)?.name ?? '') +
      segments('type',{warmup:'Разминочный',work:'Рабочий'},form.type) +
      '<div class="card stack"><div class="field-grid">' +
      (weight ? field('weight',weight,form.weight,'decimal','Не задано') : '') +
      (isBand(item.load) ? field('band','Резинка',form.band) : '') +
      field('rest','Отдых, с',form.rest,'numeric','Не задано') + '</div><strong>' +
      (timed ? 'Длительность, с' : 'Повторения') + '</strong>' +
      segments('interval',{exact:'Точно',range:'Диапазон'},form.interval ? 'range' : 'exact') +
      (form.interval ? '<div class="field-grid">'+field('low','От',form.low,'numeric')+field('high','До',form.high,'numeric')+'</div>' :
        field('low',timed ? 'Секунды' : 'Количество',form.low,'numeric','Не задано')) +
      hint('Неизвестные значения можно оставить пустыми.')+'</div>' +
      button('copy','Копировать подход') + hint('Копирование применит текущие значения и откроет новую строку. Нажмите «Применить», чтобы оставить копию.') +
      (form.id ? link('remove:'+form.id,'Убрать подход') : ''),'apply','Применить');
  }
  function action(key, id) {
    const qty = host.querySelector('[data-field=dumbbells]');
    if (qty) integer(qty.value,'Количество гантелей');
    if (key === 'back') {
      if (screen === 'exercise') persist();
      if (screen === 'edit') { persist(); navigate(href('#/workouts')); return; }
      return go(({library:'edit',exercise:'edit',custom:'library',set:'exercise'})[screen]);
    }
    if (key === 'discard') {
      if (confirm('Удалить черновик? Сохранённые тренировки останутся.')) {
        writeBuilder(data,{draft:null});
        navigate(href('#/workouts'));
      }
      return;
    }
    if (key === 'save') {
      entries = catalog();
      if (!draft.name.trim()) throw new Error('Введите название тренировки.');
      if (items().some(e => !find(e.exerciseId))) throw new Error('Упражнение недоступно. Уберите его или восстановите каталог.');
      saveTemplate(data,draft);
      navigate(href(workoutHref(draft.id)));
      return;
    }
    if (key === 'library') {
      entries = catalog();
      chosen = []; query = ''; view = category = 'all';
      return go('library');
    }
    if (key === 'custom') {
      custom = {name:'',measurementMode:'reps',category:'strength',unilateral:false};
      return go('custom');
    }
    if (key === 'side') custom.unilateral = id === 'each';
    if (key === 'create') {
      const exercise = addCustomExercise(custom);
      entries.push(exercise);
      chosen.push(exercise.id);
      query = ''; view = category = 'all';
      return go('library');
    }
    if (key === 'choose') chosen = chosen.includes(id) ? chosen.filter(v => v !== id) : [...chosen,id];
    if (key === 'view') view = id;
    if (key === 'add') {
      entries = catalog();
      if (chosen.some(v => !find(v) || find(v).archived)) throw new Error('Состав библиотеки изменился. Выберите упражнения заново.');
      change(() => items().push(...chosen.map(v => newItem(find(v)))));
      return go('edit');
    }
    if (key === 'order') ordering = !ordering;
    if (['remove','up','down'].includes(key)) {
      if (key === 'remove' && !confirm('Убрать из плана?')) return;
      change(() => {
        const values = list();
        const from = values.findIndex(v => v.id === id);
        if (from < 0) throw new Error('Элемент недоступен.');
        if (key === 'remove') values.splice(from,1);
        else {
          const to = from + (key === 'up' ? -1 : 1);
          [values[from],values[to]] = [values[to],values[from]];
        }
      });
      if (screen === 'set') return go('exercise');
    }
    if (key === 'open' && screen === 'edit') {
      item = items().find(v => v.id === id);
      return go('exercise');
    }
    if (key === 'done') { persist(); return go('edit'); }
    if (key === 'open' || key === 'newset') {
      if (!item.load || !item.measurementMode) throw new Error('Сначала выберите режим и оборудование.');
      position = key === 'open' ? item.sets.findIndex(v => v.id === id) : item.sets.length;
      const v = item.sets[position];
      form = v ? { id:v.id, type:v.type, weight:v.weightKg, band:v.band, rest:v.restSeconds,
        interval:!!v.range, low:v.range?.[0] ?? v.reps ?? v.durationSeconds, high:v.range?.[1] } : {type:'work'};
      return go('set');
    }
    if (key === 'interval') form.interval = id === 'range';
    if (key === 'type') form.type = id;
    if (key === 'apply' || key === 'copy') {
      const set = planSet(item,form);
      change(() => item.sets.splice(position,form.id ? 1 : 0,set));
      if (key === 'apply') return go('exercise');
      position++;
      form = {...form,id:undefined};
      return go('set');
    }
    const offset = scroll.scrollTop;
    render();
    scroll.scrollTop = offset;
    [...host.querySelectorAll('[data-build]')].find(el => el.dataset.build === (id ? key+':'+id : key))?.focus({preventScroll:true});
  }
  host.onclick = event => {
    const command = event.target.closest('[data-build]')?.dataset.build;
    if (!command) return;
    try { action(...command.split(':')); }
    catch (error) { alert(error.message); }
  };
  host.oninput = ({target}) => {
    if (target.tagName !== 'INPUT') return;
    const key = target.dataset.field;
    const value = target.value;
    try {
      if (screen === 'library') {
        query = value;
        host.querySelector('#builder-results').innerHTML = results();
      } else if (screen === 'custom') custom[key] = value;
      else if (screen === 'set') form[key] = value;
      else {
        if (screen === 'exercise') item.dumbbells = integer(value,'Количество гантелей');
        else draft.name = value;
        persist();
      }
      host.querySelector('[role=alert]').hidden = true;
    } catch (error) { alert(error.message); }
  };
  host.onchange = ({target}) => {
    if (target.tagName !== 'SELECT') return;
    const key = target.dataset.field;
    const value = target.value;
    if (screen === 'library') category = value;
    else if (screen === 'custom') custom[key] = value;
    else {
      const mode = key === 'measurementMode' ? value : item.measurementMode;
      const load = key === 'load' ? value : mode === 'weight_reps' ? null : 'none';
      if (!value || (item.sets.length && !confirm('Сменить режим или оборудование? Несовместимые назначения будут очищены.'))) return render();
      try { change(() => configure(item,mode,load)); }
      catch (error) { render(); alert(error.message); return; }
    }
    render();
  };
  render();
}

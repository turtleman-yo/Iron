import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { createHistoryState, navigate, internalClick } from '../src/ui/history-state.js';
import { parseAppRoute, withTheme } from '../src/ui/routes.js';

function browser() {
  let time = 0, id = 0;
  let url = new URL('https://example.invalid/iron/#/history?theme=dark');
  const timers = new Map(), calls = [], errors = [];
  const location = { get href() { return url.href; }, get hash() { return url.hash; } };
  const history = { state: { unrelated: { keep: true } }, fail: false,
    replaceState(state, unused, href) {
      calls.push({ time, href, state: structuredClone(state) });
      if (this.fail) throw new DOMException('Synthetic Safari API refusal', 'SecurityError');
      assert.ok(calls.filter(call => time - call.time < 10_000).length <= 100, 'Simulated Safari quota exceeded');
      this.state = structuredClone(state); url = new URL(href, url);
    } };
  const controller = createHistoryState({ history, location, now: () => time,
    schedule(callback, delay) { const key = ++id; timers.set(key, { callback, at: time + delay }); return key; },
    cancel: key => timers.delete(key), report: error => errors.push(error) });
  function advance(ms) {
    const target = time + ms;
    for (;;) {
      const next = [...timers].filter(([, value]) => value.at <= target).sort((a, b) => a[1].at - b[1].at)[0];
      if (!next) break;
      timers.delete(next[0]); time = next[1].at; next[1].callback();
    }
    time = target;
  }
  return { controller, history, location, calls, errors, timers, advance,
    navigate(hash, state = null) { url = new URL(hash, url); history.state = structuredClone(state); } };
}

test('120 scroll-событий в секунду не достигают квоты Safari; последняя позиция сохраняется', () => {
  const b = browser();
  for (let top = 1; top <= 1440; top++) {
    b.controller.saveScroll(b.location.hash, top);
    b.advance(1000 / 120);
  }
  b.advance(500);
  assert.ok(b.calls.length <= 27, `Too many writes: ${b.calls.length}`);
  assert.equal(b.history.state.ironScroll, 1440);
  assert.deepEqual(b.history.state.unrelated, { keep: true });
  assert.equal(b.errors.length, 0);
});

test('повтор одинаковой позиции и канонического URL не расходует History API', () => {
  const b = browser(); b.controller.saveScroll(b.location.hash, 120, true);
  for (let i = 0; i < 1000; i++) {
    b.controller.saveScroll(b.location.hash, 120);
    assert.equal(b.controller.replaceUrl(b.location.hash), true);
  }
  b.advance(5000);
  assert.equal(b.calls.length, 1);
  assert.equal(b.timers.size, 0);
});

test('перед переходом сохраняется последняя позиция, отложенный scroll не меняет новый маршрут', () => {
  const b = browser(); const oldHash = b.location.hash;
  b.controller.saveScroll(oldHash, 10, true);
  b.controller.saveScroll(oldHash, 250);
  assert.equal(b.controller.readScroll(oldHash), 250);
  b.controller.saveScroll(oldHash, 270, true);
  const previous = structuredClone(b.history.state);
  b.navigate('#/settings?theme=dark');
  b.advance(1000);
  assert.equal(b.location.hash, '#/settings?theme=dark');
  assert.equal(b.history.state, null);
  b.navigate(oldHash, previous);
  assert.equal(b.controller.readScroll(oldHash), 270);
});

test('неотправленная позиция старой страницы отбрасывается при смене URL', () => {
  const b = browser();
  b.controller.saveScroll(b.location.hash, 0, true);
  b.controller.saveScroll(b.location.hash, 200);
  b.navigate('#/workouts?theme=light'); b.advance(1000);
  assert.equal(b.history.state, null);
  assert.equal(b.controller.readScroll(b.location.hash), undefined);
  assert.equal(b.calls.length, 1);
});

test('отказ Safari не выбрасывается в UI, включает backoff и сохраняет текущую позицию в памяти', () => {
  const b = browser(); b.history.fail = true;
  assert.equal(b.controller.saveScroll(b.location.hash, 170, true), false);
  assert.equal(b.controller.readScroll(b.location.hash), 170);
  for (let i = 0; i < 200; i++) b.controller.saveScroll(b.location.hash, 171 + i, true);
  assert.equal(b.calls.length, 1);
  assert.equal(b.errors.length, 1);
  b.history.fail = false; b.advance(10_001);
  assert.equal(b.controller.saveScroll(b.location.hash, 400, true), true);
  assert.equal(b.history.state.ironScroll, 400);
});

test('scroll, темы и фильтры имеют общий бюджет; отложенный URL не перезаписывает новый экран', () => {
  const b = browser();
  for (let i = 0; i < 1500; i++) {
    b.controller.replaceUrl(`#/exercises?q=${i}&theme=${i % 2 ? 'dark' : 'light'}`);
    b.controller.saveScroll(b.location.hash, i, true);
    b.advance(10);
  }
  for (const call of b.calls) assert.ok(b.calls.filter(other => other.time <= call.time && call.time - other.time < 10_000).length <= 40);
  const href = b.location.href;
  b.advance(20_000);
  assert.equal(b.location.href, href, 'No delayed URL normalization');
  assert.equal(b.controller.replaceUrl('#/history?theme=dark'), true);
  assert.deepEqual(b.history.state.unrelated, { keep: true });
});

test('невалидная позиция или чужой origin не записываются', () => {
  const b = browser();
  assert.equal(b.controller.saveScroll('#/another', 10, true), false);
  assert.equal(b.controller.saveScroll(b.location.hash, Infinity, true), false);
  assert.equal(b.controller.replaceUrl('https://elsewhere.invalid/'), false);
  assert.equal(b.calls.length, 0);
  b.controller.saveScroll(b.location.hash, -20, true);
  assert.equal(b.history.state.ironScroll, 0);
});

test('настоящий renderRoute показывает History по alias даже при отказе History API', async () => {
  const source = await readFile(new URL('../src/app.js', import.meta.url), 'utf8');
  const render = source.slice(source.indexOf('function renderRoute('), source.indexOf('\nfunction updateDate()'));
  const b = browser(); b.navigate('#/progress?theme=light'); b.history.fail = true;
  const views = [];
  const context = { parseAppRoute, withTheme, historyState: b.controller, location: b.location, history: b.history,
    theme: 'dark', document: { documentElement: { dataset: {} }, querySelector: () => ({ setAttribute() {} }) },
    getComputedStyle: () => ({ getPropertyValue: () => '#fff' }),
    bottomNav: {}, shell: { dataset: {} }, bottomNavigation: () => '', APP_NAVIGATION: [],
    historyReturnPending: false, historyResultHash: null, historyVisible: 20, renderedHash: null, library: null, activeSession: null, readProgress: () => [], programBlocks: () => [],
    renderHistory: () => views.push('history'), finishRender: () => views.push('finished') };
  vm.runInNewContext(render + '\nrenderRoute();', context);
  assert.deepEqual(views, ['history', 'finished']);
  assert.equal(context.document.documentElement.dataset.theme, 'light');
  assert.equal(b.errors.length, 1);
});

test('повторный hashchange после быстрого возврата сохраняет раскрытую историю', async () => {
  const source = await readFile(new URL('../src/app.js', import.meta.url), 'utf8');
  const render = source.slice(source.indexOf('function renderRoute('), source.indexOf('\nfunction updateDate()'));
  const b = browser();
  const views = [];
  const context = { parseAppRoute, withTheme, historyState: b.controller, location: b.location, history: b.history,
    theme: 'dark', document: { documentElement: { dataset: {} }, querySelector: () => ({ setAttribute() {} }) },
    getComputedStyle: () => ({ getPropertyValue: () => '#fff' }), bottomNav: {}, shell: { dataset: {} },
    bottomNavigation: () => '', APP_NAVIGATION: [], library: null, activeSession: null,
    historyReturnPending: true, historyReturnScroll: 420, historyResultHash: '#/session/id/summary?from=history&theme=dark',
    historyVisible: 40, renderedHash: b.location.hash, readProgress: () => [], programBlocks: () => [],
    renderHistory: () => views.push(context.historyVisible), finishRender: (_, top) => { context.renderedHash = b.location.hash; views.push(top); } };
  vm.runInNewContext(render + '\nrenderRoute({moveFocus:true}); renderRoute({moveFocus:true});', context);
  assert.deepEqual(views.slice(0,3), [40,420,40]);
});

test('Прогресс не дублирует историю, переход из аналитики добавляет один адрес с темой', () => {
  const events = [], entries = [];
  const win = {
    location: new URL('https://example.invalid/Iron/#/history?theme=dark'),
    history: { pushState(state, _, url) { entries.push(state); win.location.href = url; } },
    HashChangeEvent: class { constructor(type, data) { Object.assign(this, data, { type }); } },
    dispatchEvent: event => events.push(event),
  };
  navigate('#/progress?theme=dark', win);
  navigate('#/history?theme=dark', win);
  assert.equal(entries.length, 0);
  win.location.hash = '#/analytics?period=all&theme=dark';
  const oldURL = win.location.href;
  navigate('#/progress?theme=light', win);
  assert.equal(win.location.hash, '#/history?theme=light');
  assert.deepEqual(entries, [{ ironRoute: win.location.hash, ironScroll: 0 }]);
  assert.equal(events.length, 1);
  assert.equal(events[0].oldURL, oldURL);
  assert.equal(events[0].newURL, win.location.href);
  assert.equal(events[0].type, 'hashchange');
});

test('при отказе pushState сохраняется переход по фрагменту', () => {
  const win = { location: new URL('https://example.invalid/Iron/#/'),
    history: { pushState() { throw new DOMException('Denied', 'SecurityError'); } } };
  navigate('#/settings?theme=dark', win);
  assert.equal(win.location.hash, '#/settings?theme=dark');
});

test('перехватываем только обычные внутренние переходы', () => {
  const link = { hasAttribute: () => false, getAttribute: () => '#/workouts' };
  assert.ok(internalClick({}, link));
  for (const key of ['button', 'metaKey', 'ctrlKey', 'shiftKey', 'altKey', 'defaultPrevented'])
    assert.ok(!internalClick({ [key]: 1 }, link));
  assert.ok(!internalClick({}, { ...link, target: '_blank' }));
  assert.ok(!internalClick({}, { ...link, hasAttribute: () => true }));
  assert.ok(!internalClick({}, { ...link, getAttribute: () => 'https://example.invalid' }));
});

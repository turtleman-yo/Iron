import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { formatSessionDate } from '../src/ui/format.js';

const source = await readFile(new URL('../src/app.js', import.meta.url), 'utf8');
const render = source.slice(source.indexOf('function renderHistory('), source.indexOf('\nfunction renderAnalytics('));
function markup(count, visible = 20) {
  const app = {};
  const context = { document: {}, app, historyVisible: visible, historyEntries: [], getCompletedSessions: x => x, progressNavigation: () => '', historyCardMarkup: item => `<li data-id="${item.id}"></li>` };
  vm.runInNewContext(render + `\nrenderHistory(${count === null ? 'null' : 'sessions'});`, { ...context, sessions: Array.from({length: count ?? 0}, (_, id) => ({ id })) });
  return app.innerHTML;
}
for (const n of [0,20,21,50,150,300]) test(`история из ${n} записей показывает первую порцию`, () => {
  const html = markup(n);
  assert.equal((html.match(/data-id=/g) ?? []).length, Math.min(n,20));
  assert.equal(html.includes('data-history-more'), n > 20);
  if(n>20) assert.match(html,/data-id="19"/);
});
test('повторно открытая история отображает запрошенные 40 записей', () => {
  const html = markup(50,40);
  assert.equal((html.match(/data-id=/g) ?? []).length,40);
  assert.match(html,/data-id="39"/);
});
test('ошибка чтения истории не показывается как пустая история', () => {
  assert.match(markup(null),/История недоступна/);
});
test('дата форматируется в текущем часовом поясе', () => {
  const old=process.env.TZ;
  try { process.env.TZ='UTC'; const utc=formatSessionDate('2026-01-01T01:00:00Z'); process.env.TZ='America/Los_Angeles'; const pacific=formatSessionDate('2026-01-01T01:00:00Z'); assert.notEqual(utc,pacific); assert.match(pacific,/31 декабря/); }
  finally { if(old===undefined)delete process.env.TZ;else process.env.TZ=old; }
});

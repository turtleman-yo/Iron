import test from 'node:test';
import assert from 'node:assert/strict';
import { parseAppRoute, withTheme, analyticsHref, resultHref } from '../src/ui/routes.js';
import { APP_NAVIGATION, bottomNavigation } from '../design-system/components/bottom-navigation.js';

test('новые входы и прежние прямые ссылки принадлежат четырём разделам', () => {
  for (const [hash,name,section] of [
    ['', 'home','home'], ['#/','home','home'], ['#/workouts','workouts','workouts'],
    ['#/workouts/recovery','recovery','workouts'], ['#/progress','progress','progress'],
    ['#/history','history','progress'], ['#/analytics?period=week','analytics','progress'],
    ['#/settings','settings','settings'], ['#/recovery/lower-back-pelvis?theme=light','block','workouts'],
    ['#/exercises?q=тест&category=strength&view=archive','library','workouts'],
    ['#/exercises/new','library','workouts'], ['#/exercises/test/edit','library','workouts'],
    ['#/session/id/summary?from=history','result','progress'],
  ]) {
    const route = parseAppRoute(hash);
    assert.equal(route.name,name,hash); assert.equal(route.section,section,hash);
  }
});

test('ошибочные URL не становятся рабочими экранами и не имеют активного пункта', () => {
  for (const hash of ['#/missing','#/recovery/','#/recovery/%E0%A4%A','#/session/%ZZ/summary','#/exercises/a/b','#/exercises/%2F','#/session/%00/summary']) {
    assert.equal(parseAppRoute(hash).name,'not-found',hash);
    assert.equal(parseAppRoute(hash).section,null,hash);
  }
});

test('ID декодируется независимо от темы и контекста возврата', () => {
  const hash=withTheme(resultHref('id с пробелами',{from:'analytics',period:'all'}),'light');
  const route=parseAppRoute(hash);
  assert.equal(route.id,'id с пробелами'); assert.equal(route.period,'all');
  assert.equal(route.params.get('from'),'analytics'); assert.equal(route.theme,'light');
  assert.equal(parseAppRoute('#/analytics?period=invalid').period,'month');
});

test('смена темы сохраняет период, from и все фильтры без изменения входного URL', () => {
  for (const original of [analyticsHref('week'),resultHref('id',{from:'analytics',period:'all'}),'#/exercises?q=Тяга&category=strength&view=archive']) {
    const before=parseAppRoute(original);
    for (const theme of ['light','dark']) {
      const after=parseAppRoute(withTheme(withTheme(original,'light'),theme));
      assert.equal(after.path,before.path); assert.equal(after.theme,theme);
      for (const [key,value] of before.params) assert.equal(after.params.get(key),value);
      assert.equal(after.params.getAll('theme').length,1);
    }
  }
});

test('переиспользуемая навигация имеет четыре ссылки и один current, неизвестный экран — ни одного', () => {
  for (const item of APP_NAVIGATION) {
    const markup=bottomNavigation(item.id);
    assert.equal((markup.match(/<a /g)||[]).length,4);
    assert.equal((markup.match(/aria-current="page"/g)||[]).length,1);
    assert.match(markup,/aria-hidden="true"/);
  }
  assert.doesNotMatch(bottomNavigation(null),/aria-current/);
  assert.match(bottomNavigation('home',[{id:'home',label:'<Главная>',href:'#/?x="'}]),/&lt;Главная&gt;/);
  assert.throws(()=>bottomNavigation(null,[{id:'home',label:'bad',href:'javascript:alert(1)'}]));
});

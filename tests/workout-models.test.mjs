import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createSession, toggleSetCompletion, togglePainSkip, completeSession } from '../src/domain/session.js';
import { validateWorkoutTemplate, workoutBlocks } from '../src/domain/workout-template.js';
import { createCustomExercise, reviseExercise, archiveExercise, catalogEntries, selectableExercises } from '../src/domain/exercise-catalog.js';
import { recoveryTemplate } from '../src/data/workout-templates.js';
import { exercises } from '../src/data/exercises.js';
import { recoveryProgram } from '../src/data/recovery-program.js';
import { loadSessions, saveSessions, startOrResumeSession, updateActiveSession, SESSION_STORAGE_KEY, ActiveSessionConflictError } from '../src/storage/session-store.js';
import { getBlockProgress, getSessionSummary } from '../src/domain/progress.js';
import { getHistoryEntry } from '../src/domain/history.js';
import { getAnalytics } from '../src/domain/analytics.js';
import { parseAppRoute, sessionBlockHref, resumeSessionHref } from '../src/ui/routes.js';
import { prescriptionMarkup, prescriptionMetrics } from '../src/ui/prescription.js';
import { createLegacySession } from './fixtures/recovery-v1.mjs';

const exercise = () => createCustomExercise({ name: 'Тестовое упражнение', category: 'strength', measurementMode: 'weight_reps', technique: 'Текст техники', unilateral: true });
const set = (id, reps = 8, weightKg = 20) => ({ id, reps, weightKg, durationSeconds: null, distanceMeters: null, restSeconds: 60 });
function template(ex) {
  return { kind: 'workout-template', schemaVersion: 1, id: 'test-workout', version: 1, name: 'Тестовая тренировка', trainingProgramId: null,
    blocks: [{ id: 'block-a', name: 'Первый блок', items: [{ id: 'item-a', exerciseId: ex.id, perSide: false, sets: [set('plan-a', 8, 20), set('plan-b', 6, 25)] },
      { id: 'item-b', exerciseId: ex.id, perSide: true, sets: [set('plan-c', 10, 10)] }] },
    { id: 'block-b', name: 'Второй блок', items: [{ id: 'item-c', exerciseId: ex.id, perSide: false, sets: [set('plan-d', 12, 5)] }] }] };
}
function storage(initial = null) {
  let raw = initial;
  return { writes: 0, fail: false, getItem(key) { assert.equal(key, SESSION_STORAGE_KEY); return raw; },
    setItem(key, value) { assert.equal(key, SESSION_STORAGE_KEY); if (this.fail) throw new Error('QuotaExceededError'); raw = value; this.writes++; } };
}

test('повтор в одном и разных блоках: независимые item/prescription/result IDs и назначения', () => {
  const ex = exercise(), source = template(ex), session = createSession(source, [ex]);
  const items = session.blocks.flatMap(b => b.exercises), results = items.flatMap(i => i.sets);
  assert.deepEqual(items.map(i => i.itemId), ['item-a', 'item-b', 'item-c']);
  assert.equal(new Set(results.map(s => s.id)).size, 4);
  assert.deepEqual(results.map(s => s.prescriptionId), ['plan-a', 'plan-b', 'plan-c', 'plan-d']);
  assert.deepEqual(results.map(s => [s.plannedReps, s.plannedWeightKg]), [[8,20],[6,25],[10,10],[12,5]]);
  assert.ok(items.every(i => i.itemId !== i.exerciseId));
  const other = createSession(source, [ex]);
  assert.ok(other.blocks.flatMap(b => b.exercises).flatMap(i => i.sets).every(s => !results.some(old => old.id === s.id)));
});

test('действия по itemId/set.id не затрагивают повтор, неоднозначный exerciseId отклоняется', () => {
  const ex = exercise(), session = createSession(template(ex), [ex]);
  assert.throws(() => toggleSetCompletion(session, 'block-a', ex.id, 1), /неоднозначен/);
  const target = session.blocks[0].exercises[1];
  toggleSetCompletion(session, 'block-a', target.itemId, target.sets[0].id);
  assert.equal(target.status, 'completed');
  assert.equal(session.blocks[0].exercises[0].status, 'pending');
  assert.equal(session.blocks[1].exercises[0].status, 'pending');
  assert.deepEqual(getBlockProgress(workoutBlocks(session)[0], session), {total:3,completed:1,skipped:0,percent:33});
});

test('переупорядочивание шаблона сохраняет ID/назначения, прошлый снимок независим', () => {
  const ex = exercise(), source = template(ex), original = createSession(source, [ex]), before = JSON.stringify(original);
  source.blocks.reverse();source.blocks[1].items.reverse();source.blocks[1].items[1].sets.reverse();source.version++;
  const next = createSession(source, [ex]);
  assert.equal(JSON.stringify(original), before);
  assert.deepEqual(next.blocks[1].exercises[1].sets.map(s => [s.prescriptionId,s.plannedReps]), [['plan-b',6],['plan-a',8]]);
  assert.equal(next.blocks[1].exercises[1].itemId, 'item-a');
});

test('имя, техника, режим и метаданные упражнения — независимый снимок, архив не меняет его', () => {
  const ex = exercise();ex.primaryMuscles=['Тест'];const source=template(ex), session=createSession(source,[ex]), before=JSON.stringify(session);
  const revised=reviseExercise(ex,{...ex,name:'Другое имя',technique:'Другая техника'}), archived=archiveExercise(revised,true);
  ex.primaryMuscles.push('Другое');ex.measurementMode='duration';ex.units={duration:'s'};source.blocks[0].items[0].sets[0].reps=99;
  assert.equal(JSON.stringify(session),before);
  assert.equal(selectableExercises([archived]).length,0);
  assert.equal(createSession(template(archived),[archived]).blocks[0].exercises[0].name,'Другое имя');
});

test('все четыре режима измерения, единицы и null-факты поддерживаются без автозаполнения', () => {
  for (const [mode, metrics] of [['reps',{reps:12}],['duration',{durationSeconds:30}],['weight_reps',{reps:8,weightKg:12.5}],['distance_duration',{distanceMeters:250.5,durationSeconds:90}]]) {
    const ex=createCustomExercise({name:'Тест',category:'other',measurementMode:mode});
    const source=template(ex);source.blocks=[{id:'one',name:'Один блок',items:[{id:'one-item',exerciseId:ex.id,perSide:false,sets:[{id:'one-plan',reps:null,durationSeconds:null,weightKg:null,distanceMeters:null,restSeconds:null,...metrics}]}]}];
    const session=createSession(source,[ex]), item=session.blocks[0].exercises[0], result=item.sets[0];
    toggleSetCompletion(session,'one','one-item',result.id);
    assert.equal(item.measurementMode,mode);assert.deepEqual(item.units,ex.units);
    for (const key of ['actualReps','actualDurationSeconds','actualWeightKg','actualDistanceMeters']) assert.equal(result[key],null);
    const store=storage();saveSessions([session],store);assert.deepEqual(loadSessions(store),[session]);
  }
});

test('валидация до записи: повтор ID, неизвестное упражнение/режим, неверные назначения', () => {
  const ex=exercise();
  for (const change of [s=>s.blocks[1].items[0].id='item-a',s=>s.blocks[1].items[0].sets[0].id='plan-a',s=>s.blocks[0].items[0].sets[0].reps=0,s=>s.blocks[0].items[0].sets[0].durationSeconds=2.5,s=>s.blocks[0].items[0].exerciseId='missing',s=>s.blocks[0].items[0].sets[0].distanceMeters=10]) {
    const source=template(ex), store=storage();change(source);assert.throws(()=>startOrResumeSession(source,[ex],store));assert.equal(store.writes,0);
  }
  assert.throws(()=>createSession(template(ex),[ex,ex]),/каталог/);
  const future=template(ex);future.schemaVersion=99;assert.throws(()=>validateWorkoutTemplate(future));
});

test('исторические v1/v2 читаются и продолжаются без дописывания новых ID/полей', async () => {
  const oldV2=JSON.parse(await readFile(new URL('./fixtures/recovery-v2.json',import.meta.url),'utf8'));
  for(const old of [createLegacySession(),oldV2]) {
    const raw=JSON.stringify({schemaVersion:1,sessions:[old],unknownEnvelope:{keep:true}}), store=storage(raw);
    assert.deepEqual(loadSessions(store),[old]);assert.equal(store.getItem(SESSION_STORAGE_KEY),raw);assert.equal(store.writes,0);
    assert.deepEqual(startOrResumeSession(recoveryTemplate,[],store),old);assert.equal(store.writes,0);
    const modified=updateActiveSession(old.id,s=>toggleSetCompletion(s,s.blocks[0].id,s.blocks[0].exercises[0].exerciseId,1),store);
    assert.equal(modified.blocks[0].exercises[0].sets[0].id,old.blocks[0].exercises[0].sets[0].id);
    assert.equal(Object.hasOwn(modified,'workoutModelVersion'),false);assert.equal(Object.hasOwn(modified.blocks[0].exercises[0],'itemId'),false);
    assert.deepEqual(JSON.parse(store.getItem(SESSION_STORAGE_KEY)).unknownEnvelope,{keep:true});
  }
});

test('одно активное занятие: конфликт не пишет и не заменяет, тот же шаблон продолжается', () => {
  const ex=exercise(), source=template(ex), store=storage(), first=startOrResumeSession(source,[ex],store);
  const raw=store.getItem(SESSION_STORAGE_KEY), writes=store.writes;
  assert.equal(startOrResumeSession({...source,version:99},[],store).id,first.id);
  assert.throws(()=>startOrResumeSession(recoveryTemplate,exercises,store),ActiveSessionConflictError);
  assert.equal(store.getItem(SESSION_STORAGE_KEY),raw);assert.equal(store.writes,writes);
  assert.throws(()=>saveSessions([first,createSession(recoveryTemplate,exercises)],store),/активное занятие/);
  updateActiveSession(first.id,completeSession,store);
  const next=startOrResumeSession(recoveryTemplate,exercises,store);assert.notEqual(next.id,first.id);assert.equal(loadSessions(store).length,2);
});

test('старые несколько активных разных программ читаются, явно завершаются и не удаляются', () => {
  const a=createLegacySession(), b=createLegacySession();b.programId='other';
  const store=storage(JSON.stringify({schemaVersion:1,sessions:[a,b]}));
  assert.equal(loadSessions(store).length,2);assert.equal(startOrResumeSession(recoveryTemplate,[],store).id,a.id);
  assert.throws(()=>startOrResumeSession({...recoveryTemplate,id:'new'},exercises,store),ActiveSessionConflictError);
  updateActiveSession(a.id,completeSession,store);assert.equal(loadSessions(store)[1].id,b.id);
});

test('новый снимок, ID/порядок/предписания/метаданные/неизвестные поля защищены от перезаписи', () => {
  const ex=exercise(), session=createSession(template(ex),[ex]);session.extra={preserve:true};
  const store=storage();saveSessions([session],store);const raw=store.getItem(SESSION_STORAGE_KEY);
  for(const change of [s=>s.templateVersion++,s=>s.blocks.reverse(),s=>s.blocks[0].exercises[0].itemId='other',s=>s.blocks[0].exercises[0].units={weight:'lb',reps:'count'},s=>s.blocks[0].exercises[0].sets[0].plannedWeightKg=99,s=>s.blocks[0].exercises[0].technique='Changed',s=>s.extra.preserve=false]) {
    assert.throws(()=>updateActiveSession(session.id,change,store));assert.equal(store.getItem(SESSION_STORAGE_KEY),raw);
  }
});

test('сбой записи старта/отметки/боли/завершения сохраняет исходные строки', () => {
  const ex=exercise(), source=template(ex), store=storage();store.fail=true;
  assert.throws(()=>startOrResumeSession(source,[ex],store),/Quota/);assert.equal(store.getItem(SESSION_STORAGE_KEY),null);
  store.fail=false;const session=startOrResumeSession(source,[ex],store), raw=store.getItem(SESSION_STORAGE_KEY);store.fail=true;
  for(const change of [s=>toggleSetCompletion(s,'block-a','item-a',1),s=>togglePainSkip(s,'block-a','item-a'),completeSession]) {
    assert.throws(()=>updateActiveSession(session.id,change,store),/Quota/);assert.equal(store.getItem(SESSION_STORAGE_KEY),raw);
  }
});

test('неизвестная новая модель и повреждённые метрики не перезаписываются', () => {
  const ex=exercise(), original=createSession(template(ex),[ex]);
  for(const change of [s=>s.workoutModelVersion=99,s=>s.blocks[0].exercises[0].measurementMode='future',s=>s.blocks[0].exercises[0].sets[0].actualWeightKg='20',s=>s.blocks[0].exercises[0].sets[0].actualDurationSeconds=5,s=>delete s.blocks[0].exercises[0].sets[0].plannedWeightKg]) {
    const broken=structuredClone(original);change(broken);const raw=JSON.stringify({schemaVersion:1,sessions:[broken]}), store=storage(raw);
    assert.throws(()=>loadSessions(store));assert.throws(()=>saveSessions([],store));assert.equal(store.getItem(SESSION_STORAGE_KEY),raw);assert.equal(store.writes,0);
  }
});

test('History/Analytics считают повторные элементы и не читают назначения как факт', () => {
  const ex=exercise(), session=createSession(template(ex),[ex]);
  toggleSetCompletion(session,'block-a','item-b',1);togglePainSkip(session,'block-a','item-a');completeSession(session);
  const before=JSON.stringify(session), entry=getHistoryEntry(session);
  assert.equal(entry.total,4);assert.equal(entry.completed,1);assert.equal(entry.skipped,2);assert.equal(entry.percent,25);
  assert.equal(getSessionSummary(session).pending,1);getAnalytics([session],'all');assert.equal(JSON.stringify(session),before);
});

test('Recovery использует стабильные ID нового шаблона, назначения и исходный каталог прежние', () => {
  const snapshot=createSession(recoveryTemplate,catalogEntries(exercises,[]));
  assert.equal(getSessionSummary(snapshot).total,24);assert.equal(snapshot.programVersion,2);
  assert.deepEqual(snapshot.blocks.map(b=>b.exercises.map(i=>i.sets.map(s=>[s.plannedReps,s.plannedDurationSeconds]))),recoveryProgram.blocks.map(b=>b.exercises.map(i=>Array.from({length:i.sets},()=>[i.reps,i.durationSeconds]))));
  assert.equal(snapshot.blocks[0].exercises[0].itemId,recoveryTemplate.blocks[0].items[0].id);
});

test('универсальные URL, старый Recovery URL и разные назначения отображаются без нового UI факта', () => {
  const href=sessionBlockHref('session-1','block-a'), route=parseAppRoute(href+'?theme=light');
  assert.equal(route.name,'session-block');assert.equal(route.id,'session-1');assert.equal(route.blockId,'block-a');assert.equal(route.section,'workouts');
  assert.equal(parseAppRoute('#/recovery/shoulder-neck-scapula').name,'block');assert.equal(parseAppRoute('#/workouts/test-workout').name,'workout');
  assert.equal(parseAppRoute('#/session/x/block/%2F').name,'not-found');
  const ex=exercise(), session=createSession(template(ex),[ex]), view=workoutBlocks(session)[0].exercises[0];
  assert.match(prescriptionMarkup(view),/Индивидуальные назначения/);assert.match(prescriptionMetrics(view.prescriptions[1]),/6 повт.*25 кг/);
  assert.equal(resumeSessionHref(session),href.replace('session-1',session.id));
});

test('опубликованные в документации JSON-примеры согласованы с действующим контрактом', async () => {
  const [ex, source, saved] = await Promise.all(['exercise', 'workout-template', 'workout-session'].map(async name =>
    JSON.parse(await readFile(new URL(`../docs/examples/${name}.json`, import.meta.url), 'utf8'))));
  validateWorkoutTemplate(source);
  const created = createSession(source, [ex]);
  const plans = session => session.blocks.flatMap(block => block.exercises).flatMap(item => item.sets)
    .map(set => [set.prescriptionId, set.plannedReps, set.plannedWeightKg, set.plannedRestSeconds]);
  assert.deepEqual(plans(created), plans(saved));
  const store = storage(); saveSessions([saved], store);
  assert.deepEqual(loadSessions(store), [saved]);
  assert.equal(getSessionSummary(saved).total, 4);
});

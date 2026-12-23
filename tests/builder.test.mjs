import test from 'node:test';
import assert from 'node:assert/strict';
import { newDraft, duplicate, newItem, configure, planSet } from '../src/domain/builder.js';
import { loadBuilder, writeBuilder, saveTemplate, BUILDER_KEY } from '../src/storage/builder-store.js';
import { startOrResumeSession, updateActiveSession, loadSessions } from '../src/storage/session-store.js';
import { completeSession, toggleSetCompletion } from '../src/domain/session.js';
import { workoutBlocks } from '../src/domain/workout-template.js';
import { getAnalytics } from '../src/domain/analytics.js';
import { prescriptionMetrics } from '../src/ui/prescription.js';
import { catalogEntries, createCustomExercise, selectableExercises } from '../src/domain/exercise-catalog.js';

const store = () => {
  const values = new Map();
  return { getItem:key=>values.get(key) ?? null, setItem:(key,v)=>values.set(key,v) };
};
const exercise = createCustomExercise({name:'Тяга',measurementMode:'weight_reps',category:'strength',unilateral:true});
const form = {type:'work',interval:true,low:'8',high:'12',weight:'12,5',rest:'90'};
function make() {
  const t = newDraft();
  t.name = 'Тест';
  const item = newItem(exercise);
  configure(item,'weight_reps','dumbbell');
  item.dumbbells = 2;
  item.sets.push(planSet(item,form),planSet(item,{type:'warmup'}));
  t.blocks[0].items.push(item);
  return t;
}

test('Builder: черновик, версия, дублирование и ссылки на каталог',()=>{
  const storage = store(), draft = make();
  const data = writeBuilder(loadBuilder(storage),{draft},storage);
  assert.deepEqual(loadBuilder(storage).draft,draft);
  const saved = saveTemplate(data,draft,storage);
  assert.equal(saved.draft,null);
  const original = saved.templates[0];
  const copy = duplicate(original);
  const ids = t => [t.id,t.blocks[0].id,...t.blocks[0].items.flatMap(i=>[i.id,...i.sets.map(s=>s.id)])];
  assert.ok(ids(copy).every(id=>!ids(original).includes(id)));
  assert.equal(copy.blocks[0].items[0].exerciseId,exercise.id);
  copy.blocks[0].items[0].sets[0].range[1]=15;
  assert.equal(original.blocks[0].items[0].sets[0].range[1],12);
  const next = saveTemplate(saved,{...original,name:'Изменено'},storage);
  assert.equal(next.templates[0].version,2);
  assert.throws(()=>writeBuilder(saved,{draft},storage));
  assert.deepEqual(loadBuilder(storage),next);
});

test('Builder: отказ записи и повреждённый или более новый формат сохраняют исходные данные',()=>{
  const storage = store(), draft = make();
  const data = writeBuilder(loadBuilder(storage),{draft},storage);
  const fail = {...storage,setItem(){throw Error('quota')}};
  assert.throws(()=>saveTemplate(data,draft,fail));
  assert.deepEqual(loadBuilder(storage),data);
  for (const raw of ['{','{"schemaVersion":2}',JSON.stringify({...data,templates:[{}]})]) {
    storage.setItem(BUILDER_KEY,raw);
    assert.throws(()=>writeBuilder(data,{draft:null},storage));
    assert.equal(storage.getItem(BUILDER_KEY),raw);
  }
});

test('Builder: точное значение, диапазон, ноль, помощь, лента и длительность',()=>{
  const item = make().blocks[0].items[0];
  for (const invalid of [{low:'0'},{low:'2.5'},{high:''},{high:'5'},{weight:'-1'},{rest:'0'}])
    assert.throws(()=>planSet(item,{...form,...invalid}));
  assert.equal(planSet(item,{type:'work',weight:'0'}).weightKg,0);
  assert.equal(planSet(item,{type:'work'}).weightKg,null);
  configure(item,'weight_reps','assistance');
  assert.throws(()=>planSet(item,{...form,weight:'0'}));
  configure(item,'reps','support');
  assert.equal(planSet(item,{type:'work',band:'Синяя'}).band,'Синяя');
  configure(item,'duration','none');
  assert.equal(planSet(item,{type:'work',low:'45'}).durationSeconds,45);
  const range = planSet(item,{...form,weight:''});
  assert.equal(range.durationSeconds,null);
  assert.deepEqual(range.range,[8,12]);
});

test('Builder: повтор, архив, независимый снимок, продолжение и завершение',()=>{
  const storage = store(), draft = make();
  draft.blocks[0].items.push(duplicate(draft).blocks[0].items[0]);
  const saved = saveTemplate(loadBuilder(storage),draft,storage);
  const t = saved.templates[0];
  const catalog = catalogEntries([],[{...exercise,archived:true}]);
  assert.equal(selectableExercises(catalog).length,0);
  assert.equal(loadSessions(storage).length,0);
  const session = startOrResumeSession(t,catalog,storage);
  const [a,b] = session.blocks[0].exercises;
  assert.notEqual(a.itemId,b.itemId);
  assert.equal(a.sets[0].actualWeightKg,null);
  assert.equal(a.sets[0].plannedWeightKg,12.5);
  assert.match(prescriptionMetrics(workoutBlocks(session)[0].exercises[0].prescriptions[0]),/8–12.*12.5/);
  const updated = saveTemplate(saved,{...t,name:'Новая'},storage).templates[0];
  assert.deepEqual(startOrResumeSession(updated,[],storage),session);
  assert.throws(()=>updateActiveSession(session.id,s=>{s.blocks[0].exercises[0].sets[0].plannedRange[1]=15},storage));
  updateActiveSession(session.id,s=>toggleSetCompletion(s,s.blocks[0].id,a.itemId,1),storage);
  const result = updateActiveSession(session.id,s=>completeSession(s),storage);
  assert.equal(result.blocks[0].exercises[1].sets[0].status,'pending');
  assert.equal(result.status,'completed');
  assert.equal(result.programName,'Тест');
  getAnalytics(loadSessions(storage),'all');
  assert.throws(()=>startOrResumeSession({...updated,archived:true},catalog,storage));
  assert.equal(loadSessions(storage).length,1);
});

test('Builder: незаданный режим, архив шаблона и защита черновика',()=>{
  const storage = store(), draft = newDraft();
  const item = newItem(catalogEntries([{id:'demo',name:'Тест'}],[])[0]);
  draft.blocks[0].items.push(item);
  assert.throws(()=>planSet(item,{type:'work'}));
  const pending = writeBuilder(loadBuilder(storage),{draft},storage);
  configure(item,'duration','none');
  item.sets.push(planSet(item,{type:'work',interval:true,low:20,high:30}));
  draft.name='Длительность';
  const data = saveTemplate(pending,draft,storage);
  const t = data.templates[0];
  const session = startOrResumeSession(t,[{id:'demo',name:'Тест'}],storage);
  const archive = writeBuilder(data,{templates:[{...t,archived:true}]},storage);
  assert.equal(archive.templates[0].archived,true);
  assert.deepEqual(startOrResumeSession(archive.templates[0],[],storage),session);
  assert.match(prescriptionMetrics(workoutBlocks(session)[0].exercises[0].prescriptions[0]),/20–30 сек/);
  assert.deepEqual(loadSessions(storage),[session]);
});

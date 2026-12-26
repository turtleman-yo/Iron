import test from 'node:test';
import assert from 'node:assert/strict';
import { newDraft, newItem, configure, planSet } from '../src/domain/builder.js';
import { createCustomExercise } from '../src/domain/exercise-catalog.js';
import { startOrResumeSession, updateResult, updateActiveSession, loadSessions } from '../src/storage/session-store.js';
import { completeSession, togglePainSkip } from '../src/domain/session.js';
import { previousResult, parseActual, resultCounts } from '../src/domain/actual.js';
import { getAnalytics } from '../src/domain/analytics.js';
import { getSessionSummary } from '../src/domain/progress.js';

function setup() {
  const values = new Map();
  const storage = {getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)};
  const exercise=createCustomExercise({name:'Жим',measurementMode:'weight_reps',category:'strength'});
  const t=newDraft();
  t.name='Тест';
  t.version=1;
  for(let i=0;i<2;i++){
    const item=newItem(exercise);
    configure(item,'weight_reps','bar');
    item.sets.push(planSet(item,{type:'work',weight:'70',low:'9'}));
    t.blocks[0].items.push(item);
  }
  const session=startOrResumeSession(t,[exercise],storage);
  const block=session.blocks[0],item=block.exercises[0];
  const write=(id,action,draft={})=>updateResult(session.id,block.id,item.itemId,id,action,draft,storage);
  const read=()=>loadSessions(storage)[0].blocks[0].exercises[0];
  return {storage,session,block,item,write,read,id:item.sets[0].id};
}

test('Факт не меняет план, повтор упражнения изолирован, отмена сохраняет замеры',()=>{
  const {write,id,read}=setup();
  const s=write(id,'save',{actualWeightKg:'72,5',actualReps:'12'});
  assert.equal(previousResult(s.blocks[0].exercises[1]),undefined);
  assert.equal(previousResult(read()).actualWeightKg,72.5);
  assert.equal(read().sets[0].plannedWeightKg,70);
  write(id,'undo');
  assert.equal(read().sets[0].actualReps,12);
  assert.equal(previousResult(read()),undefined);
  write(id,'save',{actualWeightKg:'0'});
  assert.equal(read().sets[0].actualReps,null);
  assert.equal(read().sets[0].actualWeightKg,0);
  write(id,'none');
  assert.equal(read().sets[0].actualWeightKg,null);
});

test('Черновики, ошибка записи, повтор без дубля и отдельный подсчёт',()=>{
  const {storage,read,id,write}=setup();
  write(id,'draft',{actualReps:'8'});
  write(null,'add');
  const extra=read().extraDraft.id;
  const data={type:'warmup',actualWeightKg:'30.5'};
  write(extra,'draft',data);
  const save=storage.setItem;
  storage.setItem=()=>{throw Error('quota')};
  assert.throws(()=>write(extra,'save',data),/quota/);
  assert.deepEqual(read().extraDraft.factDraft,data);
  storage.setItem=save;
  write(extra,'save',data);
  const s=write(extra,'save',data);
  assert.equal(read().extraSets.length,1);
  assert.equal(read().sets[0].factDraft.actualReps,'8');
  assert.equal(getSessionSummary(s).completed,0);
  assert.deepEqual(resultCounts([read()]),{extra:1,totalDone:1,warmups:1,work:0});
  write(null,'add');write(read().extraDraft.id,'discard');
  assert.equal(read().extraDraft,undefined);
});

test('Одни дополнительные подходы дают день активности, закрытые результаты защищены',()=>{
  const {session,storage,write,read,id,block,item}=setup();
  write(null,'add');
  write(read().extraDraft.id,'none',{type:'work'});
  write(id,'draft',{actualReps:'7'});
  updateActiveSession(session.id,s=>togglePainSkip(s,block.id,item.itemId),storage);
  assert.throws(()=>write(id,'save',{actualReps:'8'}));
  const finished=updateActiveSession(session.id,completeSession,storage);
  assert.equal(read().sets[0].factDraft,undefined);
  assert.equal(getAnalytics([finished],'all').activeDays,1);
  assert.equal(getAnalytics([finished],'all').percent,0);
  assert.throws(()=>write(null,'add'));
});

test('Положительная помощь, целые секунды, подпись резинки',()=>{
  const assisted={units:{weight:'kg',reps:'count'},load:'assistance'};
  assert.throws(()=>parseActual(assisted,{}, {actualWeightKg:'0'}));
  assert.throws(()=>parseActual(assisted,{}, {actualReps:'0'}));
  assert.throws(()=>parseActual({units:{duration:'s'}},{},{actualDurationSeconds:'1,5'}));
  assert.deepEqual(parseActual({load:'support',units:{reps:'count'}},{},{actualBand:'Лёгкая'}),{actualBand:'Лёгкая',actualReps:null});
});

test('План и идентичность дополнительного подхода защищены, отмена учитывается отдельно',()=>{
  const {session,storage,write,read}=setup();
  write(null,'add');
  const id=read().extraDraft.id;
  write(id,'save',{type:'work',actualReps:'4'});
  const change=fn=>updateActiveSession(session.id,s=>fn(s.blocks[0].exercises[0]),storage);
  assert.throws(()=>change(i=>i.extraSets.pop()));
  assert.throws(()=>change(i=>i.extraSets[0].plannedReps=9));
  assert.throws(()=>change(i=>i.sets[0].plannedWeightKg=99));
  write(id,'undo');
  assert.equal(read().extraSets[0].actualReps,4);
  assert.equal(resultCounts([read()]).totalDone,0);
});

import test from "node:test";
import assert from "node:assert/strict";
import { createCustomExercise, reviseExercise, archiveExercise, catalogEntries, filterExercises, resolveExercise, selectableExercises, MODE_UNITS } from "../src/domain/exercise-catalog.js";
import { CATALOG_STORAGE_KEY, loadCustomExercises, addCustomExercise, editCustomExercise, setExerciseArchived } from "../src/storage/exercise-catalog-store.js";
import { exercises } from "../src/data/exercises.js";
const id="11111111-1111-4111-8111-111111111111";
const input={name:"Тестовое упражнение",category:"strength",measurementMode:"duration"};
function memory(initial={}){
 const m=new Map(Object.entries(initial));return {m,writes:0,getItem(k){return m.get(k)??null;},setItem(k,v){this.writes++;m.set(k,v);}};
}
const raw=(entries,extra={})=>JSON.stringify({schemaVersion:1,exercises:entries,...extra});
test("категория независима от всех четырёх режимов, единицы и необязательные поля честные",()=>{
 for(const category of ["strength","mobility","cardio","balance","other"])for(const measurementMode of Object.keys(MODE_UNITS)){
  const e=createCustomExercise({...input,category,measurementMode},id);assert.deepEqual(e.units,MODE_UNITS[measurementMode]);assert.equal(e.unilateral,null);assert.equal(e.notes,null);assert.equal(e.equipment,null);
 }
 assert.equal(createCustomExercise(input,id).id,id);
});
test("валидация обязательных полей, типа, UUID, тегов и длины",()=>{
 for(const delta of [{name:" "},{category:""},{measurementMode:"unknown"},{unilateral:"false"},{equipment:"гантели"},{name:"я".repeat(161)},{notes:"я".repeat(5001)}])assert.throws(()=>createCustomExercise({...input,...delta},id));
 assert.throws(()=>createCustomExercise(input,"bad"));
 const e=createCustomExercise({...input,primaryMuscles:[" Спина ","спина"],equipment:[],unilateral:false},id);assert.deepEqual(e.primaryMuscles,["Спина"]);assert.equal(e.equipment,null);assert.equal(e.unilateral,false);
});
test("версия и архив меняются без изменения UUID, источника и исходного объекта",()=>{
 const e=createCustomExercise(input,id),copy=structuredClone(e);const next=reviseExercise(e,{...e,name:"Новое имя"});assert.equal(next.version,2);assert.equal(next.id,id);assert.deepEqual(e,copy);
 const archived=archiveExercise(next,true);assert.equal(archived.version,3);assert.equal(archiveExercise(archived,false).version,4);assert.equal(archived.archived,true);
 assert.throws(()=>reviseExercise({...e,origin:"builtin"},input));
});
test("встроенные метаданные не выдумываются, техника копируется, исходник неизменен",()=>{
 const before=JSON.stringify(exercises);const list=catalogEntries(exercises,[]);assert.equal(list.length,12);
 for(const e of list){for(const k of ["version","category","primaryMuscles","secondaryMuscles","equipment","measurementMode","units","unilateral","notes"])assert.equal(e[k],null);assert.equal(e.origin,"builtin");}
 list[0].technique.start="изменено";assert.equal(JSON.stringify(exercises),before);
});
test("архив недоступен новому выбору, но разрешается по прежнему ID",()=>{
 const e=createCustomExercise(input,id),list=catalogEntries(exercises,[archiveExercise(e,true)]);
 assert.equal(resolveExercise(list,id).archived,true);assert.equal(selectableExercises(list).some(x=>x.id===id),false);
 assert.equal(filterExercises(list,{view:"archive"}).length,1);assert.equal(filterExercises(list,{view:"custom"}).length,0);
});
test("поиск кириллицы и ё/е, категория и происхождение фильтруются независимо",()=>{
 const e=createCustomExercise({...input,name:"Подъём коленей"},id);const list=catalogEntries(exercises,[e]);
 assert.equal(filterExercises(list,{query:"ПОДЪЕМ",category:"strength",view:"custom"})[0].id,id);
 assert.equal(filterExercises(list,{query:"Подъём",category:"cardio"}).length,0);assert.equal(filterExercises(list,{category:"unknown"}).length,12);
});
test("пустой каталог читается без записи и без обращения к истории",()=>{
 const s=memory({"iron:workout-sessions:v1":"history"});assert.deepEqual(loadCustomExercises(s),[]);assert.equal(s.writes,0);assert.equal(s.m.get("iron:workout-sessions:v1"),"history");
});
test("create/edit/archive/restore сохраняют историю, другие сущности и дополнительные поля",()=>{
 const e={...createCustomExercise(input,id),futureField:{keep:1}},s=memory({[CATALOG_STORAGE_KEY]:raw([e],{futureEnvelope:42}),"iron:workout-sessions:v1":"unchanged","other":"keep"});
 const next=editCustomExercise(id,1,{...input,name:"Другое"},s);assert.equal(next.version,2);assert.deepEqual(next.futureField,{keep:1});
 setExerciseArchived(id,2,true,s);setExerciseArchived(id,3,false,s);const more=addCustomExercise({...input,name:"Ещё"},s);assert.notEqual(more.id,id);
 const stored=JSON.parse(s.m.get(CATALOG_STORAGE_KEY));assert.equal(stored.futureEnvelope,42);assert.equal(stored.exercises.length,2);assert.equal(s.m.get("iron:workout-sessions:v1"),"unchanged");assert.equal(s.m.get("other"),"keep");
});
test("повреждённые, неизвестные и дублированные записи не заменяются пустой коллекцией",()=>{
 const e=createCustomExercise(input,id);
 for(const broken of ['{broken',JSON.stringify({schemaVersion:2,exercises:[]}),raw([e,e]),raw([{...e,units:{duration:"min"}}]),raw([{...e,unilateral:"yes"}])]){
  const s=memory({[CATALOG_STORAGE_KEY]:broken});assert.throws(()=>loadCustomExercises(s));assert.throws(()=>addCustomExercise(input,s));assert.equal(s.writes,0);assert.equal(s.m.get(CATALOG_STORAGE_KEY),broken);
 }
});
test("отказ чтения/записи не засчитывает действие и не повреждает исходный каталог",()=>{
 const e=createCustomExercise(input,id),s=memory({[CATALOG_STORAGE_KEY]:raw([e])}),before=s.m.get(CATALOG_STORAGE_KEY);
 const failed={getItem:s.getItem.bind(s),setItem(){throw new Error("quota")}};
 assert.throws(()=>editCustomExercise(id,1,{...input,name:"Не сохранять"},failed));assert.throws(()=>setExerciseArchived(id,1,true,failed));assert.equal(s.m.get(CATALOG_STORAGE_KEY),before);
 assert.throws(()=>addCustomExercise(input,{getItem(){throw Error("blocked")},setItem(){assert.fail()}}));
});
test("устаревшая форма не перезаписывает правки из другого окна",()=>{
 const e=createCustomExercise(input,id),s=memory({[CATALOG_STORAGE_KEY]:raw([e])});editCustomExercise(id,1,{...input,name:"Из другого окна"},s);const before=s.m.get(CATALOG_STORAGE_KEY);
 assert.throws(()=>editCustomExercise(id,1,input,s),/другом окне/);assert.throws(()=>setExerciseArchived(id,1,true,s),/другом окне/);assert.equal(s.m.get(CATALOG_STORAGE_KEY),before);
});
test("перестановка ключей единиц не меняет совместимость, лимит версии защищён",()=>{
 const e=createCustomExercise({...input,measurementMode:"weight_reps"},id);
 const s=memory({[CATALOG_STORAGE_KEY]:raw([{...e,units:{reps:"count",weight:"kg"}}])});
 assert.equal(loadCustomExercises(s)[0].id,id);
 assert.throws(()=>reviseExercise({...e,version:Number.MAX_SAFE_INTEGER},input));
});

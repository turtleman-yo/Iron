import { fields, previousResult, resultCounts } from '../domain/actual.js';
import { savedPrescription } from '../domain/workout-template.js';
import { updateResult } from '../storage/session-store.js';
import { prescriptionMetrics } from './prescription.js';
import { escapeHtml as esc } from './format.js';

const typeName = type => type==='warmup' ? 'Разминка' : type==='work' ? 'Рабочий' : 'Подход';
const plan = (item,set) => esc(prescriptionMetrics(savedPrescription(item,set)));
const number = n => String(n).replace('.',',');
function fact(item,s) {
  const values = [];
  if (s.actualBand) values.push((item.load==='support'?'Помощь':'Сопротивление')+' · '+esc(s.actualBand));
  if (s.actualWeightKg!=null) values.push((item.load==='assistance'?'Помощь ':'')+number(s.actualWeightKg)+' кг'+(item.load==='dumbbell'?' на гантель':''));
  if (s.actualReps!=null) values.push(s.actualReps+' повт.');
  if (s.actualDurationSeconds!=null) values.push(s.actualDurationSeconds+' сек');
  if (s.actualDistanceMeters!=null) values.push(number(s.actualDistanceMeters)+' м');
  return values.join(' × ') || 'Без замера';
}

export function countsMarkup(items) {
  const {extra,totalDone,warmups,work}=resultCounts(items);
  return `<p class="caption">+${extra} сверх плана · Всего ${totalDone}${warmups+work ? '<br>Разминка '+warmups+' · Рабочие '+work : ''}</p>`;
}

export function rows(item,readonly=false) {
  const skipped=item.status==='skipped_pain';
  const tag=readonly?'div':'button';
  return [...item.sets,...(item.extraSets??[])].map((s,i)=>{
    const done=s.status==='completed',extra=i>=item.sets.length;
    return `<${tag} class="actual-row" ${readonly?'':`data-action="actual" data-set-id="${esc(s.id)}" ${skipped?'disabled':''}`}>
      <b>${extra?'+'+(i-item.sets.length+1):i+1} · ${typeName(s.plannedType??s.type)}${extra?' сверх плана':''}</b>
      ${extra?'':'<span>План · '+plan(item,s)+'</span>'}
      <span class="${done?'actual-ok':''}">${done?'✓ Факт · '+fact(item,s):s.status==='skipped_pain'?'Пропущен из-за боли':readonly?'Не выполнен':'Ввести факт'}</span>
      ${s.factDraft?'<span>Черновик</span>':''}
    </${tag}>`;
  }).join('')+(readonly||skipped?'':`<button class="button secondary full" data-action="actual">${item.extraDraft?'Продолжить дополнительный':'＋ Добавить подход'}</button>`);
}

export function resultDetails(session) {
  const items=session.blocks.flatMap(b=>b.exercises);
  return countsMarkup(items)+items.map(item=>`<details class="card"><summary>${esc(item.name)}${item.perSide?' · обе стороны':''}</summary>${rows(item,true)}</details>`).join('');
}

export function openActual(session,blockId,itemId,id,refresh) {
  const dialog=document.createElement('dialog');
  dialog.className='actual-editor';
  dialog.setAttribute('aria-label','Факт подхода');
  const getItem=()=>session.blocks.find(b=>b.id===blockId).exercises.find(i=>(i.itemId??i.exerciseId)===itemId);
  let draft;
  function write(action) {
    session=updateResult(session.id,blockId,itemId,id,action,draft);
    if(action!=='draft') refresh(session);
    const notice=dialog.querySelector('[role=alert]');
    if(notice) notice.textContent='';
  }
  function add(){
    if(!getItem().extraDraft) write('add');
    id=getItem().extraDraft.id;
  }
  if(!id) add();
  const close=()=>dialog.close();
  dialog.onclose=()=>{
    window.removeEventListener('hashchange',close);
    dialog.remove();
  };
  const button=(a,t,c='secondary')=>`<button class="button full ${c}" data-act="${a}">${t}</button>`;
  function show(){
    const item=getItem(), index=item.sets.findIndex(s=>s.id===id);
    const extra=index<0, fresh=item.extraDraft?.id===id;
    const set=fresh?item.extraDraft:extra?item.extraSets.find(s=>s.id===id):item.sets[index];
    const edit=set.status==='completed', prev=previousResult(item,id);
    const inputs=fields(item,set);
    draft={type:set.type??set.plannedType??'work'};
    for(const [key] of inputs) draft[key]=String(set[key]??'');
    Object.assign(draft,set.factDraft);
    const {extra:added,totalDone}=resultCounts([item]);
    const n=totalDone-added, total=item.sets.length;
    dialog.innerHTML=`<div class="actual-scroll">
      <button class="actual-back" data-act="back" autofocus>← К подходам</button>
      <h2>${esc(item.name)}</h2>
      <p>План · ${n} из ${total} · ${Math.round(n/total*100)}%</p>
      <progress class="block-progress" value="${n}" max="${total}"></progress>
      <p class="caption">+${added} сверх плана · Всего ${totalDone}</p>
      <section class="card"><p class="eyebrow">${extra?'Сверх плана':'Подход '+(index+1)+' из '+total}</p>
      <h3>${edit?'Исправить факт':fresh?'Добавить подход':typeName(set.type??set.plannedType)}</h3>
      ${extra?`<div class="segments">${['warmup','work'].map(t=>`<button class="segment" data-act="${t}">${typeName(t)}</button>`).join('')}</div><p class="caption">Только в этом занятии</p>`:'<p>План · '+plan(item,set)+'</p>'}
      ${item.perSide?'<p>Подтвердите после выполнения обеих сторон.</p>':''}
      <h3>Факт</h3><div class="actual-fields">${inputs.map(([key,label,mode])=>`<label>${label}<input inputmode="${mode}" name="${key}" autocomplete="off" placeholder="—"></label>`).join('')}</div>
      ${prev?button('copy','Как в предыдущем подходе')+'<p class="caption">Предыдущий факт · '+fact(item,prev)+'</p>':''}</section>
      ${button('none','Выполнено без замера')}
      ${edit?button('undo','Отменить выполнение'):''}
      ${fresh?button('discard','Отменить добавление'):edit?button('discard','Отменить правки'):button('add',item.extraDraft?'Продолжить дополнительный':'＋ Добавить подход')}
      </div><div class="actual-footer"><div role="alert"></div>${button('save',edit?'Сохранить изменения':'Сохранить подход','')}</div>`;
    function sync(){
      for(const field of dialog.querySelectorAll('input')) if(field.value!==draft[field.name])field.value=draft[field.name];
      for(const b of dialog.querySelectorAll('.segment'))b.setAttribute('aria-pressed',String(b.dataset.act===draft.type));
      dialog.querySelector('[data-act=save]').disabled=!inputs.some(([key])=>draft[key].trim());
    }
    function error(e){
      dialog.querySelector('[role=alert]').textContent=e.name==='QuotaExceededError'?'Недостаточно места. Повторите сохранение.':e.message;
    }
    sync();
    dialog.querySelector(".actual-scroll").scrollTop=0;
    dialog.oninput=e=>{
      draft[e.target.name]=e.target.value;
      sync();
      try{write('draft')}catch(err){error(err)}
    };
    dialog.onclick=e=>{
      const a=e.target.closest('button')?.dataset.act;
      if(!a)return;
      try{
        if(a==='back'){refresh(session);return close()}
        if(a==='add'){add();return show()}
        if(['copy','warmup','work'].includes(a)){
          if(a==='copy')for(const [k] of inputs)draft[k]=String(prev[k]??'');
          else draft.type=a;
          sync();write('draft');return;
        }
        if(a==='none'&&inputs.some(([k])=>draft[k].trim())&&!confirm('Сохранить без введённых значений?'))return;
        write(a);
        if(a==='undo')return show();
        if(!edit&&!extra&&['save','none'].includes(a)){
          const next=getItem().sets.slice(index+1).find(s=>s.status==='pending');
          if(next){id=next.id;show();dialog.querySelector('.actual-back').focus();return}
        }
        close();
      }catch(err){error(err)}
    };
  }
  show();
  document.querySelector('.iron-shell').append(dialog);
  window.addEventListener('hashchange',close);
  dialog.showModal();
}

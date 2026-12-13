/** A native dialog controller. No workout model, storage or catalogue imports. */
export function createDialog({element,form,title,description,body,error,confirm,getReturnScope=()=>null,fallbackFocus=()=>null}){
  const document=element.ownerDocument;
  let action=null;
  let opener=null;
  let returnScope=null;

  function open({title:titleText,description:descriptionText,body:markup='',confirm:confirmText='Подтвердить',action:onConfirm=null,danger=false,warning=false}){
    if(element.open)element.close();
    opener=document.activeElement;
    returnScope=getReturnScope(opener);
    title.textContent=titleText;
    description.textContent=descriptionText;
    body.innerHTML=markup;
    error.hidden=true;
    confirm.textContent=confirmText;
    confirm.classList.toggle('danger',danger);
    confirm.classList.toggle('warning',warning);
    action=onConfirm;
    element.showModal();
    body.querySelector('input')?.focus();
  }
  function close(){if(element.open)element.close();}
  element.addEventListener('close',()=>{
    (opener?.isConnected?opener:returnScope?.querySelector('button:not(:disabled),select,input')||fallbackFocus())?.focus();
    action=null;
  });
  element.addEventListener('keydown',event=>{
    if(event.key!=='Tab')return;
    const nodes=[...element.querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled),a[href]')].filter(node=>node.getClientRects().length);
    if(event.shiftKey&&document.activeElement===nodes[0]){event.preventDefault();nodes.at(-1)?.focus();}
    else if(!event.shiftKey&&document.activeElement===nodes.at(-1)){event.preventDefault();nodes[0]?.focus();}
  });
  element.querySelectorAll('[data-close-modal]').forEach(button=>button.addEventListener('click',close));
  element.addEventListener('click',event=>{
    if(event.target!==element)return;
    const rect=element.getBoundingClientRect();
    if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom)close();
  });
  form.addEventListener('submit',event=>{event.preventDefault();if(action?.()===false)return;close();});
  return {open,close,element};
}

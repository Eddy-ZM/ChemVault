import { icon, esc, tool, button } from './html.js';
export const $ = (selector, root=document) => root.querySelector(selector);
export const $$ = (selector, root=document) => [...root.querySelectorAll(selector)];
export const fmt = new Intl.NumberFormat('en-GB');
export const dateLabel = value => new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'}).format(new Date(value));
export const savedURL = id => '/workbench#workspace=' + encodeURIComponent(id);
export function updateStatus(el, message, tone = '') {
  el.textContent=message;
  el.dataset.tone=tone;
}
let timer;
export function dismissNotice() {
  clearTimeout(timer);
  $('#notice').hidden=true;
}
export function notice(message,tone='') {
  const area=$('#notice');
  clearTimeout(timer);
  area.hidden=false;
  area.dataset.tone=tone;
  $('span',area).textContent=message;
  if (tone!=='error') timer=setTimeout(dismissNotice,5000);
}
export function errorMessage(err) {
  return err?.name==='QuotaExceededError' ? 'Browser storage is full. Export a backup before closing.' :
    err?.message || 'Unable to finish. Retry or export your current workspace.';
}
export async function fetchData(url,signal) {
  const timeout=AbortSignal.timeout(12000);
  let res;
  try {
    res=await fetch(url, {signal:signal ? AbortSignal.any([signal,timeout]) : timeout, credentials:'omit',referrerPolicy:'no-referrer'});
    if (res.ok) return await res.json();
  } catch (error) {
    if (signal?.aborted) throw error;
  }
  throw new Error(res?.status===404?'This record could not be found.':'Could not load local data. Check your connection and retry.');
}

export function modal(title, body) {
  const el=document.createElement('dialog');
  const heading=document.querySelector('dialog[open]')?'dialog-heading-'+crypto.randomUUID():'dialog-heading';
  el.setAttribute('aria-labelledby',heading);
  el.innerHTML=`<div class="dialog-head"><h2 id="${heading}">${esc(title)}</h2>${tool('close','Close dialog','x')}</div><div class="dialog-body">${body}</div>`;
  document.body.append(el);
  $('[data-action="close"]',el).onclick=()=>el.close();
  el.addEventListener('close',()=>el.remove(),{once:true});
  el.showModal();
  return el;
}

export function searchDialog(title, body) {
  const el=modal(title,body);
  el.addEventListener('keydown',e=>{
    if (e.key!=='Escape') return;
    // Search inputs may clear their text first. WebKit can also dismiss a
    // dialog during composition. Handle only a completed Escape ourselves.
    e.preventDefault();
    if (!e.isComposing && e.keyCode!==229) el.close();
  });
  return el;
}

export function confirmAction(title, detail, action) {
  const el=modal(title,`<p>${esc(detail)}</p><div class="actions end">${button('cancel','Cancel',null,'', 'autofocus')}${button('confirm',action,null,'primary')}</div>`);
  $('[data-action="cancel"]',el).onclick=()=>el.close();
  $('[data-action="confirm"]',el).onclick=()=>el.close('yes');
  return new Promise(resolve=>el.addEventListener('close',()=>resolve(el.returnValue==='yes'),{once:true}));
}

export function download(name, data, type='application/octet-stream') {
  const link=document.createElement('a');
  const blob=new Blob([data],{type});
  const url=URL.createObjectURL(blob);
  link.href=url;
  link.download=name.replace(/[\\/:*?"<>|\u0000-\u001f]/g,'_');
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}
export function failure(root, title, text) {
  const vault=root.classList.contains('vault');
  if (vault && /storage is blocked/i.test(text)) text='Browser storage is blocked. Allow site storage, then retry. You can still open a structure in Workbench and export a backup without saving.';
  root.innerHTML=`<div class="empty panel"><div class="symbol">${icon('circle-alert',28)}</div>
    <h1>${esc(vault?'My Vault is unavailable':title)}</h1><p role="alert">${esc(text)}</p>
    <div class="actions">${button('retry','Retry','refresh-cw')}<a class="btn" href="/molecules">Browse molecules</a>
    ${vault?'<a class="btn" href="/workbench">Open Workbench</a>':'<a class="btn" href="/vault">My Vault</a>'}</div></div>`;
  $('[data-action="retry"]',root).onclick=()=>location.reload();
}

export function onAction(root, actions, signal) {
  root.addEventListener('click',event=>{
    const control=event.target.closest('[data-action]');
    if (!control || !Object.hasOwn(actions,control.dataset.action) || control.disabled) return;
    Promise.resolve().then(()=>actions[control.dataset.action](control,event)).catch(err=>notice(errorMessage(err),'error'));
  },{signal});
}

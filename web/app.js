import { $, dismissNotice, errorMessage, failure, fetchData, modal, onAction, notice } from './ui/common.js';
import { searchBox, service } from './pages/shell.js';
import { resolveLegacy } from './catalog/legacy.js';
import { rememberPublicChoice } from './ui/compound.js';

const root=$('#main'), kind=document.body.dataset.page;
const query=new URLSearchParams(location.search);
document.addEventListener('click',rememberPublicChoice);

function suggest(form) {
  form.addEventListener('input',async()=>{
    const module=await import('./ui/name-suggestions.js').catch(()=>null);
    if (module && form.isConnected) module.suggestCompounds(form);
  },{once:true});
}

// A saved workspace owns the fragment. Moving keyboard focus to its
// content must not replace that ID or trigger workspace navigation.
if (kind==='workbench') $('.skip').onclick=event=>{
  event.preventDefault();
  root.focus({preventScroll:true});
  root.scrollIntoView({block:'start'});
};

// A partially loaded service page must never send a form as a navigation.
if (kind==='secondary') document.addEventListener('submit',event=>{
  if (!event.defaultPrevented && event.target.matches('main form')) {
    event.preventDefault();
    notice('The form is unavailable. Reload the page to retry.','error');
  }
});

const trigger=$('.nav-search');
const apple=/Mac|iPhone|iPad|iPod/i.test(navigator.userAgentData?.platform || navigator.platform);
const hint=(apple?'Cmd':'Ctrl')+' K';
$('kbd',trigger).textContent=hint;
trigger.setAttribute('aria-label','Search '+hint+' · Knowledge and molecules');
trigger.title='Search knowledge and molecules ('+hint+')';

function globalSearch(target) {
  const el=modal('Search knowledge and molecules',searchBox('/search','Search public knowledge and molecules')+
    '<p>Search the public catalogue or <a href="/workbench?create=1">create a molecule privately</a>. For instructions, open '+service('docs','/','Docs (中文)')+'. Private work stays in My Vault.</p>');
  el.addEventListener('keydown',e=>{
    if (e.key!=='Escape' || e.isComposing || e.keyCode===229) return;
    // An input of type search would otherwise clear its text on the first Escape.
    e.preventDefault();
    el.close();
  });
  el.addEventListener('close',()=>{
    if (target.isConnected) target.focus({preventScroll:true});
  },{once:true});
  suggest($('form',el));
  $('input',el).focus();
}
trigger.onclick=event=>{
  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  globalSearch(trigger);
};
onAction(document,{dismiss:dismissNotice});
const searchField=$('.search-box input',root);
if (searchField) {
  if (kind==='home') suggest(searchField.form);
  new ResizeObserver(()=>{
    const em=searchField.clientWidth/parseFloat(getComputedStyle(searchField).fontSize);
    searchField.placeholder=em>22?'Search a name, formula, topic or identifier':em>12?'Name, formula or topic':em>9?'Name or formula':'Search';
  }).observe(searchField);
}
document.addEventListener('keydown',e=>{
  if (e.defaultPrevented || e.repeat || e.isComposing || e.keyCode===229 ||
      e.ctrlKey===e.metaKey || e.altKey || e.shiftKey || !['k','/'].includes(e.key.toLowerCase())) return;
  const path=e.composedPath();
  if (path.some(node=>node instanceof Element && (node.isContentEditable ||
    node.matches('input,textarea,select,[role=textbox],[role=searchbox],[role=combobox],[role=application],dialog'))) ||
    document.querySelector('dialog[open]') ||
    document.querySelector('cv-products')?.shadowRoot?.querySelector('dialog[open]')) return;
  e.preventDefault();
  globalSearch(path[0] instanceof HTMLElement && path[0]!==document.body ? path[0] : trigger);
});

async function run() {
  if (kind==='home' && query.get('q')) {
    location.replace(resolveLegacy('/index.html',query));
    return;
  }
  if (kind==='legacy' || (['workbench','search'].includes(kind) && resolveLegacy(location.pathname,query))) {
    const index=await fetchData('/v1/catalog.json');
    const target=resolveLegacy(location.pathname,query,index);
    if (target && target!==location.pathname+location.search) {
      location.replace(target);
      return;
    }
  }
  if (kind==='workbench') return (await import('./editor/editor.js')).startEditor(root);
  if (kind==='vault') return (await import('./ui/vault.js')).startVault(root);
  if (['knowledge','molecules','search'].includes(kind)) return (await import('./ui/browse.js')).startBrowse(root,kind);
  if (kind==='home') {
    const {recent}=await import('./ui/recent.js');
    void recent();
    window.addEventListener('pageshow',e=>{if(e.persisted) void recent();});
  }
  if (kind==='reading' && !matchMedia('(max-width:900px)').matches) {
    const contents=$('.reader-group',root);
    if (contents) contents.open=true;
  }
  const preview=$('[data-model]',root);
  if (preview || ['reading','molecule'].includes(kind)) {
    const m=await import('./ui/record.js');
    await Promise.all([preview?m.previewModel(preview):null,kind==='home'?null:m.bindDetail(root)]);
  }
}
run().catch(err=>{
  if (['home','reading','molecule'].includes(kind)) {
    notice('Interactive tools could not load. You can still read this page. Reload to retry.','error');
  } else {
    failure(root,'Unable to open this page',err instanceof TypeError ? 'Some resources could not load. Check your connection and retry.' : errorMessage(err));
  }
});

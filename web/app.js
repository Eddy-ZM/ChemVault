import { $, errorMessage, failure, fetchData, modal, onAction, notice } from './ui/common.js';
import { searchBox } from './pages/shell.js';
import { resolveLegacy } from './catalog/legacy.js';

const root=$('#main'), kind=document.body.dataset.page;
const query=new URLSearchParams(location.search);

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

function globalSearch() {
  if (document.querySelector('dialog[open]')) return;
  const el=modal('Search ChemVault',searchBox()+'<p>Search public knowledge and molecules. Your private work stays in My Vault.</p>');
  $('input',el).focus();
}
$('.nav-search').onclick=event=>{
  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  globalSearch();
};
onAction(document,{dismiss:()=>$('#notice').hidden=true});
const searchField=$('.search-box input',root);
if (searchField) {
  new ResizeObserver(()=>{
    const em=searchField.clientWidth/parseFloat(getComputedStyle(searchField).fontSize);
    searchField.placeholder=em>22?'Search a name, formula, topic or identifier':em>12?'Name, formula or topic':em>9?'Name or formula':'Search';
  }).observe(searchField);
}
document.addEventListener('keydown',e=>{
  if (e.target.matches('input,textarea,select,[contenteditable]') || !(e.ctrlKey || e.metaKey) || e.altKey || e.key!=='/') return;
  e.preventDefault();
  globalSearch();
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

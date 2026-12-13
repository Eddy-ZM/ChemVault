import { $, errorMessage, failure, fetchData, modal, onAction } from './ui/common.js';
import { searchBox } from './pages/shell.js';
import { resolveLegacy } from './catalog/legacy.js';

const root=$('#main'), kind=document.body.dataset.page;
const query=new URLSearchParams(location.search);

function globalSearch() {
  if (document.querySelector('dialog[open]')) return;
  const el=modal('Search ChemVault',searchBox()+'<p>Search public knowledge and molecules. Your private work stays in My Vault.</p>');
  $('input',el).focus();
}
onAction(document,{'global-search':globalSearch,dismiss:()=>$('#notice').hidden=true});
document.addEventListener('keydown',e=>{
  if (e.target.matches('input,textarea,select,[contenteditable]') || e.ctrlKey || e.metaKey || e.altKey || e.key!=='/') return;
  e.preventDefault();
  globalSearch();
});

async function run() {
  if (kind==='legacy' || (['workbench','search'].includes(kind) && resolveLegacy(location.pathname,query))) {
    const index=await fetchData('/v1/catalog.json');
    const target=resolveLegacy(location.pathname,query,index);
    if (target && target!==location.pathname+location.search) {
      location.replace(target);
      return;
    }
  }
  if (kind==='workbench') return (await import('./editor/editor.js')).startEditor(root);
  const preview=$('[data-model]',root);
  if (preview || ['reading','molecule'].includes(kind)) {
    const m=await import('./ui/record.js');
    await Promise.all([preview?m.previewModel(preview):null,kind==='home'?null:m.bindDetail(root)]);
  }
}
run().catch(err=>failure(root,'Unable to open this page',errorMessage(err)));

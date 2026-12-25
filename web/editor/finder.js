import { compoundNames } from '../catalog/names.js';
import { queryText, search } from '../catalog/search.js';
import { creationInput } from '../create/client.js';
import { suggestSpelling } from '../catalog/spelling.js';
import { lookupCompound } from '../catalog/pubchem.js';
import { $, searchDialog, onAction, errorMessage, updateStatus } from '../ui/common.js';
import { button, esc, icon } from '../ui/html.js';
import { compoundChoices, compoundHelp } from '../ui/compound.js';
import { loadPublicWorkspace } from './pubchem.js';
import { getModel, fromModel } from './workspace.js';
import { checkWorkspace } from '../vault/schema.js';

export function findMolecule({open,initial='',canReplace=()=>true}) {
  const dialog=searchDialog('Find a molecule',`
    <form class="search-box" role="search">
      ${icon('search')}<input type="search" autofocus aria-label="Compound name, formula or CID" placeholder="Name, formula or CID" maxlength="300" value="${esc(initial)}" autocomplete="off">
      <button class="btn primary" type="submit">Find</button>
    </form>
    <p class="small finder-hint">Search in English or Chinese, e.g. ibuprofen, 咖啡因 or CID 2519.</p>
    <p class="finder-status" role="status"></p>
    <div class="finder-results"></div>
    <div class="finder-create">${button('create','Create molecule','plus')}<span class="small">Edit a name, SMILES or drawing with a local 3D preview.</span></div>
    <div class="finder-more" hidden>
      ${button('public','Search PubChem','search')}
      <span class="small">Choose Search PubChem to send the name or CID to NCBI PubChem. Your notes and files stay here.</span>
    </div>
    ${compoundHelp}`);
  dialog.classList.add('finder');
  const input=$('input',dialog),status=$('.finder-status',dialog),results=$('.finder-results',dialog);
  const more=$('.finder-more',dialog);
  const cycle=new AbortController();
  let choices=[],timer,active;
  function reset(){
    clearTimeout(timer);
    active?.abort();
    active=new AbortController();
    return active.signal;
  }
  function busy(value){
    results.setAttribute('aria-busy',String(value));
    for (const btn of dialog.querySelectorAll('.finder-results button,button[data-action="public"],button[data-action="create"]')) btn.disabled=value;
  }
  const leave=()=>{
    cycle.abort();
    active?.abort();
    clearTimeout(timer);
  };
  dialog.addEventListener('close',leave,{once:true});
  const show=rows=>{
    choices=rows;
    results.innerHTML=compoundChoices(rows,true);
  };
  async function find(external=false) {
    const signal=reset();
    const q=input.value.trim();
    more.hidden=!q;
    updateStatus(status,external?'Searching PubChem…':q?'Looking for molecules…':'Choose an example or type a name.');
    busy(true);
    try {
      let rows,spelling='';
      if (external) {
        rows=(await lookupCompound(q,signal)).map(r=>({title:r.title,formula:r.formula,type:'compound',publicCid:r.cid}));
      } else {
        const names=await compoundNames();
        rows=q?search(names,{q,scope:'molecules'}):names.filter(r=>[2519,702,8078].includes(r.cid));
        if (q && !rows.length) spelling=suggestSpelling(names,{q,scope:'molecules'});
      }
      signal.throwIfAborted();
      show(rows.slice(0,8));
      if (spelling) {
        updateStatus(status,'No local match. Did you mean '+spelling+'?');
        results.innerHTML=button('spelling','Find '+spelling,'search','','value="'+esc(spelling)+'"');
        return;
      }
      if (q) updateStatus(status,rows.length?
        (rows.length>8?'First 8 of '+rows.length:rows.length)+(rows.length===1?' match':' matches')+(external?' in PubChem':''):
        external?'No PubChem matches. Create your own molecule below.':'No local match. Create a molecule or try PubChem.');
    } catch(error) {
      if (!signal.aborted) updateStatus(status,errorMessage(error),'error');
    } finally { if (!signal.aborted) busy(false); }
  }
  input.oninput=e=>{
    reset();
    show([]);
    more.hidden=true;
    updateStatus(status,'');
    if (!e.isComposing) timer=setTimeout(()=>find(),110);
  };
  input.oncompositionend=()=>{clearTimeout(timer);timer=setTimeout(()=>find(),110);};
  $('form',dialog).onsubmit=e=>{e.preventDefault();find();};
  onAction(dialog,{
    spelling(btn) {
      input.value=btn.value;
      input.focus();
      return find();
    },
    async create(){
      const {createMolecule}=await import('../create/form.js');
      if (!dialog.open) return;
      createMolecule({open,initial:creationInput(queryText(input.value)),canReplace,onDone:()=>dialog.close()});
    },
    public:()=>find(true),
    async choose(btn) {
      const row=choices.find(r=>String(r.cid||r.publicCid)===btn.dataset.cid);
      if (!row) return;
      const signal=reset();
      busy(true);
      updateStatus(status,row.version?'Opening '+row.title+'…':'Loading '+row.title+' from PubChem…');
      try {
        const next=row.version?fromModel(await getModel(row.key,row.version,signal)):
          await loadPublicWorkspace(row.publicCid,row.title,signal);
        signal.throwIfAborted();
        checkWorkspace(next);
        if (!await canReplace()) {
          updateStatus(status,'Your current workspace is unchanged.');
          return;
        }
        signal.throwIfAborted();
        if (!dialog.open) return;
        dialog.close();
        open(next,true);
      } catch(error) {
        if (!signal.aborted) updateStatus(status,errorMessage(error)+' Your current workspace is unchanged.','error');
      } finally { if (!signal.aborted) busy(false); }
    }
  },cycle.signal);
  input.focus();
  find();
  return dialog;
}

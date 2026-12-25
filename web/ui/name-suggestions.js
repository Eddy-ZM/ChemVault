import { compoundNames } from '../catalog/names.js';
import { queryText, search } from '../catalog/search.js';
import { compoundChoices } from './compound.js';
import { button } from './html.js';
import { creationInput, launchCreator, simpleSmiles } from '../create/client.js';

// The search form remains a normal public catalogue search on Enter.
// Suggestions are inline links, available by Tab without an arrow-key trap.
export function suggestCompounds(form,canShow=()=>true,after=form,canCreate=true) {
  const field=form.querySelector('input[type=search]');
  const panel=document.createElement('section');
  panel.className='name-suggestions';
  panel.setAttribute('aria-label','Open a matching molecule');
  panel.hidden=true;
  after.after(panel);
  let revision=0,timer;
  function clear() {
    revision++;
    clearTimeout(timer);
    panel.hidden=true;
    panel.replaceChildren();
  }
  function schedule(event) {
    clear();
    const q=field.value.trim(), current=revision;
    if (event?.isComposing || !canShow(q) || !q || (q.length<2 && !/\p{Script=Han}/u.test(q))) return;
    timer=setTimeout(async()=>{
      try {
        const index=await compoundNames();
        if (!form.isConnected || revision!==current || q!==field.value.trim() || !canShow(q)) return;
        const rows=search(index,{q,scope:'molecules'}).slice(0,3);
        if (rows.length) {
          panel.innerHTML=compoundChoices(rows)+'<p class="small">Edit structure opens Molecule Studio using the selected PubChem CID.</p>';
        } else {
          if (!canCreate) return;
          const term=queryText(q);
          const initial=creationInput(term);
          if (!initial.name && !initial.smiles) return;
          const plain=simpleSmiles(term);
          panel.innerHTML=`<p class="small">No matching molecule. Build a private model from a name, SMILES or drawing.</p>
            <div class="actions">
              ${button('local-edit',plain?'Use as SMILES':'Create in 3D','box','primary')}
              ${button('local-draw','Draw structure','hexagon')}
            </div>`;
          panel.querySelector('[data-action=local-edit]').onclick=()=>launchCreator(plain?creationInput(term,'smiles'):initial);
          panel.querySelector('[data-action=local-draw]').onclick=()=>launchCreator(creationInput(term,'draw'));
        }
        panel.hidden=false;
      } catch { /* Full search remains available if the small index is offline. */ }
    },140);
  }
  field.addEventListener('input',schedule);
  field.addEventListener('compositionend',()=>schedule());
  form.addEventListener('submit',clear);
  field.addEventListener('keydown',e=>{
    if (e.key==='Escape' && !e.isComposing && !panel.hidden && !field.closest('dialog')) {
      e.preventDefault(); clear();
    }
  });
  // WebKit focuses the main container between pointerdown and click. Keep
  // the suggestions in place until the actual click target has been used.
  const outside=e=>{
    if (!form.contains(e.target) && !panel.contains(e.target)) clear();
  };
  const lifetime=new AbortController();
  document.addEventListener('click',outside,{signal:lifetime.signal});
  document.addEventListener('keyup',e=>{if (e.key==='Tab') outside(e);},{signal:lifetime.signal});
  form.closest('dialog')?.addEventListener('close',()=>lifetime.abort(),{once:true});
  if (field.value) schedule();
  return clear;
}

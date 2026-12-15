import { $, onAction, notice, errorMessage, download } from './common.js';
import { atomName, icon, button } from './html.js';
import { getModel, fromModel } from '../editor/workspace.js';
import { initialView } from '../view/geometry.js';
import { viewer } from '../view/viewer.js';
import { listFavorites, setFavorite } from '../vault/index.js';

export async function previewModel(root) {
  const host=$('.viewer',root), tip=$('.model-tip',root);
  const action=name=>$('[data-action="'+name+'"]',root);
  const retry=!!action('retry-model');
  host.setAttribute('aria-busy','true');
  tip.textContent=root.dataset.mode==='3d'?'2D · Loading 3D…':'Loading controls…';
  let model;
  try { model=await getModel(root.dataset.model); }
  catch(error) {
    tip.innerHTML='<span class="sr-only">Interactive model unavailable. Showing the 2D diagram.</span>'+
      button('retry-model',root.dataset.mode==='3d'?'Retry 3D':'Retry model','refresh-cw','model-retry',
        'title="Interactive model unavailable. The 2D diagram is still available."');
    action('retry-model').onclick=()=>previewModel(root);
    if (retry && document.activeElement===document.body) action('retry-model').focus({preventScroll:true});
    host.setAttribute('aria-label','2D connectivity. '+errorMessage(error));
    return;
  } finally { host.removeAttribute('aria-busy'); }
  const structure=model.structure, mode=root.dataset.mode;
  const defaults={...initialView(model.source.recordKey,structure),mode};
  const view={...defaults};
  let selected='', unavailable=false;
  function sync() {
    host.setAttribute('aria-label',model.title+(view.mode==='3d'?'. Drag or use the arrow keys to rotate.':'. 2D connectivity.')+' Use plus and minus to zoom.');
    action('3d').disabled=unavailable;
    for (const option of ['2d','3d']) action(option).setAttribute('aria-pressed',String(option===view.mode));
    action('rotate').disabled=view.mode==='2d';
    tip.innerHTML=selected ? atomName(structure.atoms.find(a=>a.id===selected))+' selected' :
      (unavailable?'3D unavailable · 2D connectivity':view.mode==='3d'?icon('move-3d',17)+(matchMedia('(pointer:coarse)').matches?' Drag sideways':' Drag to rotate'):'2D connectivity');
  }
  const scene=viewer(host,structure,view,{
    onPick(id){ selected=selected===id?'':id;scene.update(selected?[selected]:[]);sync(); },
    onChange:sync,onWarning:()=>{ unavailable=true; sync(); },
  });
  const toggle=mode=>scene.change({mode,zoom:1});
  onAction(root,{
    '2d':()=>toggle('2d'),'3d':()=>toggle('3d'),
    reset:()=>{ selected=''; scene.update([]); scene.change({...defaults,mode:view.mode}); },
    rotate:()=>scene.rotate(.12,.45),
  });
  for (const name of ['2d','reset']) action(name).disabled=false;
  sync();
  if (retry && document.activeElement===document.body) host.focus({preventScroll:true});
}

export async function bindDetail(root) {
  const key=document.body.dataset.key;
  const fav=$('[data-action="favorite"]',root);
  const record={key,url:location.pathname.replace(/\.html$/,''),title:$('h1',root).textContent};
  const mark=value=>{
    fav.setAttribute('aria-pressed',String(value));
    fav.setAttribute('aria-label',value?'Remove from favorites':'Save to favorites');
    fav.innerHTML=value?icon('bookmark-check')+' Remove from favorites':icon('bookmark')+' Save to favorites';
  };
  async function refreshFavorite() {
    fav.disabled=true;
    try { mark((await listFavorites()).some(f=>f.key===key)); }
    catch { notice('Favorites are unavailable. You can still read this record and open a structure.','error'); }
    finally { fav.disabled=false; }
  }
  onAction(root,{
    favorite:async()=>{
      fav.disabled=true;
      try {
        const active=await setFavorite(record,fav.getAttribute('aria-pressed')!=='true');
        mark(active);
        notice(active?'Added to My Vault → Favorites in this browser.':'Removed from favorites.');
      } finally { fav.disabled=false; }
    },
    'export-record':async el=>{
      el.disabled=true;
      try {
        if ($('[data-model]',root)) {
          const [model,{exportOptions}]=await Promise.all([getModel(key),import('../editor/files.js')]);
          exportOptions(fromModel(model));
        } else {
          const sections=Array.from(root.querySelectorAll('h1,h2,p,.formula,.facts,.sources li')).map(el=>el.innerText);
          const addresses=Array.from(root.querySelectorAll('.sources a')).map(a=>a.href);
          download(record.title+'.txt',[...sections,...addresses,location.origin+record.url].join('\n\n'),'text/plain;charset=utf-8');
        }
      } finally { el.disabled=false; }
    }
  });
  const exportRecord=$('[data-action="export-record"]',root);
  if (exportRecord) exportRecord.disabled=false;
  window.addEventListener('pageshow',e=>{if(e.persisted) void refreshFavorite();});
  await refreshFavorite();
}

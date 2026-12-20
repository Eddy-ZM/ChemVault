import {
  listWorkspaceSummaries, getWorkspace, saveWorkspace, purgeWorkspace, listFavorites, setFavorite,
  hasLegacyData, migrateLegacy, listLegacy, exportVault,
} from '../vault/index.js';
import { exportOptions, openFile } from '../editor/files.js';
import { button, tool, esc, icon } from './html.js';
import { $, onAction, notice, dateLabel, modal, savedURL, download, errorMessage, confirmAction, fetchData, updateStatus } from './common.js';

function empty(title, message, link, href, glyph) {
  return `<div class="panel empty"><div class="symbol">${icon(glyph,27)}</div>
    <h2>${title}</h2><p>${message}</p><a class="btn primary" href="${href}">${link} ${icon('arrow-right')}</a></div>`;
}

export function workItem(row, index) {
  const {title,id,updatedAt,openedAt,method,deletedAt}=row;
  const href=deletedAt?'':savedURL(id);
  const name=esc(title), titleId='vault-title-'+index;
  const description=`aria-describedby="${titleId}"`;
  const actions=deletedAt?
    button('restore','Restore','undo-2','',description)+button('purge','Delete forever','trash-2','',description):
    `<a class="btn primary vault-open" href="${href}" aria-label="Open ${name}">Open ${icon('arrow-right')}</a>`+
    button('rename','Rename','pencil','',description)+button('export','Export','download','',`aria-label="Export ${name}"`)+
    tool('trash','Move '+title+' to trash','trash-2');
  return `<li class="vault-item" data-index="${index}">
    <div class="symbol">${icon(deletedAt?'trash-2':'box',23)}</div>
    <div class="item-name">
      ${deletedAt?`<strong id="${titleId}">${name}</strong>`:`<a id="${titleId}" href="${href}">${name}</a>`}
      <span>${esc(method)} · ${row.atomCount} atoms</span>
      ${openedAt && !deletedAt ? `<span>Opened ${dateLabel(openedAt)}</span>` : ''}
    </div>
    <time datetime="${esc(deletedAt || updatedAt)}">${deletedAt?'Trashed':'Updated'} ${dateLabel(deletedAt || updatedAt)}</time>
    <div class="actions">${actions}</div>
  </li>`;
}
function favoriteItem(row,i) {
  return `<li class="vault-item" data-index="${i}"><div class="symbol">${icon('bookmark',22)}</div>
    <div class="item-name"><a href="${esc(row.url)}">${esc(row.title)}</a><span>${esc(row.key.split(':')[0])}</span></div>
    ${tool('unfavorite','Remove '+row.title+' from favorites','bookmark-minus')}</li>`;
}

function rename(row) {
  const dlg=modal('Rename workspace',`<form>
    <label>Workspace name<input type="text" required maxlength="200" value="${esc(row.title)}" autofocus></label>
    <div class="actions end"><button type="submit" class="btn primary">Save name</button></div></form>`);
  const field=$('input',dlg);
  field.select();
  $('form',dlg).onsubmit=e=>{
    e.preventDefault();
    if (!field.value.trim()) { field.focus(); return; }
    dlg.close('rename');
  };
  return new Promise(resolve=>dlg.addEventListener('close',()=>resolve(dlg.returnValue==='rename'?field.value.trim():null),{once:true}));
}

export async function startVault(root) {
  const body=$('#vault-content'), state=$('#vault-status');
  const backup=$('[data-action="backup"]',root);
  let tab='Workspaces', groups={}, limit=35, migrationError=false, query='';
  async function refresh() {
    const [all,favorites,legacy]=await Promise.all([listWorkspaceSummaries(),listFavorites(),listLegacy()]);
    groups={Workspaces:all.filter(w=>!w.deletedAt),Favorites:favorites,Trash:all.filter(w=>w.deletedAt)};
    if (legacy.length) groups['Earlier records']=legacy;
    backup.disabled=migrationError||!Object.values(groups).some(g=>g.length);
    $('#backup-help').textContent=migrationError?'Resolve the import error to enable a full backup.':backup.disabled?
      'Save a workspace, add a favorite or import a backup to enable Export full backup.':
      'Export a single workspace from its row. A full backup also includes favorites, recovered records and trash.';
    render();
  }
  function render() {
    const rows=groups[tab];
    const tabs=Object.entries(groups).map(([key,list])=>
      `<button type="button" data-action="tab" data-name="${key}" aria-pressed="${key===tab}">${key} <span>${list.length}</span></button>`).join('');
    const emptyStates={
      Workspaces:()=>empty('Start your first workspace','Open a structure and save your measurements, annotations and notes here.','Open Workbench','/workbench','notebook-pen'),
      Favorites:()=>empty('No favorites yet','Choose Save to favorites on a molecule or knowledge page to keep a shortcut.','Explore knowledge','/knowledge','bookmark'),
      Trash:()=>empty('The trash is empty','Workspaces you move here can be restored.','Browse molecules','/molecules','trash-2'),
    };
    const intro={Workspaces:'Recently opened or updated',Favorites:'Saved references',Trash:'Items here still use storage. Permanent deletion cannot be undone.',
      'Earlier records':'Recovered from the previous site. The backup preserves the originals, including records that cannot be displayed.'};
    const item=tab==='Favorites'?favoriteItem:tab==='Earlier records'?
      row=>`<li><details><summary>${esc(row.title)}</summary><p>${esc(row.body)}</p></details></li>`:workItem;
    const filter=tab==='Workspaces' && rows.length;
    const renderItems=()=>{
      const phrase=filter?query.trim().normalize('NFKC').toLowerCase():'';
      const visible=phrase?rows.filter(row=>row.title.normalize('NFKC').toLowerCase().includes(phrase)):rows;
      const target=$('.vault-matches',body);
      // Pass the original index to rename, export and trash, even after filtering.
      target.innerHTML=visible.length?`<ul class="vault-list panel">${visible.slice(0,limit).map((row,i)=>item(row,phrase?rows.indexOf(row):i)).join('')}</ul>
        ${visible.length>limit?button('more','Show more','plus'):''}`:
        '<p role="status">No saved workspace has this name. Try a different name.</p>';
    };
    body.innerHTML=`<div class="tabs" role="group" aria-label="My Vault sections">${tabs}</div>
      ${rows.length?`<div class="vault-tools"><h2 class="list-intro">${intro[tab]}</h2>
        ${filter?`<input type="search" aria-label="Find a saved workspace by name" placeholder="Find by workspace name" autocomplete="off" maxlength="200" value="${esc(query)}">`:''}</div>
        <div class="vault-matches"></div>`:emptyStates[tab]()}`;
    if (rows.length) renderItems();
    if (filter) $('.vault-tools input',body).oninput=event=>{
      query=event.target.value;
      limit=35;
      renderItems();
    };
  }
  const rowFor=el=>groups[tab][Number(el.closest('li').dataset.index)];
  async function current(row) {
    const w=await getWorkspace(row.id);
    if (!w || w.revision!==row.revision) {
      await refresh();
      throw new Error('This workspace changed in another tab. Review the updated list and try again.');
    }
    return w;
  }
  async function mutate(row,patch,message) {
    const w=await current(row);
    await saveWorkspace({...w,...patch});
    await refresh();
    notice(message);
  }
  async function backupVault(el) {
    const ctrl=new AbortController();
    const dlg=modal('Export full backup',`<p>The file contains private notes, original files, attachments, favorites, earlier records and items in the trash. It is not encrypted.</p>
      <p role="status"></p><div class="actions end">${button('cancel','Cancel')}${button('confirm','Download backup','download','primary')}</div>`);
    dlg.addEventListener('close',()=>ctrl.abort(),{once:true});
    $('[data-action="cancel"]',dlg).onclick=()=>dlg.close();
    $('[data-action="confirm"]',dlg).onclick=async e=>{
      const btn=e.currentTarget;
      btn.disabled=true; el.disabled=true;
      updateStatus($('[role=status]',dlg),'Preparing your backup…');
      try {
        const data=await exportVault({signal:ctrl.signal});
        ctrl.signal.throwIfAborted();
        download('ChemVault-'+new Date().toISOString().slice(0,10)+'.cvault',data);
        dlg.close();
        updateStatus(state,'Full backup requested. Check Downloads and keep the .cvault file private.','success');
      } catch(error) {
        if (!ctrl.signal.aborted) updateStatus($('[role=status]',dlg),errorMessage(error),'error');
      } finally { btn.disabled=false; el.disabled=false; }
    };
  }
  const reFocus=()=>$('[data-action="tab"][aria-pressed="true"]',body)?.focus({preventScroll:true});
  onAction(root,{
    tab(el){ tab=el.dataset.name;limit=35;query='';render();reFocus(); },
    more(){ limit+=35;render();reFocus(); },
    async rename(el) {
      const row=rowFor(el);
      const title=await rename(row);
      if (title && title!==row.title) { await mutate(row,{title},'Workspace renamed.');reFocus(); }
    },
    async trash(el) { await mutate(rowFor(el),{deletedAt:new Date().toISOString()},'Moved to Trash. Restore it from My Vault.');reFocus(); },
    async restore(el) { await mutate(rowFor(el),{deletedAt:null},'Workspace restored.');reFocus(); },
    async purge(el) {
      const row=rowFor(el);
      if (!await confirmAction('Delete permanently?',`“${row.title}” and its local notes and files will be deleted from this browser. You cannot undo this.`,'Delete forever')) return;
      await purgeWorkspace(row.id,row.revision);await refresh();reFocus();notice('Workspace permanently deleted.');
    },
    async export(el){ exportOptions(await current(rowFor(el)),message=>updateStatus(state,message,'success')); },
    async unfavorite(el) { await setFavorite(rowFor(el),false);await refresh();reFocus();notice('Removed from favorites.'); },
    backup:backupVault,
    'restore-backup':()=>{
      if (state.dataset.tone==='success') updateStatus(state,'');
      openFile({backupOnly:true,onRestore:data=>{
        tab='Workspaces';
        query='';
        const count=(rows,noun)=>rows.length+' '+noun+(rows.length===1?'':'s');
        refresh().then(()=>{
          updateStatus(state,`Imported ${count(data.workspaces,'workspace')}, ${count(data.favorites,'new favorite')} and ${count(data.legacy,'earlier data set')}. Existing items were kept.`,'success');
          reFocus();
        }).catch(err=>notice(errorMessage(err),'error'));
      }});
    },
    retry:()=>location.reload(),
  });
  if (hasLegacyData()) {
    let index=[];
    try { index=await fetchData('/v1/catalog.json'); }
    catch { updateStatus(state,'Unable to match earlier favorites. Retry when online. Originals are preserved.','pending'); }
    try {
      const {imported}=await migrateLegacy(index);
      if (imported && index.length) updateStatus(state,'Earlier records were recovered. The originals have been kept.','success');
    } catch (error) {
      migrationError=true;
      updateStatus(state,errorMessage(error)+' Earlier records were left in place. Reload to retry before exporting a full backup.','error');
    }
  }
  await refresh();
  $('[data-action="restore-backup"]',root).disabled=false;
  window.addEventListener('pageshow',e=>{if(e.persisted) refresh().catch(err=>notice(errorMessage(err),'error'));});
}

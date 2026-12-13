import { getWorkspace, saveWorkspace, encodeAttachment } from '../vault/index.js';
import { checkWorkspace } from '../vault/schema.js';
import { viewer } from '../view/viewer.js';
import { initialView, elementColor } from '../view/geometry.js';
import { getModel, fromModel, linkAtoms, measurementLabel } from './workspace.js';
import { openFile, exportOptions, downloadAttachment } from './files.js';
import { editorLayout } from './layout.js';
import { $, $$, confirmAction, dismissNotice, errorMessage, failure, modal, notice, onAction, savedURL, updateStatus } from '../ui/common.js';
import { atomDetail, button, icon, esc, labelAtoms, tool } from '../ui/html.js';

function promptAnnotation(w, apply) {
  const el=modal('Annotate atoms',`<form>
    <p>${esc(labelAtoms(w.structure,w.selection))}</p>
    <label for="label-text">Annotation</label>
    <textarea autofocus id="label-text" required rows="3" maxlength="2000"></textarea>
    <div class="actions end"><button class="btn primary" type="submit">Add annotation</button></div></form>`);
  $('form',el).onsubmit=e=>{
    e.preventDefault();
    const field=$('textarea',el);
    if (!field.value.trim()) { field.focus(); return; }
    apply(linkAtoms(w,field.value));
    el.close();
  };
}

export async function startEditor(root) {
  const params=new URLSearchParams(location.search);
  const id=new URLSearchParams(location.hash.slice(1)).get('workspace') || params.get('workspace');
  let dispose = () => {};
  function open(w,replace=false) {
    checkWorkspace(w);
    dispose();
    dismissNotice();
    if (replace) history.replaceState(null,'',w.revision?savedURL(w.id):'/workbench');
    dispose=mount(root,w,open);
  }
  try {
    if (id) {
      const w=await getWorkspace(id);
      if (!w || w.deletedAt) throw new Error('This workspace is missing or in the trash. Check My Vault in the browser where you saved it.');
      open(w);
    } else {
      const key=params.get('record') || 'compound:cyclohexane';
      const model=await getModel(key,params.get('version'));
      open(fromModel(model,params.get('entry')));
      if (params.get('open')==='file') {
        history.replaceState(null,'','/workbench');
        $('[data-action="open"]',root).click();
      }
    }
  } catch(error) {
    failure(root,'Unable to open this workspace',errorMessage(error));
    const file=document.createElement('button');
    file.className='btn primary';
    file.textContent='Open local file';
    $('.actions',root).append(file);
    file.onclick=()=>openFile({onOpen:w=>open(w,true),onRestore:data=>{
      const w=data.workspaces.find(item=>!item.deletedAt);
      if (w) open(w,true);
      else location.assign('/vault');
    }});
  }
}

function mount(root, w, open) {
  const {structure:s, view}=w;
  const ctrl=new AbortController(), { signal }=ctrl;
  const small=matchMedia('(max-width: 1000px)');
  const act = name=>$('[data-action="'+name+'"]',root);
  let dirty=w.revision===0 && w.source.kind==='import';
  let version=0, saving=false, mode='select', panel='canvas', unavailable=false;
  root.innerHTML=editorLayout(w);
  const status=$('#save-state'), notes=$('#notes'), title=$('#work-title');
  const stage=$('.viewer',root);
  notes.value=w.notes;
  const atomControls=new Map($$('[data-atom]',root).map(b=>[b.dataset.atom,b]));
  const atomLabels=new Map(s.atoms.map(a=>[a.id,atomDetail(a)]));
  for (const a of s.atoms) $('i',atomControls.get(a.id)).style.background=elementColor(a.element);

  function edited() {
    version++;
    if (!dirty || saving) updateStatus(status,'Unsaved changes','pending');
    dirty=true;
  }
  function beforeLeave(event) {
    if (!dirty && !saving) return;
    event.preventDefault(); event.returnValue=true;
  }
  window.addEventListener('beforeunload',beforeLeave,{signal});
  window.addEventListener('hashchange',()=>{
    const current=new URLSearchParams(location.hash.slice(1)).get('workspace');
    if (current===w.id) return;
    if (dirty || saving) {
      history.replaceState(null,'',w.revision?savedURL(w.id):location.pathname+location.search);
      notice('Save or export your current changes before opening another workspace.','error');
    } else location.reload();
  },{signal});
  title.oninput=()=>{ w.title=title.value; edited(); };
  notes.oninput=()=>{ w.notes=notes.value; edited(); };

  function showPanel(next) {
    if (small.matches) {
      panel=next;
      root.dataset.panel=panel;
      for (const name of ['objects','inspect']) {
        $$('.mobile-panels [data-action="'+name+'"]',root).forEach(btn=>btn.setAttribute('aria-expanded',String(panel===name)));
      }
      act('canvas').setAttribute('aria-pressed',String(panel==='canvas'));
    } else if (next!=='canvas') {
      root.classList.remove('hide-'+next);
      $('.stage-actions [data-action="'+next+'"]',root)?.setAttribute('aria-expanded','true');
    }
  }
  function togglePanel(name) {
    if (small.matches) {
      showPanel(panel===name?'canvas':name);
      if (panel==='canvas') act('canvas').focus();
      return;
    }
    const hidden=root.classList.toggle('hide-'+name);
    const control=$('.stage-actions [data-action="'+name+'"]',root);
    control.setAttribute('aria-expanded',String(!hidden));
    if (hidden) control.focus();
  }
  small.addEventListener('change',()=>showPanel('canvas'),{signal});
  function syncView() {
    const flat=view.mode==='2d';
    for (const name of ['2d','3d','labels']) act(name).setAttribute('aria-pressed',String(name==='labels'?view.labels:view.mode===name));
    act('3d').disabled=unavailable || s.dimension!==3;
    for (const name of ['left','right','up','down']) act(name).disabled=flat || unavailable;
    act('measure').disabled=flat;
    if (flat && mode==='measure') setMode('select');
    $('#display-style').value=view.style;
    $('#display-style').disabled=flat || unavailable;
    $('#view-help').textContent=unavailable ? 'The original coordinates are preserved.' : flat ?
      (s.dimension===2?'2D drawing only. No 3D coordinates. Physical measurements are unavailable.':'2D connectivity only. Switch to 3D for spatial geometry and measurements.') :
      (s.layout?'Drag to rotate · select atoms here or in the atom list.':'Atom mapping unavailable. Use the 3D view or the atom list.');
  }
  const scene=viewer(stage,s,view,{
    enhanced:true,onPick:pick,onChange(){edited();syncView();},
    onWarning(msg,noCanvas){
      if (noCanvas) { unavailable=true; syncView(); }
      updateStatus($('#view-warning'),msg);
    },
  });
  function setMode(next) {
    mode=next;
    act('select').setAttribute('aria-pressed',String(mode==='select'));
    act('measure').setAttribute('aria-pressed',String(mode==='measure'));
  }
  function syncSelection() {
    const ids=w.selection;
    $('#selection-size').textContent=ids.length+' selected';
    const names=labelAtoms(s,ids);
    $('#selection').textContent=mode==='measure'? (
      (names?names+' · ':'')+(ids.length<2?'Pick two or three atoms.':'Choose Measure to record this '+(ids.length===2?'distance.':'angle.'))
    ) : names || 'No atoms selected';
    act('clear').disabled=ids.length===0;
    for (const [id,btn] of atomControls) {
      const i=ids.indexOf(id);
      btn.setAttribute('aria-pressed',String(i!==-1));
      const label=atomLabels.get(id);
      btn.setAttribute('aria-label','Select '+label+(i===-1?'':' '+(i+1)+' of '+ids.length+' in selection'));
      $('span',btn).textContent=i===-1?'':' '+(i+1);
    }
    scene.update(ids,w.annotations);
  }
  function pick(id) {
    if (w.selection.includes(id)) w.selection=w.selection.filter(a=>a!==id);
    else if (mode==='measure' && w.selection.length>=3) {
      notice('Record this angle or clear the selection first.');
      return;
    } else w.selection.push(id);
    edited();
    syncSelection();
  }
  function observations() {
    for (const name of ['measurements','annotations']) {
      const measurement=name==='measurements';
      const empty=measurement?(s.dimension===2?'No 3D coordinates available.':'Select two atoms for a distance or three for an angle. Then choose Measure.'):'Select atoms, then choose Annotate.';
      $('#'+name).innerHTML=w[name].map((row,i)=>{
        const text=measurement ? esc(measurementLabel(s,row)) :
          `<strong>${esc(labelAtoms(s,row.atomIds))}</strong> ${esc(row.text)}`;
        return `<div class="observation"><button type="button" data-action="locate" data-kind="${name}" data-index="${i}">${text}</button>
          ${tool('remove','Remove '+(measurement?'measurement ':'annotation ')+(i+1),'x',`data-kind="${name}" data-index="${i}"`)}</div>`;
      }).join('') || `<p class="small">${esc(empty)}</p>`;
    }
  }
  function files() {
    $('#attachments').innerHTML=w.attachments.map((file,i)=>`<div class="observation">
      <button type="button" data-action="download" data-index="${i}">${icon('file-down',15)} ${esc(file.name)}${i===0?' (original)':''}</button>
      ${i?tool('detach','Remove attachment '+i,'x',`data-index="${i}"`):''}</div>`).join('');
  }
  $('#attachment').onchange=async event=>{
    const field=event.target, file=field.files[0];
    if (!file) return;
    act('attach').disabled=true;
    try {
      const attachment=await encodeAttachment(file);
      if (signal.aborted) return;
      checkWorkspace({...w,attachments:[...w.attachments,attachment]});
      w.attachments.push(attachment);
      edited(); files(); notice('File attached. Save the workspace to keep it.');
    } catch (err) { notice(errorMessage(err),'error'); }
    finally { field.value=''; if (!signal.aborted) act('attach').disabled=false; }
  };
  function measureNow() {
    if (view.mode!=='3d') return;
    if (![2,3].includes(w.selection.length)) {
      setMode('measure');
      if (w.selection.length>3) { w.selection=[]; edited(); }
      syncSelection();
      showPanel('canvas');
      notice('Select two or three atoms, then choose Measure again.');
      return;
    }
    if (w.measurements.length>=500) throw new Error('Remove a measurement first. This workspace has 500.');
    const row=linkAtoms(w);
    const match=w.measurements.find(r=>r.atomIds.join(',')===row.atomIds.join(','));
    if (!match) { w.measurements.push(row); edited(); }
    observations(); setMode('select'); syncSelection();
    showPanel('inspect');
    notice(measurementLabel(s,row));
  }
  async function save() {
    if (saving) return;
    if (!title.value.trim()) { title.focus(); notice('Name this workspace before saving.','error'); return; }
    dismissNotice();
    const saveButton=act('save');
    const restoreFocus=document.activeElement===saveButton;
    saving=true; saveButton.disabled=true; act('open').disabled=true;
    const pending=version;
    updateStatus(status,'Saving…');
    try {
      const saved=await saveWorkspace(w);
      w.revision=saved.revision; w.updatedAt=saved.updatedAt;
      history.replaceState(null,'',savedURL(w.id));
      dirty=version!==pending;
      updateStatus(status,dirty?'Unsaved changes':'Saved in this browser',dirty?'pending':'success');
    } catch(err) {
      dirty=true;
      updateStatus(status,'Save failed · edits kept here','error');
      notice(errorMessage(err)+' You can download a backup from Export.','error');
    } finally {
      saving=false; saveButton.disabled=false; act('open').disabled=false;
      if (restoreFocus && document.activeElement===document.body) saveButton.focus({preventScroll:true});
    }
  }
  root.addEventListener('keydown',e=>{
    if ((e.ctrlKey||e.metaKey) && e.key.toLowerCase()==='s') { e.preventDefault(); void save(); }
  },{signal});
  $('#display-style').onchange=e=>scene.change({style:e.target.value});
  onAction(root,{
    open:async()=>{
      if (dirty && !await confirmAction('Open another file?','Opening a file will replace unsaved changes in this tab. Save or export first to keep them.','Choose file')) return;
      openFile({
        onOpen:next=>open(next,true),
        onRestore:data=>{
          const item=data.workspaces.find(r=>!r.deletedAt);
          if (item) { open(item,true); notice('Backup imported and saved in this browser.'); }
          else { notice('Backup imported. Find the restored records in My Vault.'); }
        }
      });
    },
    objects:()=>togglePanel('objects'),inspect:()=>togglePanel('inspect'),canvas:()=>showPanel('canvas'),
    '2d':()=>{scene.change({mode:'2d'});syncSelection();},
    '3d':()=>scene.change({mode:'3d'}),
    labels:()=>scene.change({labels:!view.labels}),
    in:()=>scene.zoom(1.16),out:()=>scene.zoom(1/1.16),
    left:()=>scene.rotate(0,-.25),right:()=>scene.rotate(0,.25),
    up:()=>scene.rotate(-.25,0),down:()=>scene.rotate(.25,0),
    reset:()=>scene.change({rotation:initialView(w.source.recordKey,s).rotation,zoom:1}),
    select:()=>{setMode('select');showPanel('canvas');syncSelection();stage.focus();},
    clear:()=>{w.selection=[];edited();syncSelection();},
    measure:measureNow,
    annotate:()=>{
      if (!w.selection.length) {notice('Select one or more atoms before adding an annotation.');showPanel('objects');return;}
      if (w.annotations.length>=500) throw new Error('Remove an annotation first. This workspace has 500.');
      promptAnnotation(w,row=>{
        w.annotations.push(row); edited(); observations(); syncSelection(); showPanel('inspect');
        notice('Annotation added. Save the workspace to keep it.');
      });
    },
    locate:el=>{
      const row=w[el.dataset.kind][el.dataset.index];
      w.selection=[...row.atomIds];
      if (el.dataset.kind==='measurements' && view.mode==='2d') scene.change({mode:'3d'});
      setMode('select'); edited(); syncSelection(); showPanel('canvas');stage.focus();
    },
    remove:el=>{
      w[el.dataset.kind].splice(Number(el.dataset.index),1);
      observations(); syncSelection(); edited();
      $('#'+el.dataset.kind).previousElementSibling?.querySelector('button')?.focus();
    },
    attach:()=>$('#attachment').click(),
    detach:el=>{w.attachments.splice(Number(el.dataset.index),1);files();edited();act('attach').focus();},
    download:el=>downloadAttachment(w.attachments[el.dataset.index]),
    save, export:()=>exportOptions(w),
  },signal);
  $('.atom-list',root).addEventListener('click',event=>{
    const btn=event.target.closest('button[data-atom]');
    if (btn) pick(btn.dataset.atom);
  });
  showPanel('canvas'); syncView(); syncSelection(); observations(); files(); setMode('select');
  if (dirty) updateStatus(status,'Unsaved changes','pending');
  return ()=>{ctrl.abort();scene.dispose();};
}

import { getWorkspace, saveWorkspace, encodeAttachment, rememberOpened } from '../vault/index.js';
import { checkWorkspace } from '../vault/schema.js';
import { viewer } from '../view/viewer.js';
import { initialView, elementColor } from '../view/geometry.js';
import { getModel, fromModel, linkAtoms, measurementLabel } from './workspace.js';
import { openFile, exportOptions, downloadAttachment } from './files.js';
import { editorLayout } from './layout.js';
import { findMolecule } from './finder.js';
import { loadPublicWorkspace } from './pubchem.js';
import { takePublicChoice } from '../ui/compound.js';
import { buildMolecule, readEditable, takeCreation } from '../create/client.js';
import { drawingHint, isGeneratedDrawing, isGeneratedEstimate, stereoPreview } from '../chem/generated-record.js';
import { compoundNames } from '../catalog/names.js';
import { $, $$, confirmAction, dismissNotice, errorMessage, failure, modal, notice, onAction, savedURL, updateStatus } from '../ui/common.js';
import { atomDetail, button, icon, esc, labelAtoms, tool } from '../ui/html.js';

function promptAnnotation(w, apply) {
  const el=modal('Annotate atoms',`<form>
    <p>${esc(labelAtoms(w.structure,w.selection))}</p>
    <label for="label-text">Annotation</label>
    <textarea autofocus id="label-text" required rows="3" maxlength="2000"></textarea>
    <div class="actions end"><button class="btn primary" type="submit">Add annotation</button></div></form>
    <div id="discard-annotation" hidden>
      <p>Discard this annotation? Your text has not been added yet.</p>
      <div class="actions end">${button('resume','Keep editing')}${button('discard','Discard text')}</div>
    </div>`);
  const field=$('textarea',el), discard=$('#discard-annotation',el);
  const keep=()=>{ discard.hidden=true; field.focus(); };
  function closeOrAsk() {
    if (!field.value.trim()) return el.close();
    if (!discard.hidden) return keep();
    discard.hidden=false;
    $('[data-action="resume"]',el).focus();
  }
  el.oncancel=e=>{e.preventDefault();closeOrAsk();};
  $('[data-action="close"]',el).onclick=closeOrAsk;
  $('[data-action="resume"]',el).onclick=keep;
  $('[data-action="discard"]',el).onclick=()=>el.close();
  field.oninput=()=>{discard.hidden=true;field.setCustomValidity('');};
  $('form',el).onsubmit=e=>{
    e.preventDefault();
    if (!field.value.trim()) { field.setCustomValidity('Enter an annotation.'); field.reportValidity(); return; }
    apply(linkAtoms(w,field.value));
    el.close();
  };
}

export async function startEditor(root) {
  const params=new URLSearchParams(location.search);
  const id=new URLSearchParams(location.hash.slice(1)).get('workspace') || params.get('workspace');
  let dispose = () => {};
  function open(w,replace=false,limitation) {
    checkWorkspace(w);
    dispose();
    dismissNotice();
    if (replace) {
      const record=w.source.kind==='library'?'?'+new URLSearchParams({record:w.source.recordKey,version:w.source.version}):'';
      history.replaceState(null,'',w.revision?savedURL(w.id):'/workbench'+record);
    }
    dispose=mount(root,w,open,limitation);
    // A failed recency update must never lock the user out of a saved file.
    if (w.revision) void rememberOpened(w.id).catch(() => {});
  }
  function chooseFile() {
    openFile({onOpen:w=>open(w,true),onRestore:data=>{
      const w=data.workspaces.find(item=>!item.deletedAt);
      if (w) open(w,true);
      else location.assign('/vault');
    }});
  }
  if (!id && !params.has('record') && params.get('create')==='1') {
    const initial=takeCreation();
    const {createMolecule}=await import('../create/form.js');
    createMolecule({root,open,initial});
    return;
  }
  // Enter the finder without opening an unrelated example. A deep link
  // containing a CID must not itself trigger a third-party request.
  if (!id && !params.has('record') && (params.has('find') || params.has('pubchem'))) {
    const raw=params.get('pubchem'), cid=Number(raw);
    const valid=params.getAll('pubchem').length===1 && /^[1-9]\d*$/.test(raw) && Number.isSafeInteger(cid);
    const initial=valid?'CID '+cid:(params.get('find')||'').slice(0,300);
    const granted=valid && takePublicChoice(cid);
    root.innerHTML=`<section class="panel empty">
      <h1>${valid?'PubChem CID '+cid:'Find a molecule'}</h1>
      <p role="status">${valid?'Load this public CID from PubChem. Workbench opens 3D coordinates when available, otherwise a 2D drawing.':'Find a structure by name or start from your own file.'}</p>
      <div class="actions">${valid?button('fetch','Load from PubChem','download','primary'):''}
        ${button('find','Find molecule','search',valid?'':'primary')}
        ${button('open','Open local file','folder-open')}
        ${button('cancel','Cancel','x','','hidden')}
      </div></section>`;
    const status=$('[role=status]',root),cancel=$('[data-action=cancel]',root);
    const choose=()=>findMolecule({open,initial});
    $('[data-action=open]',root).onclick=chooseFile;
    $('[data-action=find]',root).onclick=choose;
    if (valid) {
      // A cross-site link can only supply a CID. Look up its label locally,
      // never use text from a URL as the identity of a loaded structure.
      let title=granted;
      if (!title) void compoundNames().then(rows=>{
        title=rows.find(r=>(r.cid||r.publicCid)===cid)?.title;
        if (title && status.isConnected) $('h1',root).textContent=title+' · PubChem CID '+cid;
      }).catch(()=>{}); // Offline name lookup still leaves the CID available.
      const load=async()=>{
        const ctrl=new AbortController();
        const buttons=$$('button:not([data-action=cancel])',root);
        buttons.forEach(b=>b.disabled=true);
        cancel.hidden=false;
        cancel.onclick=()=>ctrl.abort();
        window.addEventListener('pagehide',()=>ctrl.abort(),{signal:ctrl.signal,once:true});
        updateStatus(status,'Loading CID '+cid+' from PubChem…');
        try {
          const next=await loadPublicWorkspace(cid,title||'',ctrl.signal);
          ctrl.signal.throwIfAborted();
          if (title) next.title=title.slice(0,200);
          open(next,true);
        } catch(error) {
          updateStatus(status,ctrl.signal.aborted?'Loading cancelled.':errorMessage(error),ctrl.signal.aborted?'':'error');
        } finally {
          ctrl.abort();
          buttons.forEach(b=>b.disabled=false);
          cancel.hidden=true;
        }
      };
      $('[data-action=fetch]',root).onclick=load;
      if (granted) await load();
    } else if (raw!==null) updateStatus(status,'Invalid PubChem CID. Search by compound name instead.','error');
    else choose();
    return;
  }
  // Opening a private file must not depend on loading a public example.
  if (!id && params.get('open')==='file') {
    root.innerHTML=`<div class="empty panel"><h1>Open a file</h1>
      <p>Open a MOL or SDF structure, or restore a .cvault backup. Files stay in this browser.</p>
      <div class="actions">${button('open','Open local file','folder-open','primary')}
        <a class="btn" href="/vault">My Vault</a><a href="/molecules">Browse molecules</a>
      </div></div>`;
    const openButton=$('[data-action="open"]',root);
    openButton.onclick=chooseFile;
    openButton.focus({preventScroll:true});
    chooseFile();
    return;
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
    }
  } catch(error) {
    failure(root,'Unable to open this workspace',errorMessage(error));
    const file=document.createElement('button');
    file.className='btn primary';
    file.textContent='Open local file';
    $('.actions',root).append(file);
    file.onclick=chooseFile;
  }
}

function mount(root, w, open, limitation) {
  const {structure:s, view}=w;
  const estimated=isGeneratedEstimate(w);
  const preview=estimated && stereoPreview(s);
  let canGenerate=false, generating=false, verifiedLabel='';
  const ctrl=new AbortController(), { signal }=ctrl;
  const small=matchMedia('(max-width: 1000px)');
  const act = name=>$('[data-action="'+name+'"]',root);
  let dirty=w.revision===0 && w.source.kind==='import';
  let version=0, saving=false, mode='select', panel='canvas', unavailable=false;
  root.innerHTML=editorLayout(w);
  const status=$('#save-state'), notes=$('#notes'), title=$('#work-title');
  const stage=$('.viewer',root);
  const feedback=$('.work-feedback',root);
  let undoRemoval;
  function inform(message,undo) {
    undoRemoval=undo;
    feedback.hidden=!message;
    $('span',feedback).textContent=message;
    act('undo').hidden=!undo;
  }
  function removeItem(kind,index) {
    const rows=w[kind];
    const [item]=rows.splice(index,1);
    const attached=kind==='attachments';
    function refreshRows() {
      if (attached) files();
      else { observations(); syncSelection(); }
      edited();
    }
    refreshRows();
    const name=attached?'Attachment':kind==='annotations'?'Annotation':'Measurement';
    inform(name+' removed.',()=>{
      const restored=rows.slice();
      restored.splice(index,0,item);
      checkWorkspace({...w,title:w.title.trim()||'Untitled', [kind]:restored});
      rows.splice(index,0,item);
      refreshRows();
      inform(name+' restored.');
      const target=attached?'download':'locate';
      $('[data-action="'+target+'"][data-index="'+index+'"]',$('#'+kind))?.focus();
    });
    act('undo').focus({preventScroll:true});
  }
  notes.value=w.notes;
  const atomControls=new Map($$('[data-atom]',root).map(b=>[b.dataset.atom,b]));
  const atomLabels=new Map(s.atoms.map(a=>[a.id,atomDetail(a)]));
  for (const a of s.atoms) $('i',atomControls.get(a.id)).style.background=elementColor(a.element);

  function edited() {
    version++;
    if (!dirty || saving || status.dataset.tone==='error') updateStatus(status,'Unsaved changes','pending');
    dirty=true;
  }
  function beforeLeave(event) {
    if (!dirty && !saving && !$('#label-text')?.value.trim()) return;
    event.preventDefault(); event.returnValue=true;
  }
  window.addEventListener('beforeunload',beforeLeave,{signal});
  window.addEventListener('hashchange',()=>{
    const current=new URLSearchParams(location.hash.slice(1)).get('workspace');
    if (current===w.id) return;
    if (dirty || saving || $('#label-text')?.value.trim()) {
      history.replaceState(null,'',w.revision?savedURL(w.id):location.pathname+location.search);
      notice('Save or export your current changes before opening another workspace.','error');
    } else location.reload();
  },{signal});
  title.oninput=()=>{ w.title=title.value; title.removeAttribute('aria-invalid'); edited(); };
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
  function selectionHelp() {
    const n=w.selection.length;
    const guide=view.mode==='2d' ? (s.dimension===2?drawingHint(limitation)||'2D drawing · no 3D coordinates to measure.':unavailable?
      '3D display unavailable. You can still annotate or export.':'Switch to 3D to measure distances and angles.') :
      n>3?n+' selected. Deselect atoms to measure 2 or 3, or annotate the group.':
      n===3?'Measure the angle (°). The second atom is the vertex.':
      n===2?'Measure the distance (Å) or select a third atom for an angle.':
      n===1?'1 selected. Pick one more for a distance or two more for an angle.':
      preview?'Edit structure to compare isomers. Select 2 atoms to measure.':
      estimated?'Local 3D estimate. Check the geometry before use. Select 2 atoms for a distance or 3 for an angle.':
      'Select 2 atoms for a distance (Å) or 3 for an angle (°). Then choose Measure.';
    const prefix=preview?'Assumed stereochemistry'+(verifiedLabel?' ('+verifiedLabel+')':'')+'. ':'';
    const text=generating?'Generating a local 3D copy…':prefix+guide;
    const hint=$('#measure-help',root);
    if (hint.textContent!==text || mode==='select' && hint.dataset.tone==='pending')
      updateStatus(hint,text,n>3 && mode==='measure'?'pending':'');
  }
  function syncView() {
    const flat=view.mode==='2d';
    for (const name of ['2d','3d','labels']) act(name).setAttribute('aria-pressed',String(name==='labels'?view.labels:view.mode===name));
    act('3d').disabled=unavailable || generating || (s.dimension!==3 && !canGenerate);
    for (const name of ['left','right','up','down']) act(name).disabled=flat || unavailable;
    act('measure').disabled=flat;
    if (flat && mode==='measure') setMode('select');
    selectionHelp();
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
    $('#selection').textContent=names || 'No atoms selected';
    selectionHelp();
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
      syncSelection();
      if (small.matches && panel==='inspect') showPanel('objects');
      updateStatus($('#measure-help',root),$('#measure-help',root).textContent,'pending');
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
    if (!title.value.trim()) {
      title.setAttribute('aria-invalid','true');
      title.focus();
      updateStatus(status,'Name this workspace to save, or export a backup.','error');
      return;
    }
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
    if (!e.isComposing && e.keyCode!==229 && !e.altKey && !e.shiftKey && (e.ctrlKey||e.metaKey) && e.key.toLowerCase()==='s') {
      e.preventDefault();
      if (!e.repeat) void save();
    }
  },{signal});
  $('#display-style').onchange=e=>scene.change({style:e.target.value});
  function canReplace() {
    if (saving) throw new Error('Wait for the current save to finish.');
    if (!dirty) return true;
    return confirmAction('Replace unsaved work?','Save or export your current changes before switching molecules to keep them.','Discard and open');
  }
  async function canOpenCopy() {
    if (saving) return false;
    if (!dirty || (!w.annotations.length && !w.measurements.length)) return true;
    if (!await confirmAction('Save the original first?',
      'Measurements and annotations refer to the original atoms. Save them with this version before opening the edited copy.',
      'Save original and continue')) return false;
    await save();
    if (dirty) throw new Error('Could not save the original. Your current workspace and draft are unchanged.');
    return true;
  }
  async function buildCopy(edit) {
    const {createMolecule}=await import('../create/form.js');
    if (signal.aborted || saving || document.querySelector('dialog[open]')) return;
    createMolecule({open,original:edit?w:null,canReplace:edit?canOpenCopy:canReplace});
  }
  async function generateCopy() {
    if (!canGenerate || generating || saving) return;
    generating=true;
    act('generate-3d').disabled=true;
    syncView(); selectionHelp();
    try {
      const {toWorkspace}=await import('../create/form.js');
      const {smiles}=await readEditable(s,signal);
      const result=await buildMolecule({smiles,name:w.title,dimension:'auto'},signal);
      if (result.structure.dimension!==3) throw new Error(result.warning || 'Could not generate a 3D copy.');
      if (signal.aborted || document.querySelector('dialog[open]') || !await canOpenCopy()) return;
      const before=version;
      const next=await toWorkspace(result,w,w.title);
      if (signal.aborted || saving || before!==version || document.querySelector('dialog[open]')) return;
      open(next,true);
    } catch (error) {
      if (!signal.aborted) inform(errorMessage(error));
    } finally {
      generating=false;
      if (!signal.aborted) {
        act('generate-3d').disabled=false;
        syncView(); selectionHelp();
      }
    }
  }
  onAction(root,{
    find:()=>findMolecule({open,canReplace}),
    'new-molecule':()=>buildCopy(false),
    'edit-copy':()=>buildCopy(true),
    'generate-3d':generateCopy,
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
    '3d':()=>s.dimension===3?scene.change({mode:'3d'}):generateCopy(),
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
        dismissNotice();
      });
    },
    locate:el=>{
      const row=w[el.dataset.kind][el.dataset.index];
      w.selection=[...row.atomIds];
      if (el.dataset.kind==='measurements' && view.mode==='2d') scene.change({mode:'3d'});
      setMode('select'); edited(); syncSelection(); showPanel('canvas');stage.focus();
    },
    remove:el=>removeItem(el.dataset.kind,Number(el.dataset.index)),
    undo:()=>undoRemoval?.(),
    'hide-feedback':()=>{inform('');act('save').focus();},
    attach:()=>$('#attachment').click(),
    detach:el=>removeItem('attachments',Number(el.dataset.index)),
    download:el=>downloadAttachment(w.attachments[el.dataset.index]),
    save, export:()=>{
      dismissNotice();
      exportOptions(w,message=>inform(message));
    },
  },signal);
  $('.atom-list',root).addEventListener('click',event=>{
    const btn=event.target.closest('button[data-atom]');
    if (btn) pick(btn.dataset.atom);
  });
  showPanel('canvas'); syncView(); syncSelection(); observations(); files(); setMode('select');
  function explainDrawing(info) {
    if (signal.aborted || (!info?.reason && !info?.unknownStereo)) return;
    limitation=info;
    const edit=act('edit-copy');
    if (info.unknownStereo && !info.reason && act('generate-3d')) {
      canGenerate=true;
      act('generate-3d').hidden=false;
      act('3d').title='Generate a 3D copy with assumed stereochemistry';
      syncView();
    }
    edit.setAttribute('aria-describedby','measure-help');
    $('.work-context',root).classList.add('geometry-notice');
    selectionHelp();
  }
  if (preview) {
    void readEditable(s,signal).then(()=>{
      if (!signal.aborted) { verifiedLabel=preview.label; selectionHelp(); }
    },()=>{ /* An unverified file must not supply a configuration label. */ });
  } else if (limitation?.reason || limitation?.unknownStereo) {
    explainDrawing(limitation);
    act('edit-copy').focus();
  } else if (!limitation && isGeneratedDrawing(w)) {
    // On reopen, recheck the supplied SMILES against the saved graph before
    // explaining a limitation. A missing worker must not block the notebook.
    void readEditable(s,signal).then(({limitation})=>explainDrawing(limitation),()=>{});
  }
  if (dirty) updateStatus(status,'Unsaved changes','pending');
  return ()=>{ctrl.abort();scene.dispose();};
}

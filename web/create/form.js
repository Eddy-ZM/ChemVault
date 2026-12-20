import { $, $$, confirmAction, errorMessage, modal, onAction, updateStatus } from '../ui/common.js';
import { button, esc, formula, icon } from '../ui/html.js';
import { previewImage, isomerChoices } from './preview.js';
import { encodeAttachment } from '../vault/attachments.js';
import { checkWorkspace } from '../vault/schema.js';
import { fromStructure } from '../editor/workspace.js';
import { drawingHint } from '../chem/generated-record.js';
import { asSmiles, buildMolecule, fromQuery, readEditable, safeLabel } from './client.js';

// The first example needs no stereochemical choice before estimating 3D.
export const exampleName='2,2-dimethylpentane';

function controls(original) {
  return `<form class="builder" autocomplete="off">
    <p class="builder-intro">${icon('lock-keyhole',16)} Structures stay on this device. Save in Workbench to keep a copy in My Vault.</p>
    <div class="builder-modes" role="group" aria-label="Structure input">
      ${button('by-name','Name','search')}${button('by-smiles','SMILES','pencil-line')}${button('by-draw','Draw','hexagon')}
    </div>
    <div class="builder-grid">
      <div class="builder-fields">
        <div data-input="name">
          <label for="chemical-name">Chemical name</label>
          <input id="chemical-name" maxlength="200" placeholder="e.g. ${exampleName}" spellcheck="false">
          <p class="small">Use an English systematic name or a known common name. A formula alone cannot distinguish isomers.</p>
          ${button('example-name','Try '+exampleName,null,'quiet')}
        </div>
        <div data-input="smiles" hidden>
          <label for="molecule-smiles">SMILES</label>
          <textarea id="molecule-smiles" class="mono" rows="3" placeholder="e.g. CC(=O)Oc1ccccc1C(=O)O" maxlength="4096" spellcheck="false" autocapitalize="off" autocorrect="off"></textarea>
          <p class="small">Enter one structure. Keep the original case, charges and stereochemistry.</p>
          ${button('example-smiles','Try ethyl acetate',null,'quiet')}
        </div>
        <div data-input="draw" hidden>
          <p class="small">Choose a bond tool and drag between atoms. Choose an element and select an atom to replace it.</p>
          <div class="sketch" role="group" aria-label="Molecule drawing area"></div>
          <p class="sketch-value mono"></p>
        </div>
        <label for="molecule-label">Workspace name <span class="small">(optional)</span></label>
        <input id="molecule-label" maxlength="200" placeholder="My molecule" spellcheck="false">
        <label for="molecule-geometry">Coordinates</label>
        <select id="molecule-geometry" aria-describedby="geometry-hint">
          <option value="auto">Estimate 3D when possible</option><option value="2d">2D drawing only</option>
        </select>
      </div>
      <div class="builder-preview">
        <h3>Structure preview</h3>
        <div class="sketch-preview"></div>
        <div class="preview-description"></div>
      </div>
    </div>
    <p class="geometry-hint" id="geometry-hint" role="status"></p>
    <p class="builder-status small" role="status" aria-live="polite"></p>
    ${original?'<p class="small copy-note">The edited copy keeps your notes and extra files. Measurements, selections and annotations belong to the previous geometry and stay with the original.</p>':''}
    <div class="actions builder-actions">
      <button class="btn primary" type="submit" aria-describedby="geometry-hint">${original?'Open edited copy':'Generate &amp; open'}${icon('arrow-right',17)}</button>
      ${button('stop','Cancel generation',null,'','hidden')}
      ${original?'':'<span class="small">Review any estimated coordinates before use.</span>'}
    </div>
  </form>`;
}

async function toWorkspace(candidate,original,customName) {
  const {structure}=candidate;
  const title=customName || candidate.name || 'Custom molecule';
  const sdf=new File([structure.sdf],'ChemVault-generated.sdf',{type:'chemical/x-mdl-sdfile'});
  const w=fromStructure(title,structure,await encodeAttachment(sdf));
  if (original) {
    w.notes=original.notes;
    w.attachments.push(...original.attachments.slice(1));
  }
  checkWorkspace(w);
  return w;
}

// Root creation uses the full page. The same form edits copies over a live
// workspace, so closing or failing to generate leaves the old model intact.
export function createMolecule({root,open,original,canReplace=()=>true,initial={},onDone}) {
  const title=original?'Edit a copy':'Create molecule';
  let host=root;
  if (host) {
    host.innerHTML=`<section class="creator"><h1>${title}</h1>${controls(original)}</section>`;
  } else {
    host=modal(title,controls(original));
    host.classList.add('creator');
  }
  const form=$('form.builder',host), chem=$('#chemical-name',form), text=$('#molecule-smiles',form);
  const label=$('#molecule-label',form), geometry=$('select',form), panel=$('.builder-preview',form);
  const status=$('.builder-status',form), preview=$('.sketch-preview',form), details=$('.preview-description',form);
  const hint=$('.geometry-hint',form);
  const sketch=$('.sketch',form), sketchText=$('.sketch-value',form), stop=$('[data-action=stop]',form);
  const life=new AbortController(), {signal}=life;
  let pending,timer,mode,latest,editor,working=false,changed=false,drawRevision=0;
  function cancel() {
    clearTimeout(timer);
    pending?.abort();
  }
  function destroySketch() {
    drawRevision++;
    if (editor && !editor.isDestroyed) editor.destroy();
    editor=null;
    sketch.replaceChildren();
  }
  function dispose() {
    cancel();
    destroySketch();
    life.abort();
  }
  if (!root) {
    const close=async()=>{
      if (working) {cancel();busy(false);message('Generation cancelled.');}
      if (!changed || await confirmAction('Discard this draft?','Your current workspace will stay open.','Discard draft')) host.close();
    };
    host.oncancel=e=>{e.preventDefault();void close();};
    $('[data-action=close]',host).onclick=close;
    host.addEventListener('close',dispose,{once:true});
  }
  window.addEventListener('beforeunload',event=>{
    if (changed) {event.preventDefault();event.returnValue=true;}
  },{signal});
  window.addEventListener('pagehide',()=>{cancel();busy(false);},{signal});
  function busy(value) {
    working=value;
    for (const el of $$('input,select,textarea,button',form)) el.disabled=value;
    sketch.inert=value;
    stop.hidden=!value;
    stop.disabled=false;
    form.setAttribute('aria-busy',String(value));
  }
  function message(s='',tone='') {
    updateStatus(status,s,tone);
  }
  function showHint() {
    hint.textContent=geometry.value==='2d'?'2D drawings have no physical scale. Measurements require 3D coordinates.':
      drawingHint(latest?.limitation,mode);
    if (latest) message(mode==='name' && !hint.textContent?'Check the proposed structure and stereochemistry before opening.':'');
  }
  function clearPreview() {
    latest=null;
    showHint();
    preview.innerHTML=icon('atom',42)+'<p>Enter a name or SMILES to see the structure.</p>';
    details.replaceChildren();
  }
  function show(candidate) {
    latest=candidate;
    showHint();
    preview.innerHTML=previewImage(candidate,'Molecular connectivity');
    details.innerHTML=`<strong>${formula(candidate.formula)}</strong>
      <span class="small">${candidate.cid?'Reference SMILES · PubChem CID '+candidate.cid:candidate.origin==='name'?'Interpreted from the name':'Generated locally'}</span>
      ${mode==='name'?button('use-smiles','Edit SMILES','pencil-line','quiet')+isomerChoices(candidate):''}`;
  }
  function drawn() {
    const mol=editor?.getMolecule();
    if (!mol?.getAllAtoms()) return '';
    if (mol.isFragment() || mol.getAllAtoms()>500) throw new Error('Use a complete molecule of up to 500 atoms.');
    try { return mol.toIsomericSmiles(); }
    catch { throw new Error('Check the drawn atoms and bonds.'); }
  }
  async function build(submit) {
    if (working || signal.aborted) return;
    cancel();
    pending=new AbortController();
    const request=pending.signal;
    const name=safeLabel(label.value);
    const dimension=submit?geometry.value:'2d';
    if (submit) busy(true);
    try {
      if (label.value.trim() && !name) throw new Error('Choose a shorter workspace name without control characters.');
      const input=mode==='name'?chem.value.trim():mode==='draw'?drawn():text.value.trim();
      if (!input) {
        if (submit) throw new Error(mode==='name'?'Enter a chemical name.':mode==='draw'?'Draw a structure first.':'Enter a SMILES string.');
        return;
      }
      message(submit?'Generating on this device…':'Building a preview…');
      // Reuse only the preview for the exact current text. Resolve a fresh
      // name on Enter if the preview debounce hasn't completed yet.
      let candidate;
      if (mode==='name' && latest?.input!==input) {
        candidate=await fromQuery(input,request,dimension,name);
      } else {
        const smiles=mode==='name'?latest.smiles:input;
        const title=name || (mode==='name'?latest.name:'Custom molecule');
        candidate={...await buildMolecule({smiles,name:title,dimension},request),name:title};
      }
      request.throwIfAborted();
      if (!submit) {
        show({...candidate,input});
        return;
      }
      const next=await toWorkspace(candidate,original,name);
      request.throwIfAborted();
      if (!await canReplace()) {message('Your current workspace is unchanged.');return;}
      request.throwIfAborted();
      if (!root && !host.open) return;
      changed=false;
      if (!root) host.close();
      dispose();
      onDone?.();
      open(next,true,candidate.limitation);
      // The form may have been scrolled to its last field. Keep the title
      // and controls visible, with room for the model on short screens.
      const workspace=$('#main');
      if (document.activeElement===document.body) workspace.focus({preventScroll:true});
      const viewer=$('.stage .viewer',workspace);
      if (viewer && viewer.getBoundingClientRect().bottom+scrollY>innerHeight) workspace.scrollIntoView();
      else window.scrollTo(0,0);
    } catch(error) {
      if (!request.aborted) {
        clearPreview();
        message(errorMessage(error),'error');
      }
    } finally {
      if (!signal.aborted && !request.aborted && submit) busy(false);
    }
  }
  function schedule(delay=360) {
    cancel();
    clearPreview();
    message();
    if (mode!=='draw') timer=setTimeout(()=>void build(false),delay);
  }
  async function startSketch(initialStructure) {
    const revision=++drawRevision;
    try {
      message('Loading the drawing tools…');
      const {CanvasEditor,Molecule}=await import('openchemlib');
      if (signal.aborted || revision!==drawRevision) return;
      editor=new CanvasEditor(sketch,{initialMode:'molecule',initialFragment:false});
      if (initialStructure) editor.setMolecule(Molecule.fromMolfile(initialStructure.mol));
      const refresh=event=>{
        if (event?.type && event.type!=='molecule') return;
        if (event?.isUserEvent) changed=true;
        try {
          sketchText.textContent=drawn();
          message();
        } catch (error) {message(errorMessage(error),'error');}
      };
      editor.setOnChangeListener(refresh);
      refresh();
    } catch {
      message('The drawing tools could not start. Try the SMILES field or reload.','error');
    }
  }
  async function changeMode(next) {
    if (working || mode===next) return;
    let source=latest?.structure;
    if (mode==='draw') {
      if (editor) text.value=drawn();
      destroySketch();
    } else if (mode==='name' && next!=='name') {
      if (!label.value.trim()) label.value=safeLabel(chem.value);
      if (latest) text.value=latest.smiles;
    }
    if (next==='draw' && !source && text.value.trim()) {
      // Never silently drop an unvalidated SMILES when switching to drawing.
      cancel();
      pending=new AbortController();
      const task=pending.signal;
      try {
        message('Preparing the drawing…');
        const candidate=await buildMolecule({smiles:text.value.trim(),dimension:'2d'},task);
        if (task.aborted) return;
        source=candidate.structure;
      } catch (error) {
        if (task.aborted) return;
        message(errorMessage(error)+' Clear the SMILES field to start a new drawing.','error');
        return;
      }
    }
    mode=next;
    form.dataset.mode=mode;
    for (const field of $$('[data-input]',form)) field.hidden=field.dataset.input!==mode;
    for (const button of $$('[data-action^="by-"]',form)) button.setAttribute('aria-pressed',String(button.dataset.action==='by-'+mode));
    panel.hidden=mode==='draw';
    schedule(0);
    if (mode==='draw') await startSketch(source);
    else (mode==='name'?chem:text).focus({preventScroll:true});
  }
  stop.onclick=()=>{cancel();busy(false);message('Generation cancelled. Your input is unchanged.');};
  form.onsubmit=event=>{event.preventDefault();void build(true);};
  geometry.onchange=showHint;
  form.oninput=event=>{
    changed=true;
    if (event.target===chem || event.target===text) schedule();
  };
  function example(field,value) {
    field.value=value;
    changed=true;
    field.focus();
    schedule(0);
  }
  onAction(form,{
    'by-name':()=>changeMode('name'),
    'by-smiles':()=>changeMode('smiles'),
    'by-draw':()=>changeMode('draw'),
    'use-smiles':()=>changeMode('smiles'),
    isomer:btn=>{
      const choice=latest?.isomers?.[Number(btn.dataset.index)];
      if (choice) example(chem,choice.name);
    },
    'example-name':()=>example(chem,exampleName),
    'example-smiles':()=>example(text,'CCOC(=O)C'),
  },signal);
  async function begin() {
    const name=safeLabel(initial.name);
    if (initial.method && !original) {
      label.value=name;
      text.value=initial.smiles||'';
      await changeMode(initial.method);
      return;
    }
    text.value=initial.smiles||asSmiles(name);
    if (text.value && !asSmiles(name)) label.value=name;
    else if (!text.value) chem.value=name;
    if (original) {
      label.value=original.title;
      await changeMode('smiles');
      cancel();
      pending=new AbortController();
      const request=pending.signal;
      busy(true);
      message('Reading the original structure…');
      try {
        const editable=await readEditable(original.structure,request);
        if (request.aborted) return;
        text.value=editable.smiles;
        schedule(0);
      } catch (error) {
        if (!request.aborted) message(errorMessage(error)+' You can enter a new structure.','error');
      } finally {
        if (!signal.aborted) {
          busy(false);
          // Reading the original temporarily disables the focused field.
          if (document.activeElement===document.body || document.activeElement===host) text.focus();
        }
      }
      return;
    }
    await changeMode(text.value?'smiles':'name');
    if (initial.generate && (text.value || chem.value)) await build(true);
  }
  void begin();
}

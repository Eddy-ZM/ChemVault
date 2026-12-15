import { parseFile, readStructure, exportStructure } from '../chem/index.js';
import { encodeAttachment, importBackup, exportWorkspace, decodeAttachment } from '../vault/index.js';
import { modal, $, download, errorMessage, updateStatus, onAction, notice } from '../ui/common.js';
import { button, esc, icon } from '../ui/html.js';
import { molecularTools, products } from '../../design/products.mjs';
import { fromStructure } from './workspace.js';

function studioLink() {
  const {site,path,name}=molecularTools.studio;
  const upload=path+'?mode=upload';
  return `<a href="${esc(products[site].origin+upload)}" data-cv-link="${site}" data-cv-path="${esc(upload)}"
    target="_blank" rel="noopener noreferrer">Open ${esc(name)} ${icon('arrow-up-right',15)}<span class="sr-only"> (new tab)</span></a>`;
}

export function exportOptions(workspace,report=notice) {
  const extra=workspace.attachments.length-1;
  // Keep the draft untouched. A blank name in the editor must not prevent rescue.
  const copy=workspace.title.trim()?workspace:{...workspace,title:workspace.structure.title.trim()||'Untitled workspace'};
  const {dimension,unit}=workspace.structure;
  const geometry=dimension===3?`3D coordinates (${esc(unit)})`:'2D coordinates (no distance unit)';
  const el=modal('Export workspace',`
    <p>This backup includes your view, notes, selections, measurements, annotations, sources and the original file${extra?' plus '+extra+' attachment'+(extra===1?'':'s'):''}.</p>
    <p class="small">${copy!==workspace?'The backup will use “'+esc(copy.title)+'”. ':''}Keep the file private. It is unencrypted. Open it in Workbench on the other device.</p>
    ${button('workspace','Download workspace (.cvault)','download','primary full')}
    <hr><h3>Structure only</h3>
    <p>Both files keep the selected record’s ${geometry} and bonds. SDF also keeps its data fields. Neither carries workspace notes, labels, measurements, selections or source links.</p>
    <div class="actions">${button('mol','Download MOL','file-down')}${button('sdf','Download SDF','file-down')}</div>
    <div class="structure-next">
      <p role="status" class="small">Download a structure, then find it in your browser’s Downloads.</p>
      <p>${studioLink()}, select <strong>Choose File</strong> and then <strong>Load File</strong>. The link opens a new tab without sending your file.</p>
    </div>
    <p role="alert" class="error"></p>`);
  const base=copy.title.trim().slice(0,90);
  const finish=(ext,data)=>{
    const name=base+'.'+ext;
    download(name,data);
    if (ext==='cvault') {
      el.close();
      report('Backup requested. Check Downloads for '+name+' and open it in Workbench to restore.');
    } else {
      const status=$('.structure-next [role=status]',el);
      status.textContent='Download requested for '+name+'. Select that file from Downloads in Molecule Studio.';
      status.scrollIntoView({block:'nearest'});
    }
  };
  for (const format of ['workspace','mol','sdf']) {
    $('[data-action="'+format+'"]',el).onclick=()=>{
      $('[role=alert]',el).textContent='';
      try {
        if (format==='workspace') finish('cvault',exportWorkspace(copy));
        else finish(format,exportStructure(workspace.structure,format));
      } catch (error) { $('[role=alert]',el).textContent=errorMessage(error); }
    };
  }
}

export function openFile({ backupOnly=false, onOpen, onRestore }) {
  const el=modal(backupOnly?'Import backup':'Open a file',`
    <p>${backupOnly?'Restore a workspace or a full vault backup in this browser.':'A .cvault backup restores saved work. MOL or SDF starts a new workspace from the structure. Files open locally.'}</p>
    <label class="file-field">${icon('file-up',26)}<strong>${backupOnly?'ChemVault backup':'MOL, SDF or ChemVault backup'}</strong>
    <input type="file" id="local-file" accept="${backupOnly?'.cvault':'.mol,.sdf,.cvault'}" /></label>
    <p class="small">${backupOnly?'':'V2000 · 2 MiB · up to 100 records and 500 atoms per record. '}Backups up to 64 MiB. Existing workspaces are kept. A matching workspace is restored as a separate copy.</p>
    ${backupOnly?'':`<p class="small">Have an XYZ, PDB or CIF file? ${studioLink()} to view it. Choose the file there.</p>`}
    <div id="choose-record"></div>
    <p role="status" class="small">Choose a file to continue.</p>
    <p class="small"><a href="/help#${backupOnly?'backup':'files'}" target="_blank" rel="noopener">File limits and recovery help (new tab)</a></p>
    <div class="actions end">${button('cancel','Cancel')}${button('read',backupOnly?'Import backup':'Open file','folder-open','primary','disabled')}</div>`);
  const input=$('#local-file',el), status=$('[role=status]',el), read=$('[data-action="read"]',el);
  const choice=$('#choose-record',el);
  const ctrl=new AbortController();
  const signal=ctrl.signal;
  el.addEventListener('close',()=>ctrl.abort(),{once:true});
  const setBusy=(busy)=>{
    input.disabled=busy;
    read.disabled=busy || !input.files?.length;
    if ($('select',choice)) $('select',choice).disabled=busy;
    el.setAttribute('aria-busy',String(busy));
  };
  input.onchange=()=>{
    choice.replaceChildren();
    read.textContent=backupOnly?'Import backup':'Open file';
    updateStatus(status,input.files?.length?'Ready to check '+input.files[0].name+'.':'Choose a file to continue.');
    setBusy(false);
  };
  onAction(el,{
    cancel:()=>el.close(),
    async read(){
      const file=input.files?.[0];
      if (!file) return;
      setBusy(true);
      updateStatus(status,'Reading and checking the file…');
      try {
        let result;
        if (/\.cvault$/i.test(file.name)) {
          result=await importBackup(file,{signal});
          el.close();
          onRestore(result);
          return;
        }
        if (backupOnly) throw new Error('Choose a .cvault backup.');
        let select=$('select',choice);
        if (!select) {
          const {records}=await parseFile(file,{signal});
          if (records.length>1) {
            choice.innerHTML=`<label>${records.length} records found
              <select aria-label="Choose a record">${records.map(row=>`<option value="${row.index}">${row.index+1} · ${esc(row.title)}</option>`).join('')}</select></label>`;
            $('select',choice).focus();
            read.textContent='Open selected record';
            updateStatus(status,'One record will open. The workspace keeps the full original file.');
            return;
          }
        }
        const structure=await readStructure(file,Number(select?.value||0),{signal});
        const attachment=await encodeAttachment(file);
        signal.throwIfAborted();
        result=fromStructure(structure.title,structure,attachment);
        el.close();
        onOpen(result);
      } catch (err) {
        if (!signal.aborted) {
          updateStatus(status,errorMessage(err)+' No changes were made. Choose another file or retry.','error');
          status.scrollIntoView({block:'nearest'});
        }
      } finally { setBusy(false); }
    }
  },signal);
  return el;
}

export function downloadAttachment(attachment) {
  download(attachment.name,decodeAttachment(attachment));
}

import { parseFile, readStructure, exportStructure } from '../chem/index.js';
import { encodeAttachment, importBackup, exportWorkspace, decodeAttachment } from '../vault/index.js';
import { modal, $, download, errorMessage, updateStatus, onAction, notice } from '../ui/common.js';
import { button, esc, icon } from '../ui/html.js';
import { fromStructure } from './workspace.js';

export function exportOptions(workspace) {
  const extra=workspace.attachments.length-1;
  const el=modal('Export workspace',`
    <p>This backup includes your view, notes, selections, measurements, annotations, sources and the original file${extra?' plus '+extra+' attachment'+(extra===1?'':'s'):''}.</p>
    ${button('workspace','Download workspace (.cvault)','download','primary full')}
    <hr><h3>Structure only</h3>
    <p>Only the selected record and source coordinates are included. SDF preserves record fields. Neither format carries your workspace edits.</p>
    <div class="actions">${button('mol','Download MOL','file-down')}${button('sdf','Download SDF','file-down')}</div>
    <p role="alert" class="error"></p>`);
  const base=workspace.title.trim().slice(0,90)||'ChemVault';
  const finish=(ext,data)=>{
    download(base+'.'+ext,data);
    el.close();
    notice('Download requested. Keep the file somewhere safe.');
  };
  for (const format of ['workspace','mol','sdf']) {
    $('[data-action="'+format+'"]',el).onclick=()=>{
      try {
        if (format==='workspace') finish('cvault',exportWorkspace(workspace));
        else finish(format,exportStructure(workspace.structure,format));
      } catch (error) { $('[role=alert]',el).textContent=errorMessage(error); }
    };
  }
}

export function openFile({ backupOnly=false, onOpen, onRestore }) {
  const el=modal(backupOnly?'Import backup':'Open a file',`
    <p>Files stay in this browser. ${backupOnly?'Choose a workspace or full vault backup.':'Choose a structure or a ChemVault backup.'}</p>
    <label class="file-field">${icon('file-up',26)}<strong>${backupOnly?'ChemVault backup':'MOL, SDF or ChemVault backup'}</strong>
    <input type="file" id="local-file" accept="${backupOnly?'.cvault':'.mol,.sdf,.cvault'}" /></label>
    <p class="small">${backupOnly?'':'V2000 · 2 MiB · up to 100 records and 500 atoms per record. '}Backups up to 64 MiB. Existing workspaces are kept.</p>
    <div id="choose-record"></div>
    <p role="status" class="small"></p>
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
    updateStatus(status,'');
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
        if (!signal.aborted) updateStatus(status,errorMessage(err),'error');
      } finally { setBusy(false); }
    }
  },signal);
  return el;
}

export function downloadAttachment(attachment) {
  download(attachment.name,decodeAttachment(attachment));
}

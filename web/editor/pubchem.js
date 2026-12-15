import { LIMITS, readStructure } from '../chem/index.js';
import { encodeAttachment } from '../vault/attachments.js';
import { fromStructure } from './workspace.js';

const validCID=cid=>Number.isSafeInteger(cid) && cid>0;

async function downloadRecord(cid,dimension,signal) {
  const url='https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/cid/'+cid+'/SDF?record_type='+dimension+'d';
  const response=await fetch(url,{signal,credentials:'omit',referrerPolicy:'no-referrer',redirect:'error'});
  if (response.status===404) return null;
  if ([429,503].includes(response.status)) throw new Error('PubChem is busy. Wait a few seconds and try again.');
  if (!response.ok || !response.body) throw new Error('PubChem could not supply the file. Retry or choose another compound.');
  const reader=response.body.getReader();
  const chunks=[];
  let length=0;
  for (;;) {
    const {done,value}=await reader.read();
    if (done) break;
    length+=value.byteLength;
    if (length>LIMITS.bytes) {
      await reader.cancel();
      throw new Error('This structure exceeds the 2 MiB file limit.');
    }
    chunks.push(value);
  }
  const file=new File(chunks,'PubChem-CID-'+cid+'.sdf',{type:'chemical/x-mdl-sdfile'});
  const text=await file.text();
  const ids=[...text.matchAll(/^>[^\n]*<PUBCHEM_COMPOUND_CID>[ \t]*\r?\n(\d+)[ \t]*\r?$/gm)];
  if (ids.length!==1 || ids[0][1]!==String(cid) || text.split(/\r?\n/,1)[0].trim()!==String(cid) ||
      (text.match(/^\$\$\$\$[ \t]*\r?$/gm)||[]).length!==1) {
    throw new Error('The returned record does not match CID '+cid+'. Nothing was opened.');
  }
  return file;
}

export async function loadPublicWorkspace(cid,title,signal) {
  if (!validCID(cid)) throw new Error('Enter a valid PubChem CID.');
  signal.throwIfAborted();
  const timeout=AbortSignal.any([signal,AbortSignal.timeout(16000)]);
  let file;
  try {
    file=await downloadRecord(cid,3,timeout) || await downloadRecord(cid,2,timeout);
  } catch(error) {
    signal.throwIfAborted();
    if (timeout.aborted) throw new Error('PubChem timed out. Check the connection and retry.');
    if (error instanceof TypeError) throw new Error('Cannot reach PubChem. Reconnect and retry, or open a local file.');
    throw error;
  }
  if (!file) throw new Error('PubChem has no structure for this CID. Check the number or try another name.');
  const structure=await readStructure(file,0,{signal});
  const attachment=await encodeAttachment(file);
  signal.throwIfAborted();
  return fromStructure(title?.trim().slice(0,200)||'PubChem CID '+cid,structure,attachment);
}

// Imported SDFs retain their unmodified bytes and the existing backup format.
// Read CID metadata only for explicitly named PubChem files, never a private title.
export function publicCID(workspace) {
  const {source,structure,attachments}=workspace;
  const cid=Number(structure.title);
  if (!validCID(cid) || structure.title!==String(cid)) return null;
  if (source.kind==='library') return cid;
  if (attachments[0]?.name!=='PubChem-CID-'+cid+'.sdf') return null;
  const match=/^>[^\n]*<PUBCHEM_COMPOUND_CID>[ \t]*\r?\n(\d+)[ \t]*\r?$/m.exec(structure.sdf);
  return match?.[1]===String(cid)?cid:null;
}

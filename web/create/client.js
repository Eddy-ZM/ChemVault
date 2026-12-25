import { workerURL } from '../worker-url.js';
import { stereoPreview, suppliedSmiles } from '../chem/generated-record.js';

export const safeLabel = text => typeof text==='string' && text.length<=200 &&
  !/[\x00-\x1f\x7f\u2028-\u202e\u2066-\u2069]/.test(text) ? text.trim() : '';

function task(kind,params,signal) {
  signal?.throwIfAborted();
  return new Promise((resolve,reject)=>{
    let worker,timer;
    function finish(error,result) {
      clearTimeout(timer);
      signal?.removeEventListener('abort',abort);
      worker?.terminate();
      if (error) reject(error);
      else resolve(result);
    }
    const abort=()=>finish(new DOMException('Generation cancelled.','AbortError'));
    const unavailable=()=>finish(new Error('The local chemistry tool could not start. Check the connection and retry.'));
    try {
      worker=new Worker(workerURL(kind),{type:'module'});
      signal?.addEventListener('abort',abort,{once:true});
      worker.onerror=e=>{e.preventDefault();unavailable();};
      worker.onmessageerror=unavailable;
      worker.onmessage=({data})=>{
        if (data?.error) finish(new Error(data.error));
        else if (data?.result) finish(null,data.result);
        else unavailable();
      };
      timer=setTimeout(()=>finish(new Error(kind==='names'?
        'The name parser timed out. Try again or enter SMILES.':
        'Generation timed out. Try a smaller molecule or choose 2D only.')),kind==='names'?30000:20000);
      worker.postMessage(params);
    } catch { unavailable(); }
  });
}

export const lookupName=(name,signal)=>task('names',{name},signal);
export const buildMolecule=(params,signal)=>task('create',params,signal);
export function readEditable(structure,signal) {
  return task('create',{mol:structure.mol,smiles:suppliedSmiles(structure),stereo:stereoPreview(structure)},signal);
}

// Only unmistakably structural syntax is inferred. Short labels such as NO
// and CO must never silently become single bonds in a search.
export function asSmiles(value) {
  const explicit=/^smiles\s*[:：]\s*(.+)$/i.exec(value);
  if (explicit) return explicit[1];
  const tokens=value.match(/Cl|Br|[BCNOPSFIbcnops]|\[[^\[\]\s]{1,16}\]|%\d\d|\d|[.()=#:\/\\-]/g);
  if (!tokens || tokens.join('')!==value || !/^[A-Za-z\[]/.test(value)) return '';
  if (value.includes('[') || /[=#/\\:.-](?=[A-Za-z])/.test(value)) return value;
  if (value.endsWith('-') || /^[A-Za-z]+-\d+$/.test(value)) return '';
  // A repeated subscript in a formula (N2O2) is not a ring closure.
  const rings=new Map();
  let atoms=0;
  for (const token of tokens) {
    if (/^[A-Za-z]/.test(token)) atoms++;
    else if (/^[%\d]/.test(token)) {
      const start=rings.get(token);
      if (start===undefined) rings.set(token,atoms);
      else if (atoms-start<2) return '';
      else rings.delete(token);
    }
  }
  return !rings.size && /[(\d]/.test(value) ? value : '';
}
// CCO could be a project label, and CO could be a formula. Only use a
// plain atom sequence as connectivity when the user chooses SMILES.
export function simpleSmiles(value) {
  return /^(?:Cl|Br|[BCNOPSFI])+$/.test(value) ? value : '';
}
export function creationInput(term,method) {
  const q=term.trim();
  const smiles=asSmiles(q) || (method==='smiles' ? simpleSmiles(q) : '');
  return {name:smiles?'':safeLabel(q),smiles,method};
}
export async function fromQuery(term,signal,dimension='auto',label='',stereoIndex) {
  const smiles=asSmiles(term);
  const seed=smiles ? {smiles,origin:'smiles'} : await lookupName(term,signal);
  const name=smiles?'Custom molecule':term;
  const result=await buildMolecule({smiles:seed.smiles,name:label||name,dimension,stereoIndex},signal);
  return {...result,name,origin:seed.origin,cid:seed.cid,isomers:seed.isomers};
}

// A same-tab click carries an expiring draft, never the structure in a URL.
// If storage is blocked the destination still offers all three input methods.
const handoff='chemvault:pending-creation';
export function launchCreator({name='',smiles='',generate=false,method,stereoIndex}={}) {
  let target='/workbench?create=1';
  try {
    const id=crypto.randomUUID();
    sessionStorage.setItem(handoff,JSON.stringify({id,at:Date.now(),name:safeLabel(name),smiles,generate,method,stereoIndex}));
    target+='#draft='+id;
  } catch { /* Open a blank form without persisting data. */ }
  location.assign(target);
}
export function takeCreation() {
  const hash=new URLSearchParams(location.hash.slice(1));
  history.replaceState(null,'','/workbench?create=1');
  const name=safeLabel(hash.get('name'));
  if (name) return {name,generate:true};
  try {
    const raw=sessionStorage.getItem(handoff);
    sessionStorage.removeItem(handoff);
    const data=JSON.parse(raw);
    const age=Date.now()-data?.at;
    if (data?.id===hash.get('draft') && age>=0 && age<60000 && typeof data.smiles==='string' &&
        data.smiles.length<=4096) return {name:safeLabel(data.name),smiles:data.smiles,generate:data.generate===true,
          method:['smiles','draw'].includes(data.method)?data.method:undefined,
          stereoIndex:Number.isSafeInteger(data.stereoIndex) && data.stereoIndex>=0?data.stereoIndex:undefined};
  } catch { /* No current draft. */ }
  return {};
}

// Only called by the explicit lookup button on a public search page.
const cache = new Map();
let nextRequest=0;
export async function lookupPublicName(term, signal) {
  const key=term.trim();
  if (!key || key.length>120 || /[\\/\u0000-\u001f]/.test(key) || /^\.{1,2}$/.test(key)) {
    throw new Error('Enter a compound name or numeric CID of up to 120 characters.');
  }
  signal.throwIfAborted();
  const now=Date.now(), cached=cache.get(key);
  if (cached && cached.until>now) return cached.rows;
  if (now<nextRequest) throw new Error('PubChem requests are paused. Please wait a moment and retry.');
  nextRequest=now+800;
  const cid=key.match(/^(?:CID\s*)?(\d+)$/i);
  const path=cid?'cid/'+cid[1]:'name/'+encodeURIComponent(key);
  let response;
  try {
    response=await fetch('https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/'+path+'/property/Title,MolecularFormula,InChIKey/JSON',{
      signal:AbortSignal.any([signal,AbortSignal.timeout(8000)]),credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',
    });
  } catch (err) {
    signal.throwIfAborted();
    throw new Error(err.name==='TimeoutError'?'PubChem timed out. Retry the lookup.':'PubChem is unavailable. Your local results are unchanged.');
  }
  if (response.status===404) return [];
  if ([429,503].includes(response.status)) {
    nextRequest=Date.now()+Math.max(5000,Math.min(120000,(Number(response.headers.get('Retry-After'))||5)*1000));
    throw new Error('PubChem is busy. Wait a few seconds before trying again.');
  }
  if (!response.ok) throw new Error('PubChem could not complete the lookup. Retry later.');
  const list=(await response.json().catch(()=>null))?.PropertyTable?.Properties;
  if (!Array.isArray(list) || list.some(r=>!Number.isSafeInteger(r?.CID) || r.CID<=0 ||
    typeof r.Title!=='string'||typeof r.MolecularFormula!=='string'||typeof r.InChIKey!=='string')) {
    throw new Error('The PubChem response was incomplete. Retry the lookup later.');
  }
  const rows=list.slice(0,10).map(r=>({cid:r.CID,title:r.Title,formula:r.MolecularFormula,key:r.InChIKey}));
  if (cache.size>=12) cache.delete(cache.keys().next().value);
  cache.set(key,{rows,until:Date.now()+300000});
  return rows;
}

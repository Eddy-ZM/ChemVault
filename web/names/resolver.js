import names from '../catalog/compound-names.json' with { type: 'json' };
import templates from '../create/public-smiles.json' with { type: 'json' };

// Exact public names only. A formula, loose keyword or partial title is not
// enough to choose a structure. Keep optical signs and stereochemical locants.
const key = q => q.normalize('NFKC').replace(/[‐‑‒–—−]/g,'-').trim().replace(/\s+/g,' ').toLowerCase();
const index=new Map();
function register(cid,smiles,labels) {
  for (const label of [...labels,String(cid),'CID '+cid,'PubChem CID '+cid]) {
    const id=key(label);
    if (index.has(id) && index.get(id)?.cid!==cid) index.set(id,null);
    else index.set(id,{cid,smiles});
  }
}
for (const {cid,name,aliases} of names) register(cid,templates.byCid[cid],[name,...aliases]);
for (const {cid,smiles,names} of templates.additional) register(cid,smiles,names);

export const validName = name => typeof name==='string' && name.length<=200 &&
  !/[\x00-\x1f\x7f\u2028-\u202e\u2066-\u2069]/.test(name);
export function publicTemplate(name) {
  const k=key(name);
  if (index.has(k) && !index.get(k)) throw new Error('More than one structure has this name. Use a specific name or SMILES.');
  return index.get(k);
}

export async function resolveName(text,parse) {
  const name=text.trim();
  if (!name || !validName(name)) throw new Error('Enter one chemical name of up to 200 characters.');
  const hit=publicTemplate(name);
  if (hit) {
    const pair=['(R)-','(S)-'].map(prefix=>prefix+name)
      .map(label=>({name:label,...index.get(key(label))}));
    const isomers=pair.every(r=>r.cid && r.cid!==hit.cid) && pair[0].cid!==pair[1].cid ? pair : [];
    return {...hit,origin:'template',isomers};
  }
  // The name engine defaults some unlocanted terminal groups to position 1.
  // Ask for a locant where the straight chain also allows other positions.
  if (/^(?:prop|but|pent|hex|hept|oct|non|dec|undec|dodec)an(?:ol|amine|thiol)$/i.test(name)) {
    throw new Error('Give the position of the functional group, for example propan-1-ol or propan-2-ol.');
  }
  // Do not turn e.g. CO, NO, C2H6O, a CAS number or an arbitrary label into a
  // guessed isomer. SMILES are accepted separately with their original case.
  if (/^(?:[A-Z][a-z]?\d*)+$/.test(name.normalize('NFKC')) || !/[a-z]{2}/i.test(name)) {
    throw new Error('A formula or label alone cannot choose a structure. Draw it or enter SMILES.');
  }
  try {
    const smiles=await parse(name);
    if (typeof smiles==='string' && smiles && smiles.length<=4096) return {smiles,origin:'name'};
  } catch (err) {
    if (err?.kind==='load') throw new Error('The local name parser could not load. Retry, draw the molecule or enter SMILES.');
    if (err?.kind==='warning') throw new Error('This name is ambiguous. Specify the isomer or enter SMILES.');
  }
  throw new Error('Could not resolve this name. Keep it as a label and draw the structure or enter SMILES.');
}

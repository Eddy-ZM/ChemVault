import names from './compound-names.json' with { type: 'json' };

// Only explicit mappings may connect a catalogue entry with a public identity.
// Search terms, formula matches and synthetic series never mint model bindings.
export function attachCompoundNames(records, models) {
  const byKey = new Map(records.map(row => [row.key, row]));
  const seen = new Set();
  for (const {cid, name, aliases, record} of names) {
    if (!Number.isSafeInteger(cid) || cid < 1 || seen.has(cid) || !name?.trim() ||
        !Array.isArray(aliases) || aliases.some(x => typeof x !== 'string' || !x.trim())) {
      throw new Error('Invalid compound name mapping for CID ' + cid);
    }
    seen.add(cid);
    if (!record) continue;
    const row = byKey.get(record);
    if (row?.type !== 'compound' || row.generated || row.lookup ||
        (row.hasStructure && row.identity?.CID !== cid)) {
      throw new Error('Mismatched compound identity for ' + record);
    }
    row.lookup = {cid, names:[name, ...aliases]};
    if (row.hasStructure) row.lookup.version = models.get(record).source.version;
  }
  for (const key of models.keys()) {
    if (!byKey.get(key)?.lookup) throw new Error('Missing searchable model ' + key);
  }
  // The two legacy pages have distinct catalogue keys. Keep both pages, but
  // send edits to the existing canonical structure with the same registry ID.
  for (const [old, current, cas, cid] of [
    ['dmf','dimethylformamide','68-12-2',6228], ['dmso','dimethyl-sulfoxide','67-68-5',679]
  ]) {
    const row = byKey.get('compound:' + old);
    const target = byKey.get('compound:' + current);
    if (!row?.identifiers.includes(cas) || target?.identity?.CID !== cid ||
        !target.hasStructure || row.formula !== target.formula) throw new Error('Unmatched legacy identity ' + old);
    row.lookup = {...target.lookup, record:target.key, names:[]};
  }
}

export function compoundIndex(index) {
  // Compact, public-only index for the local finder. Extra names are CID
  // shortcuts, never fabricated catalogue records or offline structures.
  const rows = index.filter(r => r.type === 'compound' && (r.cid || r.publicCid) && !r.modelKey)
    .map(({key,id,title,type,typeLabel,formula,aliases,identifiers,smiles,cid,publicCid,hasStructure,version}) =>
      ({key,id,title,type,typeLabel,formula,aliases,identifiers,smiles,cid,publicCid,hasStructure,version}));
  for (const {cid,name,aliases,record} of names) {
    if (!record) rows.push({key:'pubchem:' + cid, type:'compound', typeLabel:'PubChem',
      title:name, aliases, publicCid:cid, identifiers:[String(cid)], publicOnly:true});
  }
  return rows;
}

import fs from 'node:fs';
import { Molecule } from 'openchemlib';
import { parseStructure } from '../chem/parse.js';
import { chair } from './guide.js';
import { attachCompoundNames } from '../catalog/compound-index.mjs';

const dir = new URL('./structures/', import.meta.url);
const identities = JSON.parse(fs.readFileSync(new URL('identities.json', dir)));
const additions = {
  cyclohexane: { topic: 'Cycloalkanes', aliases: ['环己烷'], summary: 'A saturated ring with six carbon atoms. Explore its chair geometry and the two positions of its hydrogen atoms.' },
  water: { topic: 'Molecular geometry', aliases: ['Oxidane', '水'], summary: 'A bent, three-atom molecule. Select H–O–H to measure the angle in the supplied model.' },
};

export async function buildLibrary(migrated) {
  const records = migrated.map(row => row.type==='compound' && !row.generated ? {...row} : row);
  const models = new Map();
  for (const identity of identities) {
    const { id, CID, conformer, Title, MolecularFormula, InChIKey, IUPACName, SMILES } = identity;
    const key = 'compound:' + id;
    const raw = fs.readFileSync(new URL(id + '.sdf', dir));
    const text = raw.toString('utf8');
    const structure = await parseStructure(text, 0, 'sdf');
    const sourceId = text.match(/<PUBCHEM_CONFORMER_ID>\s+([0-9A-F]+)/i)?.[1];
    if (structure.dimension !== 3 || structure.title !== String(CID) || sourceId !== conformer || models.has(key)) {
      throw new Error('Unexpected PubChem conformer for ' + key);
    }
    const atoms = structure.atoms;
    const counts = Object.create(null);
    for (const a of atoms) counts[a.element] = (counts[a.element] || 0) + 1;
    for (const [, element, count] of MolecularFormula.matchAll(/([A-Z][a-z]?)(\d*)/g)) {
      if (counts[element] !== Number(count || 1)) throw new Error('Atom mismatch for ' + key);
      delete counts[element];
    }
    if (Object.keys(counts).length || atoms.reduce((sum, a) => sum + a.charge, 0) !== identity.Charge) {
      throw new Error('Unexpected composition in ' + key);
    }
    // Formula agreement cannot distinguish isomers. Check connectivity using
    // the two independent representations supplied by the same database.
    if (Molecule.fromMolfile(structure.mol).getIDCode() !== Molecule.fromSmiles(SMILES).getIDCode()) {
      throw new Error('Structure and PubChem SMILES do not match for ' + key);
    }
    const link = { label: 'NCBI PubChem · CID ' + CID, url: 'https://pubchem.ncbi.nlm.nih.gov/compound/' + CID };
    const pos = records.findIndex(r => r.key === key);
    const old = records[pos] ?? { key, id, type: 'compound', typeLabel: 'Compound', title: Title,
      formula: MolecularFormula, identifiers: [], sections: [], status: 'Needs review',
      generated: false, sources: [], url: '/molecules/' + id, ...additions[id] };
    if (MolecularFormula !== old.formula || (pos < 0 && !additions[id])) throw new Error('Unmatched identity ' + key);
    const record = { ...old, identity, hasStructure: true,
      aliases: [...new Set([...old.aliases, Title, IUPACName])],
      identifiers: [...new Set([...old.identifiers, 'PubChem CID ' + CID, String(CID), InChIKey, SMILES])],
      sources: [link, ...old.sources.filter(s => s.url !== link.url)],
    };
    if (pos === -1) records.push(record);
    else records[pos] = record;
    const version = 'pc-' + conformer.toLowerCase() + '-v1';
    const model = {
      title: record.title, formula: MolecularFormula, url: record.url, structure,
      source: { kind: 'library', recordKey: key, entryKey: '', version, method: 'PubChem3D · generated conformer', links: [link] },
      attachment: { name: id + '.sdf', mime: 'chemical/x-mdl-sdfile', base64: raw.toString('base64') },
    };
    if (key === chair.moleculeKey) {
      if (chair.conformer !== conformer || atoms[6]?.element !== 'H' || atoms[7]?.element !== 'H' ||
          !['a7','a8'].every(h => structure.bonds.some(b => [b.a,b.b].includes('a1') && [b.a,b.b].includes(h)))) {
        throw new Error('Example annotations belong to a different chair');
      }
      model.guide = { key: chair.key, title: chair.title, url: chair.url, examples: chair.examples, sources: chair.sources };
    }
    models.set(key, model);
  }
  // A working URL alone cannot establish that a case opens the intended
  // chemical entity. Keep these reading links out of pinned workspace sources.
  for (const { title, url, caseStudy, sources } of records.filter(r => r.caseStudy)) {
    const { next } = caseStudy;
    const index = records.findIndex(r => r.url === next.url);
    const target = records[index];
    const reference = sources[next.reference - 1];
    if (!reference || target?.type !== 'compound' || target.formula !== next.formula ||
        !target.identifiers.includes(next.identifier)) {
      throw new Error('Comparison record does not match ' + url);
    }
    records[index] = {
      ...target,
      relatedCases: [...(target.relatedCases || []), { title, url }],
      sources: target.sources.some(s => s.url === reference.url) ? target.sources : [...target.sources, reference],
    };
  }
  attachCompoundNames(records, models);
  records.unshift(chair);
  return { models, records };
}

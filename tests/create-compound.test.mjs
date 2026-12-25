import test from 'node:test';
import assert from 'node:assert/strict';
import { nameToSmiles } from 'nazuchem/node';
import { Molecule } from 'openchemlib';
import names from '../web/catalog/compound-names.json' with { type:'json' };
import templates from '../web/create/public-smiles.json' with { type:'json' };
import { publicTemplate, resolveName } from '../web/names/resolver.js';
import { asSmiles, creationInput, safeLabel } from '../web/create/client.js';
import { suppliedSmiles, displayMethod } from '../web/chem/generated-record.js';
import { generateStructure } from '../web/chem/generate.js';
import { parseStructure } from '../web/chem/parse.js';

test('exact names, aliases and CIDs map to one chemical template each',async()=>{
  assert.equal(Object.keys(templates.byCid).length,names.length);
  for (const {cid,name,aliases} of names) {
    const smiles=templates.byCid[cid];
    assert.ok(smiles);
    for(const q of [name,...aliases,'CID '+cid]) {
      const found=await resolveName(q,()=>assert.fail('an exact template must not load a name parser'));
      assert.deepEqual([found.cid,found.smiles],[cid,smiles],q);
    }
  }
  assert.equal(publicTemplate('香芹酮').cid,7439);
  assert.equal(publicTemplate('CARVONE').cid,7439);
  assert.deepEqual((await resolveName('carvone')).isomers.map(r=>r.cid),[439570,16724]);
  assert.equal(publicTemplate('(R)‑Carvone').cid,439570);
  assert.equal(publicTemplate('(S)-Carvone').cid,16724);
  assert.equal(publicTemplate('carvon'),undefined);
});

test('absent names are parsed offline, including a structure not in the public lookup table',async()=>{
  const query='4-bromo-3,5-difluorobenzaldehyde';
  assert.equal(publicTemplate(query),undefined);
  const {smiles,origin}=await resolveName(query,nameToSmiles);
  assert.equal(origin,'name');
  assert.equal(Molecule.fromSmiles(smiles).getIDCode(),Molecule.fromSmiles('O=Cc1cc(F)c(Br)c(F)c1').getIDCode());
  const {sdf,formula}=await generateStructure(smiles,{name:'My test compound'});
  assert.equal(formula,'C7H3OBrF2');
  const structure=await parseStructure(sdf,0,'sdf');
  assert.equal(structure.title,'My test compound');
  assert.equal(suppliedSmiles(structure),smiles);
  assert.match(displayMethod({structure,source:{kind:'import'}}),/Local estimate/);
  assert.equal(suppliedSmiles({...structure,sdf:structure.mol+'$$$$\n'}),'');
  assert.equal(suppliedSmiles({...structure,sdf:sdf.replace(smiles,'untrusted\ntext')}),'');
});

test('unknown, ambiguous or incomplete names and bare formulas cannot silently choose an isomer',async()=>{
  for (const q of ['C2H6O','C₆H₆','C8H8O','CCO','CO','NO','dimethylbenzene','propanol','methylphenol',
    'My custom test compound ZZQ','(invalid','\u202eName','X'.repeat(201)]) {
    await assert.rejects(resolveName(q,nameToSmiles),/formula|name|position/i,q);
    assert.equal(asSmiles(q),'');
  }
  assert.equal(asSmiles('SMILES: CCO'),'CCO');
  assert.equal(asSmiles('SMILES：CCO'),'CCO');
  for (const term of ['CO2','N2O2','C2F4O2','C-13','NO3-','B(Cl)3']) assert.equal(asSmiles(term),'',term);
  for (const term of ['C/C=C\\C','C1CC1','C-C-O','C%10CC%10']) assert.equal(asSmiles(term),term);
  for (const row of names) {
    for (const term of [row.name,...row.aliases]) assert.equal(asSmiles(term),'',term);
  }
  assert.equal(asSmiles('c1ccccc1'),'c1ccccc1');
  assert.equal(asSmiles('C[C@@H](O)CC'),'C[C@@H](O)CC');
  assert.equal(safeLabel(' 酮 A '),'酮 A');
  assert.equal(safeLabel('A\nB'),'');
  assert.equal(safeLabel(null),'');
});

test('private editor handoff keeps structures, labels and explicit input choices separate',()=>{
  for (const smiles of ['C[C@@H](O)CC','c1ccccc1','C/C=C\\C','CCO']) {
    for (const method of ['smiles','draw',undefined]) {
      assert.deepEqual(creationInput('SMILES: '+smiles,method),{smiles,name:'',method});
    }
  }
  assert.equal(creationInput('CC(=O)O','draw').smiles,'CC(=O)O');
  for (const q of ['CO','NO','CCO']) {
    assert.equal(creationInput(q).smiles,'');
    assert.equal(creationInput(q,'draw').name,q);
    assert.equal(creationInput(q,'smiles').smiles,q);
  }
  for (const q of ['C2H6O','合成产物 37','Project-Q-143']) {
    assert.deepEqual(creationInput(q,'smiles'),{name:q,smiles:'',method:'smiles'});
    assert.deepEqual(creationInput(q,'draw'),{name:q,smiles:'',method:'draw'});
  }
});

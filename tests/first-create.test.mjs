import assert from 'node:assert/strict';
import test from 'node:test';
import { nameToSmiles } from 'nazuchem/node';
import { Molecule } from 'openchemlib';
import { generateStructure } from '../web/chem/generate.js';
import { drawingHint, isGeneratedDrawing, isGeneratedEstimate, suppliedSmiles } from '../web/chem/generated-record.js';
import { measure } from '../web/chem/index.js';
import { parseStructure } from '../web/chem/parse.js';
import { exampleName } from '../web/create/form.js';
import { editorLayout } from '../web/editor/layout.js';
import { fromStructure } from '../web/editor/workspace.js';
import { resolveName } from '../web/names/resolver.js';

function workspace(structure) {
  return fromStructure(structure.title,structure,{name:'ChemVault-generated.sdf'});
}

test('the name example resolves locally and opens a measurable estimated 3D structure',async t=>{
  const fetch=t.mock.method(globalThis,'fetch',()=>assert.fail('The first example requires no public lookup'));
  const {smiles}=await resolveName(exampleName,nameToSmiles);
  const molecule=Molecule.fromSmiles(smiles);
  molecule.ensureHelperArrays(Molecule.cHelperCIP);
  assert.equal(molecule.getStereoCenterCount(),0);
  const preview=await generateStructure(smiles,{dimension:'2d'});
  assert.equal(drawingHint(preview.limitation,'name'),'');
  const result=await generateStructure(smiles,{name:exampleName});
  const structure=await parseStructure(result.sdf,0,'sdf');
  assert.equal(structure.dimension,3);
  assert.equal(Molecule.fromMolfile(structure.mol).getIDCode(),molecule.getIDCode());
  assert.match(result.warning,/estimated/i);
  assert.equal(isGeneratedEstimate(workspace(structure)),true);
  assert.ok(measure(structure,['a1','a2'])>0);
  assert.doesNotMatch(editorLayout(workspace(structure)),/data-action="measure"[^>]*disabled/);
  assert.equal(fetch.mock.calls.length,0);
});

test('unspecified stereochemistry is explained before generation and after a validated reopen',async t=>{
  // Run the real worker handler, replacing only its message transport.
  const previous=Object.getOwnPropertyDescriptor(globalThis,'self');
  t.after(()=>{
    if (previous) Object.defineProperty(globalThis,'self',previous);
    else delete globalThis.self;
  });
  let response;
  globalThis.self={postMessage:message=>{response=message;}};
  await import('../web/create/worker.js');
  async function request(data) {
    response=undefined;
    await self.onmessage({data});
    return response;
  }
  const name='2,3-dimethylpentane';
  const {smiles}=await resolveName(name,nameToSmiles);
  const preview=(await request({smiles,name,dimension:'2d'})).result;
  assert.equal(preview.warning,'');
  assert.match(drawingHint(preview.limitation,'name'),/Stereochemistry is unspecified.*possible isomer/);
  const {structure,limitation}=preview;
  assert.equal(structure.dimension,2);
  assert.equal(suppliedSmiles(structure),smiles);
  assert.equal(isGeneratedDrawing(workspace(structure)),true);
  assert.deepEqual(limitation,preview.limitation);
  assert.equal(isGeneratedEstimate(workspace(structure)),false);
  assert.match(drawingHint(limitation),/Generate a 3D copy/);
  assert.throws(()=>measure(structure,['a1','a2']),/3D/);
  const html=editorLayout(workspace(structure));
  assert.doesNotMatch(html,/arrow keys to rotate/i);
  for (const action of ['3d','measure']) {
    assert.match(html,new RegExp('data-action="'+action+'"[^>]*disabled'));
  }
  const restored=(await request({mol:structure.mol,smiles})).result;
  assert.deepEqual(restored,{smiles,limitation});
  const built=(await request({smiles,name,dimension:'auto',stereoIndex:1})).result;
  assert.equal(built.structure.dimension,3);
  assert.equal(built.stereo.index,1);
  assert.equal(isGeneratedEstimate(workspace(built.structure)),true);
  assert.ok(measure(built.structure,['a1','a2'])>0);
  const data={mol:built.structure.mol,smiles,stereo:built.stereo};
  assert.equal((await request(data)).result.stereoIndex,1);
  for (const change of [{index:0},{count:1},{smiles:'C'},{truncated:true},{label:'X'}]) {
    assert.ok((await request({...data,stereo:{...built.stereo,...change}})).error);
  }
  assert.ok((await request({...data,mol:structure.mol})).error);
  assert.match((await request({mol:structure.mol,smiles:'CCO'})).error,/does not reproduce/);
  const chosen=await generateStructure('CC(C)[C@H](CC)C');
  assert.equal(chosen.dimension,3);
  assert.equal(drawingHint(chosen.limitation),'');
  assert.notEqual(Molecule.fromMolfile(chosen.sdf).getIDCode(),Molecule.fromMolfile(structure.mol).getIDCode());
});

test('a requested drawing, disconnected structures and missing double-bond stereo stay distinct',async()=>{
  const manual=await generateStructure('CCO',{dimension:'2d'});
  assert.equal(manual.warning,'');
  assert.equal(drawingHint(manual.limitation),'');
  const salt=await generateStructure('[Na+].[Cl-]');
  assert.match(drawingHint(salt.limitation),/Disconnected/);
  assert.doesNotMatch(drawingHint(salt.limitation),/stereo|isomer/i);
  const alkene=await generateStructure('CC=CC',{dimension:'2d'});
  assert.match(drawingHint(alkene.limitation,'smiles'),/Stereochemistry is unspecified.*SMILES/);
});

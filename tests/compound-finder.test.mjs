import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { migrate } from '../web/catalog/migrate.mjs';
import { buildLibrary } from '../web/content/library.mjs';
import { makeIndex, search } from '../web/catalog/search.js';
import { suggestSpelling } from '../web/catalog/spelling.js';
import { compoundIndex } from '../web/catalog/compound-index.mjs';
import { compoundActions } from '../web/ui/compound.js';
import { publicCID, loadPublicWorkspace } from '../web/editor/pubchem.js';
import { lookupPublicName } from '../web/catalog/pubchem.js';
import { fromModel } from '../web/editor/workspace.js';
import { parseStructure } from '../web/chem/parse.js';

const {records,models}=await buildLibrary(migrate(JSON.parse(readFileSync('data/public-record-index.json')).records).records);
const index=makeIndex(records);
const finder=compoundIndex(index);
const publicIndex=index.concat(finder.filter(row=>row.publicOnly));
const cid=row=>row.cid||row.publicCid;
const examples=[
  ['编辑咖啡因的三维结构',2519],['扑热息痛',1983],['paracetamol',1983],['乙酰水杨酸',2244],
  ['布洛芬',3672],['Ibuprofen',3672],['CID 3672',3672],['D-葡萄糖',5793],['L-葡萄糖',2724488],
  ['甲烷',297],['methane',297],['氯化钠',5234],['甘氨酸',750],['乙醇',702],['C₈H₁₀N₄O₂',2519]
];

test('spelling hints are search text only and leave catalogue matching unchanged',()=>{
  for (const [q,expected] of [['caffiene','caffeine'],['  Caffiene  ','caffeine'],['cafeine','caffeine'],
    ['cafffeine','caffeine'],['apsirin','aspirin'],['methnaol','methanol']]) {
    assert.equal(search(publicIndex,{q}).length,0,q);
    for (const scope of ['all','molecules']) {
      const hint=suggestSpelling(finder,{q,scope});
      assert.equal(hint,expected);
      const [first]=search(publicIndex,{q:hint,scope});
      assert.equal(first.title.toLowerCase(),expected);
      assert.ok(first.hasStructure);
    }
  }
  assert.equal(search(publicIndex,{q:'caffiene'}).length,0);
});

test('spelling hints abstain on formulas, structure notation, identifiers, qualifiers and filters',()=>{
  for (const q of ['','caffeine','coffee','caff','unknown','cafFeine','caffeinx','randominput','C8H10N4O2',
    'C₈H₁₀N₄O₂','C8H8O','CO','CCO','CCCCCC','c1ccccc1','CN1C=NC2=C1C(=O)N(C(=O)N2C)C','SMILES:caffiene',
    '58-08-2','CID 2519','caffiene 2519','(S)-carvone','(R)-caffiene','D-glucose','trans-caffiene',
    '2,3-dimethylpentane','乙醇','open caffiene','caffiene?','ethanal','caffiene'.repeat(5)]) {
    assert.equal(suggestSpelling(finder,{q}),'',q);
  }
  for (const filters of [{type:'compound'},{type:'reagent'},{topic:'Solvent'},{scope:'knowledge'},
    {availability:'family'},{availability:'model'},{availability:'record'}]) {
    assert.equal(suggestSpelling(finder,{q:'caffiene',...filters}),'');
  }
  assert.deepEqual(search(publicIndex,{q:'C8H8O'}).map(r=>r.id).sort(),['acetophenone','styrene-oxide']);
});

test('an ambiguous name, alias or missing local structure cannot produce a spelling hint',()=>{
  const query={q:'caffiene'};
  const caffeine=finder.find(row=>row.cid===2519);
  assert.equal(suggestSpelling([],query),'');
  assert.equal(suggestSpelling([{...caffeine,hasStructure:false}],query),'');
  assert.equal(suggestSpelling([{...caffeine,cid:undefined,publicCid:2519}],query),'');
  for (const alias of ['caffiene','caffeine','caffienee']) {
    const conflict={title:'Different entry',aliases:[alias],publicCid:1};
    assert.equal(suggestSpelling([caffeine,conflict],query),'');
    assert.equal(suggestSpelling([conflict,caffeine],query),'');
  }
});

test('exact public identity ranks ahead of partial names in both catalogue and finder',()=>{
  for (const [q,expected] of examples) {
    for (const rows of [finder,publicIndex]) {
      const first=search(rows,{q,scope:'molecules'})[0];
      assert.equal(first && cid(first),expected,q);
      const markup=compoundActions(first);
      assert.match(markup,new RegExp('mode=search&amp;cid='+expected+'(?=")'));
      if (first.version) {
        assert.equal(first.version,models.get(first.key).source.version);
        assert(markup.includes('/workbench?record='+encodeURIComponent(first.key)));
      } else assert(markup.includes('/workbench?pubchem='+expected));
    }
  }
  assert.deepEqual(search(finder,{q:'CAS 3672'}),[]);
  assert.equal(search(finder,{q:'甲烷',exact:true}).length,1);
  const glyme=search(publicIndex,{q:'glyme'});
  assert.equal(cid(glyme[0]),8071);
  assert(glyme.some(row=>row.type==='reagent'));
  assert.equal(search(publicIndex,{q:'glyme',type:'reagent'})[0].type,'reagent');
});

test('external shortcuts preserve filters, distinct isomers, real records and model provenance',()=>{
  assert.equal(search(publicIndex).length,index.length);
  assert.equal(new Set(finder.map(cid)).size,finder.length);
  assert.equal(finder.filter(r=>r.version).length,40);
  assert(finder.filter(r=>r.publicOnly).every(r=>!r.hasStructure && !r.url));
  assert(index.filter(r=>r.generated).every(r=>!r.publicCid && !r.version));
  assert.equal(search(publicIndex,{q:'甲烷',scope:'knowledge'}).some(r=>r.publicOnly),false);
  assert.equal(search(publicIndex,{q:'甲烷',type:'reagent'}).some(r=>r.publicOnly),false);
  assert.deepEqual(search(index,{q:'C8H8O',scope:'molecules'}).map(cid).sort(),[7276,7410]);
  for (const row of finder.filter(r=>r.version)) {
    const model=models.get(row.key);
    assert.equal(publicCID(fromModel(model)),cid(row));
    assert.equal(row.version,model.source.version);
  }
  for (const key of ['compound:dmso','compound:dmf']) {
    const row=index.find(r=>r.key===key);
    assert(!row.hasStructure && row.modelKey);
    assert.equal(publicCID(fromModel(models.get(row.modelKey))),row.publicCid);
  }
});

test('a local filename or an arbitrary numeric title is insufficient to create a public structure link',()=>{
  const w=fromModel(models.get('compound:cyclohexane'));
  w.source={kind:'import'};
  assert.equal(publicCID(w),null);
  w.attachments=[{name:'PubChem-CID-8078.sdf'}];
  w.structure={...w.structure,sdf:w.structure.sdf.replace('PUBCHEM_COMPOUND_CID','UNTRUSTED')};
  assert.equal(publicCID(w),null);
});

test('public imports reject incorrect CIDs, mixed structures and oversized files before a workspace can open',async t=>{
  const sdf=readFileSync('web/content/structures/cyclohexane.sdf','utf8');
  let body=sdf;
  const calls=[];
  t.mock.method(globalThis,'fetch',async (url,opts)=>{
    assert.equal(opts.credentials,'omit');
    assert.equal(opts.referrerPolicy,'no-referrer');
    assert.equal(opts.redirect,'error');
    calls.push(url);
    return new Response(body);
  });
  const signal=new AbortController().signal;
  await assert.rejects(loadPublicWorkspace(0,'',signal),/valid PubChem CID/);
  await assert.rejects(loadPublicWorkspace(2519,'',signal),/does not match/);
  body=sdf+sdf;
  await assert.rejects(loadPublicWorkspace(8078,'',signal),/does not match/);
  body=' '.repeat(2*1024*1024+1);
  await assert.rejects(loadPublicWorkspace(8078,'',signal),/2 MiB/);
  assert.equal(calls.length,3);
});

test('unnamed PubChem properties remain identified by CID',async t=>{
  t.mock.method(globalThis,'fetch',async()=>Response.json({PropertyTable:{Properties:[
    {CID:2519,MolecularFormula:'C8H10N4O2',InChIKey:'RYYVLZVUVIJVGH-UHFFFAOYSA-N'}
  ]}}));
  const [hit]=await lookupPublicName('CID 2519',new AbortController().signal);
  assert.equal(hit.title,'PubChem CID 2519');
});

test('2D permanganate projections survive export with their original charges and double bonds',async()=>{
  // Original CTAB from PubChem CID 516875, 2D record.
  const mol=`516875
  -OEChem-12152614062D

  6  4  0     0  0  0  0  0  0999 V2000
    2.7071    0.0000    0.0000 Mn  0  0  0  0  0  0  0  0  0  0  0  0
    4.3801    0.4483    0.0000 K   0  3  0  0  0  0  0  0  0  0  0  0
    3.4142    0.7071    0.0000 O   0  5  0  0  0  0  0  0  0  0  0  0
    2.0000   -0.7071    0.0000 O   0  0  0  0  0  0  0  0  0  0  0  0
    3.4142   -0.7071    0.0000 O   0  0  0  0  0  0  0  0  0  0  0  0
    2.0000    0.7071    0.0000 O   0  0  0  0  0  0  0  0  0  0  0  0
  1  3  1  6  0  0  0
  1  4  2  1  0  0  0
  1  5  2  1  0  0  0
  1  6  2  6  0  0  0
M  CHG  2   2   1   3  -1
M  END
`;
  const sdf=mol+'> <PUBCHEM_COMPOUND_CID>\n516875\n\n$$$$\n';
  const result=await parseStructure(sdf,0,'sdf');
  assert.equal(result.sdf,sdf);
  assert.equal(result.mol,mol);
  assert.equal(result.dimension,2);
  assert.deepEqual(result.atoms.map(a=>a.charge),[0,1,-1,0,0,0]);
  assert.deepEqual(result.bonds.map(b=>[b.order,b.stereo]),[[1,6],[2,1],[2,1],[2,6]]);
  assert.equal((await parseStructure(result.mol)).id,result.id);
  for (const damaged of [mol.replace(' Mn ',' C  '),mol.replace('2D','3D'),
    mol.replace('  3  -1','  3   0'),mol.replace('  1  4  2','  1  4  3')]) {
    await assert.rejects(parseStructure(damaged),/Unsupported stereochemistry/);
  }
});

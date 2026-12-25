import assert from 'node:assert/strict';
import test from 'node:test';
import { Molecule } from 'openchemlib';
import { generateStructure, GenerationError, previewSmiles } from '../web/chem/generate.js';
import { stereoPreview, suppliedSmiles } from '../web/chem/generated-record.js';
import { exportStructure, measure } from '../web/chem/index.js';
import { listRecords, parseStructure } from '../web/chem/parse.js';

async function roundTrip(smiles, options) {
  const generated = await generateStructure(smiles, options);
  const record = await parseStructure(generated.sdf, 0, 'sdf');
  assert.equal(record.dimension, generated.dimension);
  assert.equal(generated.smiles, smiles.trim());
  assert.equal(suppliedSmiles(record), smiles.trim());
  assert.deepEqual(stereoPreview(record), generated.stereo ?? null);
  assert.equal(exportStructure(record, 'sdf'), generated.sdf);
  const restored = Molecule.fromMolfile(exportStructure(record, 'mol'));
  assert.equal(restored.getMolecularFormula().formula, generated.formula);
  const expected = Molecule.fromSmiles(generated.stereo?.smiles || (smiles.trim() === '[HH]' ? '[H][H]' : smiles.trim()));
  assert.equal(restored.getIDCode(), expected.getIDCode(), smiles);
  return { ...generated, record, identity: restored.getIDCode() };
}

test('a private molecule can be created and edited without contacting any database', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => { throw new Error('Unexpected request'); });
  const name = 'New design / A';
  const first = await roundTrip('  CCO ', { name });
  assert.equal(first.record.title, name);
  assert.equal(first.formula, 'C2H6O');
  assert.equal(first.dimension, 3);
  assert.equal(first.record.atoms.length, 9);
  assert.equal(first.record.bonds.length, 8);
  assert.match(first.warning, /estimated/i);
  assert.ok(first.record.atoms.some(atom => atom.z !== 0));
  assert.ok(!first.sdf.includes('PUBCHEM_COMPOUND_CID'));
  const smiles = first.sdf.split('<CHEMVAULT_SMILES>\n')[1].split('\n')[0];
  const edited = await roundTrip(smiles + 'C', { name });
  assert.equal(edited.formula, 'C3H8O');
  assert.notEqual(first.identity, edited.identity);
  assert.notEqual(first.record.id, edited.record.id);
  assert.equal(fetch.mock.calls.length, 0);
});

test('missing local parameters preserve a usable 2D record and permit an explicit retry', async t => {
  const { generateStructure: generate } = await import('../web/chem/generate.js?offline');
  const original = Object.getOwnPropertyDescriptor(globalThis, 'location');
  Object.defineProperty(globalThis, 'location', { value: new URL('https://example.test/worker.js'), configurable: true });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'location', original);
    else delete globalThis.location;
  });
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response('', { status: 404 }));
  const refusal = await generate('CCO', { resourceURL: 'https://elsewhere.test/resources.json' });
  assert.equal(refusal.dimension, 2);
  assert.equal(fetch.mock.calls.length, 0);
  const offline = await generate('CCO', { name: 'Private draft' });
  assert.match(offline.warning, /unavailable/);
  const record = await parseStructure(offline.sdf, 0, 'sdf');
  assert.equal(record.dimension, 2);
  assert.equal(record.title, 'Private draft');
  assert.equal(fetch.mock.calls.length, 1);
  const [url, options] = fetch.mock.calls[0].arguments;
  assert.equal(url.href, 'https://example.test/resources.json');
  assert.equal(options.credentials, 'omit');
  assert.equal(options.referrerPolicy, 'no-referrer');
  assert.equal(options.redirect, 'error');
  delete globalThis.location;
  const retried = await generate('CCO');
  assert.equal(retried.dimension, 3);
});

test('estimated 3D coordinates keep their physical scale, including short bonds', async () => {
  const { record } = await roundTrip('O');
  assert.equal(record.unit, 'Å');
  assert.equal(record.atoms.length, 3);
  const oxygen = record.atoms.find(a => a.element === 'O').id;
  const [first, second] = record.atoms.filter(a => a.element === 'H').map(a => a.id);
  const oh = measure(record, [oxygen, first]);
  assert.ok(oh > 0.85 && oh < 1.15, 'MOL writer must not rescale water to 1.5 Å');
  const angle = measure(record, [first, oxygen, second]);
  assert.ok(angle > 90 && angle < 120);
});

test('carvone keeps the original unspecified input and offers both measurable isomers', async () => {
  const a = await roundTrip('C=C(C)[C@H]1CC=C(C)C(=O)C1');
  const b = await roundTrip('C=C(C)[C@@H]1CC=C(C)C(=O)C1');
  assert.equal(a.formula, 'C10H14O');
  assert.equal(a.formula, b.formula);
  assert.notEqual(a.identity, b.identity);
  for (const structure of [a, b]) {
    assert.equal(structure.dimension, 3);
    assert.equal(structure.record.atoms.length, 25);
  }
  const input = 'C=C(C)C1CC=C(C)C(=O)C1';
  const first = await roundTrip(input);
  const second = await roundTrip(input, { stereoIndex: 1 });
  assert.deepEqual(new Set([first.identity, second.identity]), new Set([a.identity, b.identity]));
  assert.deepEqual(new Set([first.stereo.label, second.stereo.label]), new Set(['R', 'S']));
  for (const example of [first, second]) {
    assert.equal(example.dimension, 3);
    assert.equal(example.stereo.count, 2);
    assert.match(example.warning, /Assumed stereochemistry/);
    assert.ok(measure(example.record, ['a1', 'a2']) > 0);
    assert.deepEqual(previewSmiles(input, example.stereo.index), example.stereo);
  }
  assert.equal((await roundTrip(input, {dimension:'2d'})).dimension, 2);
  assert.throws(() => previewSmiles(input, 2), GenerationError);
});

test('only unspecified sites switch, duplicate isomers collapse and enumeration stays bounded', async () => {
  const id = s => Molecule.fromSmiles(s).getIDCode();
  const options = s => [0,1].map(i => previewSmiles(s,i));
  const partial = 'C[C@H](Cl)C=CC';
  const choices = options(partial);
  assert.deepEqual(new Set(choices.map(v => v.label)), new Set(['E','Z']));
  assert.deepEqual(new Set(choices.map(v => id(v.smiles))), new Set([id('C[C@H](Cl)/C=C/C'),id('C[C@H](Cl)/C=C\\C')]));
  assert.equal(previewSmiles('CC(F)C(F)C',0).count,3);
  const many = previewSmiles('CC(F)C(Cl)C(F)C(Br)C(O)C',0);
  assert.ok(many.count<=16 && many.truncated);
  assert.equal((await roundTrip('CC=CC')).dimension,3);
  assert.equal((await roundTrip('CC=CC',{stereoIndex:1})).dimension,3);
});

test('E/Z, isotope, aromaticity and charge survive the final SDF', async () => {
  const e = await roundTrip('F/C=C/F');
  const z = await roundTrip('F/C=C\\F');
  assert.notEqual(e.identity, z.identity);
  const label = await roundTrip('[13CH3][C@@H](O)CC');
  assert.equal(label.record.atoms.filter(a => a.isotope === 13).length, 1);
  const ammonium = await roundTrip('[NH4+]');
  assert.equal(ammonium.record.atoms.find(a => a.element === 'N').charge, 1);
  const benzene = await roundTrip('c1ccccc1');
  assert.equal(benzene.formula, 'C6H6');
  assert.equal(benzene.record.bonds.filter(b => b.order === 2).length, 3);
  assert.equal((await roundTrip('[HH]')).formula, 'H2');
});

test('unsupported or user-selected 2D records cannot be measured as physical models', async () => {
  for (const smiles of ['[Na+].[Cl-]', '[CH3]', '[Fe+2]', 'CC=CC.O', 'C'.repeat(24)]) {
    const result = await roundTrip(smiles);
    assert.equal(result.dimension, 2, smiles);
    assert.match(result.warning, /2D/);
    assert.equal(result.record.unit, null);
    assert.throws(() => measure(result.record, ['a1', 'a2']), /3D/);
  }
  const selected = await roundTrip('CCO', { dimension: '2d' });
  assert.equal(selected.dimension, 2);
  assert.equal(selected.warning, '');
});

test('charged centres keep exact bond orders without accepting other valence errors', async () => {
  const salt = await roundTrip('[Li+].F[P-](F)(F)(F)(F)F');
  assert.equal(salt.record.bonds.length, 6);
  assert.equal(salt.record.atoms.find(a => a.element === 'P').charge, -1);
  const permanganate = await roundTrip('[O-][Mn](=O)(=O)=O.[K+]');
  assert.equal(permanganate.record.bonds.filter(b => b.order === 2).length, 3);
  assert.equal(permanganate.record.atoms.find(a => a.charge === -1).element, 'O');
  await assert.rejects(generateStructure('[O-][Mn](=O)(=O)=N'), GenerationError);
  await assert.rejects(generateStructure('O[Mn](=O)(=O)=O'), GenerationError);
});

test('untrusted names cannot append SDF fields, change coordinate units or split records', async () => {
  for (const name of ['$$$$', 'units: pm', '私人草稿 / 1\n$$$$\n>  <UNITS>\nnm', '\0' + 'a'.repeat(190)]) {
    const { sdf, record } = await roundTrip('CC', { name });
    assert.equal(record.dimension, 3);
    assert.equal(listRecords(sdf, 'sdf').records.length, 1);
    assert.ok(record.title.length > 0 && record.title.length <= 160);
    assert.equal(sdf.match(/^>  </gm).length, 1);
  }
});

test('invalid syntax, queries, broken rings, oversize inputs and impossible valences fail closed', async () => {
  for (const smiles of [
    '', null, 'carvone', 'CCO private note', 'CCO\nCC', 'C>>CO', 'C*', '[#6]', 'C:O', 'cccccc',
    'C1CC', 'C1C1', 'C=1CC-1', 'C(O', 'CC()', 'C==O', 'C..C', '.C', 'C-', '[Xx]', 'C(=1)CC1',
    'F/C=C', 'C[C@H](C)O', 'CC(C)(C)(C)C', 'C[CH3]C', 'CClC', '[CH5]', '[NH5+]', '[O+3]',
    'C'.repeat(501), 'C'.repeat(4097), 'C('.repeat(65) + 'C' + ')'.repeat(65),
  ]) {
    await assert.rejects(generateStructure(smiles), GenerationError, String(smiles));
  }
  await assert.rejects(generateStructure('CC', { dimension: '4d' }), GenerationError);
  await assert.rejects(generateStructure('CCO private note'), e => !e.message.includes('private note'));
});

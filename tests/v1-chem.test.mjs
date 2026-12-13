import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { LIMITS, exportStructure, measure, parseFile, readStructure } from '../web/chem/index.js';
import { listRecords, parseStructure } from '../web/chem/parse.js';

// Synthetic fixed-width coordinate fixtures, not measurements of real samples.
const integer = (v) => String(v).padStart(3);
const point = (v) => v.toFixed(4).padStart(10);
function mol({
  name = 'Geometry fixture', dimension = '3D',
  atoms = [['H', 3, 0, 4], ['O', 0, 0, 0], ['H', 0, 1, 0]],
  bonds = [[1, 2, 1, 0], [2, 3, 1, 0]],
  properties = [],
} = {}) {
  return [
    name, '  ChemTest0101250000' + dimension, '',
    integer(atoms.length) + integer(bonds.length) + '  0  0  0  0  0  0  0  0999 V2000',
    ...atoms.map(([label, x, y, z, charge = 0]) =>
      [x, y, z].map(point).join('') + ' ' + label.padEnd(3) + ' 0' + integer(charge) + '  0  0  0  0  0  0  0  0  0  0'),
    ...bonds.map((bond) => bond.map(integer).join('') + '  0  0  0'),
    ...properties, 'M  END', '',
  ].join('\n');
}

const first = mol();
const stereo = mol({
  name: 'Labelled fragment', dimension: '2D',
  atoms: [['C', 1.7321, -0.5, 0], ['C', 0.866, 0, 0], ['F', 0.866, 1, 0], ['H', 0, -0.5, 0]],
  bonds: [[1, 2, 1, 0], [2, 3, 1, 0], [2, 4, 1, 6]],
  properties: ['M  ISO  2   1  13   4   2'],
});
const second = stereo + '> <Notes>\n中文 & <script>untrusted text</script>\n\n$$$$\n';

test('a 3D geometry keeps source atom IDs through toolkit hydrogen reordering and layout', async () => {
  const structure = await parseStructure(first);
  assert.equal(structure.id, 'mol-' + createHash('sha256').update(first).digest('hex'));
  assert.equal(structure.dimension, 3);
  assert.equal(structure.unit, 'Å');
  assert.deepEqual(structure.atoms.map(({ id, element }) => [id, element]), [['a1', 'H'], ['a2', 'O'], ['a3', 'H']]);
  assert.deepEqual(structure.bonds, [
    { a: 'a1', b: 'a2', order: 1, stereo: 0 }, { a: 'a2', b: 'a3', order: 1, stereo: 0 },
  ]);
  assert.deepEqual(structure.layout.map(({ id }) => id), ['a1', 'a2', 'a3']);
  assert.deepEqual((await parseStructure(first.replaceAll('\n', '\r\n'))).layout, structure.layout);
  assert.equal(measure(structure, ['a1', 'a2']), 5);
  assert.equal(measure(structure, ['a1', 'a2', 'a3']), 90);
  const reordered = { ...structure, atoms: [...structure.atoms].reverse() };
  assert.equal(measure(reordered, ['a1', 'a2']), 5);
  const changed = await parseStructure(first.replace('4.0000', '0.0000'));
  assert.notEqual(changed.id, structure.id);
  assert.equal(measure(changed, ['a1', 'a2']), 3);
  const straight = await parseStructure(mol({ atoms: [['H', 0, 0, -1], ['O', 0, 0, 0], ['H', 0, 0, 1]] }));
  assert.equal(measure(straight, ['a1', 'a2', 'a3']), 180);
});

test('no physical measurement for a drawing, ambiguous units, stale, duplicate or coincident atoms', async () => {
  const drawing = await parseStructure(stereo);
  assert.equal(drawing.dimension, 2);
  assert.equal(drawing.unit, null);
  assert.deepEqual(drawing.layout, drawing.atoms.map(({ id, x, y }) => ({ id, x, y })));
  assert.throws(() => measure(drawing, ['a1', 'a2']), /3D/);
  const geometry = await parseStructure(first);
  assert.throws(() => measure({ ...geometry, unit: null }, ['a1', 'a2']), /ångströms/);
  assert.throws(() => measure(geometry, ['a2', 'a2']), /different/);
  assert.throws(() => measure(geometry, ['a1', 'a4']), /missing/);
  assert.throws(() => measure(geometry, ['a1']), /two/);
  geometry.atoms[1] = { ...geometry.atoms[0], id: 'a2' };
  assert.throws(() => measure(geometry, ['a1', 'a2', 'a3']), /Overlapping/);
});

test('a multi-record SDF is listed, selected by ordinal and exported with just the selected properties', async () => {
  const input = '\uFEFF' + (first + '$$$$\n' + second).replaceAll('\n', '\r\n');
  assert.deepEqual(listRecords(input, 'sdf').records, [
    { title: 'Geometry fixture', index: 0 }, { title: 'Labelled fragment', index: 1 },
  ]);
  const selected = await parseStructure(input, 1, 'sdf');
  assert.equal(selected.recordIndex, 1);
  assert.equal(selected.bonds[2].stereo, 6);
  assert.deepEqual(selected.atoms.map((atom) => atom.isotope), [13, 0, 0, 2]);
  assert.equal(exportStructure(selected, 'mol'), stereo);
  assert.equal(exportStructure(selected, 'sdf'), second);
  for (const format of ['sdf', 'mol']) {
    const result = await parseStructure(exportStructure(selected, format), 0, format);
    assert.equal(result.id, selected.id);
    assert.deepEqual(result.atoms, selected.atoms);
    assert.deepEqual(result.bonds, selected.bonds);
    assert.deepEqual(result.layout, selected.layout);
  }
  assert.throws(() => exportStructure(selected, 'xyz'), /MOL or SDF/);
  await assert.rejects(parseStructure(input, 2, 'sdf'), /available record/);
  assert.equal((await parseStructure(mol({ name: '' }))).title, 'Record 1');
});

test('ionic, isotopic, aromatic and multiple bonds survive export without toolkit rewriting', async () => {
  const salt = mol({
    dimension: '2D', atoms: [['Na', 0, 0, 0], ['Cl', 1, 0, 0]], bonds: [],
    properties: ['M  CHG  2   1   1   2  -1'],
  });
  const ion = mol({ atoms: [['Cl', 0, 0, 0, 5]], bonds: [] });
  const aromatic = mol({
    dimension: '2D',
    atoms: Array.from({ length: 6 }, (_, i) => ['C', Math.cos(i * Math.PI / 3), Math.sin(i * Math.PI / 3), 0]),
    bonds: Array.from({ length: 6 }, (_, i) => [i + 1, (i + 1) % 6 + 1, 4, 0]),
  });
  const nitrogen = mol({ atoms: [['N', 0, 0, 0], ['N', 1.1, 0, 0]], bonds: [[1, 2, 3, 0]] });
  const oxygen = mol({ atoms: [['O', 0, 0, 0], ['O', 1.2, 0, 0]], bonds: [[1, 2, 2, 0]] });
  for (const input of [salt, ion, aromatic, nitrogen, oxygen]) {
    const s = await parseStructure(input);
    assert.equal(exportStructure(s, 'mol'), input);
    const again = await parseStructure(exportStructure(s, 'sdf'), 0, 'sdf');
    assert.deepEqual(again.atoms, s.atoms);
    assert.deepEqual(again.bonds, s.bonds);
  }
  assert.deepEqual((await parseStructure(salt)).atoms.map(({ charge }) => charge), [1, -1]);
  assert.equal((await parseStructure(ion)).atoms[0].charge, -1);
  assert.deepEqual((await parseStructure(aromatic)).bonds.map(({ order }) => order), Array(6).fill(4));
});

test('broken files cannot silently become a different structure', async () => {
  for (const [input, expected] of [
    ['', /empty/],
    [first.replace('V2000', 'V3000'), /V3000/],
    [first.replace('M  END', ''), /M  END/],
    [first + first, /Unexpected/],
    [first.replace('  3  2', '  4  2'), /incomplete/],
    [first.replace('  1  2  1', '  1  6  1'), /reference/],
    [first.replace('  1  2  1', '  1  1  1'), /reference/],
    [first.replace('  1  2  1', '  1  2  7'), /aromatic/],
    [first.replace('  1  2  1', '  3  2  1'), /more than one/],
    [first.replace('  1  2  1', '  1  2  2'), /valence/],
    [first.replace('  1  2  1  0', '  1  2  1  7'), /stereochemistry/],
    [first.replace('3D', '2D'), /3D header/],
    [first.replace('3D', '  '), /3D header/],
    [first.replace('3D\n\n', '3D\nCoordinates units: nm\n'), /coordinate units/],
    [first.replace('3.0000', '   NaN'), /coordinates/],
    [first.replace('4.0000', '      '), /coordinates/],
    [first.replace('3.0000', '0.0000').replace('4.0000', '0.0000'), /overlap/],
    [first.replace(' H ', ' Q '), /unknown elements/],
    [first.replace(' H ', ' * '), /element symbols/],
    [first.replace('M  END', 'M  CHG  1   7   1\nM  END'), /referenced atom/],
    [first.replace('M  END', 'M  STY  1   1 SUP\nM  END'), /property lines/],
    [first + '\x00', /control characters/],
  ]) await assert.rejects(parseStructure(input), expected);
  assert.throws(() => listRecords(second, 'mol'), /SDF/);
  assert.throws(() => listRecords(first, 'sdf'), /end with/);
  assert.throws(() => listRecords(second + '$$$$\n', 'sdf'), /empty record/);
  assert.throws(() => listRecords(second + first + first + '$$$$\n', 'sdf'), /Record 2/);
  assert.throws(() => listRecords(first, 'xyz'), /V2000/);
  assert.throws(() => listRecords(first + '> <COORDINATE_UNITS>\nbohr\n\n$$$$\n', 'sdf'), /coordinate units/);
  assert.equal((await parseStructure(first + '> <COORDINATE_UNITS>\nÅ\n\n$$$$\n', 0, 'sdf')).unit, 'Å');
});

test('record, atom, bond and encoded byte limits accept the boundary and reject excess input', async () => {
  const group = second.repeat(100);
  assert.equal(listRecords(group, 'sdf').records.length, 100);
  assert.equal((await parseStructure(group, 99, 'sdf')).recordIndex, 99);
  assert.throws(() => listRecords(group + second, 'sdf'), /100 records/);
  const boundary = (length) => mol({
    dimension: '2D',
    atoms: Array.from({ length }, (_, i) => ['C', i, 0, 0]),
    bonds: Array.from({ length: 999 }, (_, i) => [
      (i % length) + 1, ((i + 1 + Math.floor(i / length)) % length) + 1, 1, 0,
    ]),
  });
  const graph = await parseStructure(boundary(500));
  assert.equal(graph.atoms.length, 500);
  assert.equal(graph.bonds.length, 999);
  await assert.rejects(parseStructure(boundary(501)), /500 atoms/);
  await assert.rejects(parseStructure(boundary(500).replace('M  END', '499  1  1  0  0  0  0\nM  END')), /property lines/);
  const start = first + '> <File size fixture>\n';
  const end = '\n\n$$$$\n';
  const exactly = start + 'x'.repeat(2 * 1024 * 1024 - start.length - end.length) + end;
  assert.equal((await parseStructure(exactly, 0, 'sdf')).sdf, exactly);
  await assert.rejects(parseStructure(exactly.replace('x', 'é'), 0, 'sdf'), /2 MiB/);
  await assert.rejects(parseFile(new File([exactly, ' '], 'long.sdf')), /2 MiB/);
  await assert.rejects(readStructure(new File([first], 'wrong.xyz')), /\.mol or \.sdf/);
  await assert.rejects(parseFile(new File([], 'empty.mol')), /empty/);
});

test('worker is released on pre-cancellation, mid-read cancellation, error, timeout and completion', async (t) => {
  const file = new File([first], 'test.MOL');
  const workers = [];
  class FakeWorker {
    constructor() { workers.push(this); }
    postMessage(input) { this.input = input; }
    terminate() { this.terminated = true; }
  }
  const original = globalThis.Worker;
  globalThis.Worker = FakeWorker;
  t.after(() => {
    if (original) globalThis.Worker = original;
    else delete globalThis.Worker;
  });
  await assert.rejects(parseFile(file, { signal: AbortSignal.abort() }), { name: 'AbortError' });
  assert.equal(workers.length, 0);
  const controller = new AbortController();
  const inFlight = parseFile(file, { signal: controller.signal });
  controller.abort();
  await assert.rejects(inFlight, { name: 'AbortError' });
  const broken = parseFile(file);
  workers.at(-1).onmessage({ data: { error: 'Bad record.' } });
  await assert.rejects(broken, /Bad record/);
  const success = readStructure(file);
  const structure = await parseStructure(first);
  workers.at(-1).onmessage({ data: { result: structure } });
  assert.deepEqual(await success, structure);
  assert.equal(LIMITS.timeoutMs, 15_000);
  let callback;
  t.mock.method(globalThis, 'setTimeout', (cb, delay) => {
    assert.equal(delay, LIMITS.timeoutMs);
    callback = cb;
  });
  const slow = parseFile(file);
  callback();
  await assert.rejects(slow, /15 seconds/);
  assert.equal(workers.length, 4);
  assert(workers.every((worker) => worker.terminated));
});

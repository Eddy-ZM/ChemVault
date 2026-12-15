import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { IDBFactory, IDBObjectStore } from 'fake-indexeddb';
import { parseStructure } from '../web/chem/parse.js';
import { fromModel } from '../web/editor/workspace.js';
import { readFileSync } from 'node:fs';
import pins from '../web/content/structure-sources.json' with { type: 'json' };
import { crc32 } from '../web/vault/checksum.js';
import { DATABASE } from '../web/vault/database.js';
import {
  decodeAttachment, encodeAttachment, exportVault, exportWorkspace, getWorkspace, hasLegacyData,
  importBackup, limits, listFavorites, listLegacy, listWorkspaces, listWorkspaceSummaries, migrateLegacy,
  purgeWorkspace, rememberOpened, saveWorkspace, setFavorite
} from '../web/vault/index.js';

const favorite = { key: 'compound:caffeine', title: 'Caffeine', url: '/molecules/caffeine' };
const reagent = { key: 'reagent:ethanol', type: 'reagent', title: 'Ethanol', url: '/knowledge/reagent/ethanol' };
const original = [
  'Geometry fixture', '                    3D', '',
  '  3  2  0  0  0  0  0  0  0  0999 V2000',
  '    0.0000    0.0000    0.0000 O   0  0  0  0  0  0  0  0  0  0  0  0',
  '    0.0000    0.0000    1.0000 H   0  0  0  0  0  0  0  0  0  0  0  0',
  '    1.0000    0.0000    0.0000 H   0  0  0  0  0  0  0  0  0  0  0  0',
  '  1  2  1  0  0  0  0', '  1  3  1  0  0  0  0', 'M  END',
  '>  <Observation>', 'π test', '', '$$$$', ''
].join('\r\n');
const sdf = original + original.replace('Geometry fixture', 'Second geometry');
const binary = new Uint8Array([0, 10, 255, 128, 60, 47, 62]);

function resetStorage(entries = {}) {
  globalThis.indexedDB = new IDBFactory();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: key => entries[key] ?? null }
  });
}
beforeEach(() => resetStorage());

test('reopening changes only the local list order, without editing the saved workspace or backup', async () => {
  const a = await saveWorkspace(await sample());
  const b = await saveWorkspace(await sample());
  const first = exportWorkspace(a);
  await new Promise(done => setTimeout(done, 5));
  await rememberOpened(a.id);
  const [latest, older] = await listWorkspaceSummaries();
  assert.equal(latest.id, a.id);
  assert.equal(older.id, b.id);
  assert(latest.openedAt > b.updatedAt);
  assert.deepEqual(await getWorkspace(a.id), a);
  assert.equal(exportWorkspace(await getWorkspace(a.id)), first);
  const saved = await saveWorkspace({...a, title:'Updated without a conflicting edit'});
  assert.equal((await listWorkspaceSummaries()).find(x => x.id === a.id).openedAt, latest.openedAt);
  const trashed = await saveWorkspace({...saved,deletedAt:new Date().toISOString()});
  await purgeWorkspace(a.id,trashed.revision);
  await rememberOpened(a.id);
  assert.deepEqual((await listWorkspaceSummaries()).map(x => x.id),[b.id]);
});

function backup(text) {
  return new File([typeof text === 'string' ? text : JSON.stringify(text)], 'test.cvault');
}

function refreshChecksum(data) {
  delete data.crc32;
  data.crc32 = crc32(new TextEncoder().encode(JSON.stringify(data)));
  return data;
}

function waitFor(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function sample() {
  const structure = await parseStructure(sdf, 1, 'sdf');
  const now = new Date().toISOString();
  const reference = { structureId: structure.id, atomIds: ['a1', 'a2'] };
  return {
    schemaVersion: 1, id: crypto.randomUUID(), revision: 0, title: 'Geometry study',
    createdAt: now, updatedAt: now, deletedAt: null, structure,
    source: {
      kind: 'import', version: structure.id, method: 'Imported coordinates · V2000 (Å)',
      recordKey: '', entryKey: '', links: []
    },
    view: { mode: '3d', style: 'stick', rotation: [0, 0.6, 0, 0.8], zoom: 2, labels: true },
    selection: ['a2', 'a1', 'a3'],
    measurements: [{ id: 'd1', ...reference }, { id: 'a1', ...reference, atomIds: ['a2', 'a1', 'a3'] }],
    annotations: [{ id: 'n1', ...reference, text: 'Mark α' }], notes: 'Review <p> as text · 距离 1 Å',
    attachments: [
      await encodeAttachment(new File([sdf], 'pair.sdf', { type: 'chemical/x-mdl-sdfile' })),
      await encodeAttachment(new File([binary], 'notebook.bin'))
    ]
  };
}

test('workspace backup restores the selected SDF record, original file and binary attachment into empty storage', async () => {
  const draft = await sample();
  const pending = saveWorkspace(draft);
  draft.notes = 'Edited before commit';
  const saved = await pending;
  assert.equal(saved.revision, 1);
  assert.notEqual(saved.notes, draft.notes);
  assert.deepEqual(await getWorkspace(saved.id), saved);
  const text = exportWorkspace(saved);
  resetStorage();
  assert.equal(await getWorkspace(saved.id), null);
  const { workspaces: [restored] } = await importBackup(backup(text));
  assert.deepEqual(restored, saved);
  assert.deepEqual(await getWorkspace(saved.id), saved);
  assert.deepEqual(await listWorkspaceSummaries(), [{
    id: saved.id, title: saved.title, updatedAt: saved.updatedAt, deletedAt: null,
    revision: saved.revision, method: saved.source.method, recordKey: saved.source.recordKey,
    atomCount: saved.structure.atoms.length
  }]);
  assert.equal(restored.structure.title, 'Second geometry');
  assert.equal(new TextDecoder().decode(decodeAttachment(restored.attachments[0])), sdf);
  assert.deepEqual(decodeAttachment(restored.attachments[1]), binary);
});

test('a 2D MOL restores its selection and annotations but cannot carry a physical measurement', async () => {
  const row = await sample();
  const mol = original.split('>  <Observation>')[0].replace('3D', '2D')
    .replace('    0.0000    0.0000    1.0000 H', '    0.0000    1.0000    0.0000 H');
  row.structure = await parseStructure(mol);
  row.source.version = row.structure.id;
  row.source.method = 'Imported drawing · V2000';
  row.attachments[0] = await encodeAttachment(new File([mol], 'drawing.mol'));
  row.view.mode = '2d';
  for (const item of [...row.measurements, ...row.annotations]) item.structureId = row.structure.id;
  await assert.rejects(saveWorkspace(row), /3D structure/);
  row.measurements = [];
  const saved = await saveWorkspace(row);
  resetStorage();
  await importBackup(backup(exportWorkspace(saved)));
  assert.deepEqual(await getWorkspace(row.id), saved);
});

test('rename, trash, restore and conflicting re-import preserve both copies', async () => {
  const initial = await saveWorkspace(await sample());
  const trashed = await saveWorkspace({ ...initial, title: 'Renamed', deletedAt: new Date().toISOString() });
  assert.equal((await listWorkspaces())[0].deletedAt, trashed.deletedAt);
  const restored = await saveWorkspace({ ...trashed, deletedAt: null });
  assert.equal(restored.revision, 3);
  const { workspaces: [copy] } = await importBackup(backup(exportWorkspace(initial)));
  assert.notEqual(copy.id, initial.id);
  assert.equal((await getWorkspace(copy.id)).title, initial.title);
  assert.deepEqual(await getWorkspace(initial.id), restored);
  assert.equal((await listWorkspaces()).length, 2);
});

test('permanent deletion requires a current trash revision and atomically removes the summary', async () => {
  const row = await saveWorkspace(await sample());
  await assert.rejects(purgeWorkspace(row.id, row.revision), /trash/);
  const trashed = await saveWorkspace({ ...row, deletedAt: new Date().toISOString() });
  await assert.rejects(purgeWorkspace(row.id, row.revision), /trash/);
  const restored = await saveWorkspace({ ...trashed, deletedAt: null });
  await assert.rejects(purgeWorkspace(row.id, trashed.revision), /trash/);
  assert.deepEqual(await getWorkspace(row.id), restored);
  const current = await saveWorkspace({ ...restored, deletedAt: new Date().toISOString() });
  assert.deepEqual(JSON.parse(await exportVault()).workspaces, [current]);
  assert.equal(await purgeWorkspace(row.id, current.revision), true);
  assert.equal(await getWorkspace(row.id), null);
  assert.deepEqual(await listWorkspaceSummaries(), []);
  assert.deepEqual(JSON.parse(await exportVault()).workspaces, []);
  await assert.rejects(saveWorkspace(restored), /another tab/);
});

test('concurrent saves serialize revisions and a quota failure never replaces the last commit', async t => {
  const initial = await saveWorkspace(await sample());
  const results = await Promise.allSettled(['a', 'b'].map(notes => saveWorkspace({ ...initial, notes })));
  const successes = results.filter(item => item.status === 'fulfilled');
  assert.equal(successes.length, 1);
  assert.match(results.find(item => item.status === 'rejected').reason.message, /another tab/);
  const current = successes[0].value;
  assert.equal(current.revision, 2);
  const put = IDBObjectStore.prototype.put;
  t.mock.method(IDBObjectStore.prototype, 'put', function (...args) {
    if (this.name === 'budget') throw new DOMException('Full', 'QuotaExceededError');
    return put.apply(this, args);
  });
  const unsaved = { ...current, notes: 'Only in memory' };
  await assert.rejects(saveWorkspace(unsaved), /storage is full/);
  assert.deepEqual(await getWorkspace(initial.id), current);
  assert.equal((await listWorkspaceSummaries())[0].revision, current.revision);
  assert.equal(JSON.parse(exportWorkspace(unsaved)).workspaces[0].notes, unsaved.notes);
});

test('storage restrictions still allow export of an unsaved workspace', async () => {
  const row = await sample();
  globalThis.indexedDB = { open() { throw new DOMException('Denied', 'SecurityError'); } };
  await assert.rejects(saveWorkspace(row), /storage is blocked/);
  const text = exportWorkspace(row);
  resetStorage();
  const { workspaces: [restored] } = await importBackup(backup(text));
  assert.equal(restored.revision, 1);
  assert.equal(restored.notes, row.notes);
});

test('a damaged workspace, unsafe link or inconsistent atom mapping invalidates the entire backup', async () => {
  await saveWorkspace(await sample());
  await saveWorkspace(await sample());
  await setFavorite(favorite, true);
  const text = await exportVault();
  resetStorage();
  for (const mutate of [
    data => { data.schemaVersion = 999; },
    data => { data.favorites[0].url = '//example.test/'; },
    (_, w) => { w.schemaVersion = 2; },
    (_, w) => { w.source.links.push({label:'Reading',url:'javascript:alert(1)'}); },
    (_, w) => { w.source.links.push({label:'Reading',url:'https://name:pw@example.test/'}); },
    (_, w) => { w.source.links.push({label:'Reading',url:'blob:http://localhost/file'}); },
    (_, w) => { w.source.entryKey='article:cyclohexane-chair'; },
    (_, w) => { w.source.version='pc-00001f8e00000001-v1'; },
    (_, w) => { w.source.method='PubChem3D · generated conformer'; },
    (_, w) => { w.structure.atoms.reverse(); },
    (_, w) => { w.structure.atoms[1].x += 0.25; },
    (_, w) => { w.structure.unit = null; },
    (_, w) => { w.structure.bonds[0].order = 2; },
    (_, w) => { w.structure.recordIndex = 0; },
    (_, w) => { w.view.rotation = [0, 0, 0, 0]; },
    (_, w) => { w.annotations[0].structureId = 'other'; },
    (_, w) => { w.measurements[0].atomIds = ['a2', 'a2']; },
    (_, w) => { w.selection = ['missing']; },
    (_, w) => { w.attachments.shift(); },
    (_, w) => { w.attachments[0].base64 = btoa('not a molecule'); },
    (_, w) => { w.attachments[1].name = '../report'; },
    (_, w) => { w.attachments[1].base64 = 'ab=='; },
    (_, w) => { w.attachments[1].base64 = '*B=='; },
    (_, w) => { w.script = '<script>1</script>'; }
  ]) {
    const data = JSON.parse(text);
    mutate(data, data.workspaces[1]);
    await assert.rejects(importBackup(backup(refreshChecksum(data))));
  }
  await assert.rejects(importBackup(backup('{broken')), /unreadable/);
  assert.deepEqual(await listWorkspaces(), []);
  assert.deepEqual(await listFavorites(), []);
});

test('library versions bind the exact original bytes, molecule, conformer, guide and references', async () => {
  const bytes=readFileSync('web/content/structures/water.sdf');
  const structure=await parseStructure(bytes.toString(),0,'sdf');
  const ref=Object.values(pins).find(x=>x.mol===structure.id).references[0];
  const w=fromModel({ title:'Water', url:'/molecules/water', structure,
    source:{...ref,links:ref.links.slice(1)},
    attachment:await encodeAttachment(new File([bytes],'water.sdf')) });
  const text=exportWorkspace(w);
  for (const mutate of [
    row=>{ row.source=pins['pc-00001f8e00000001-v1'].references[1]; },
    row=>{ row.source.links[1].url='https://pubchem.ncbi.nlm.nih.gov/compound/8078'; },
    row=>{ row.source.recordKey='compound:cyclohexane'; },
    row=>{ row.source.entryKey='article:cyclohexane-chair'; },
    row=>{ row.source.version='pc-unknown'; },
    row=>{ row.attachments[0].base64=Buffer.from(bytes.toString().replaceAll('\n','\r\n')).toString('base64'); },
  ]) {
    const data=JSON.parse(text);
    mutate(data.workspaces[0]);
    await assert.rejects(importBackup(backup(refreshChecksum(data))), /source|published conformer|library version/i);
    assert.deepEqual(await listWorkspaces(),[]);
  }
  const restored=await importBackup(backup(text));
  assert.deepEqual(restored.workspaces[0].source,ref);
});

test('an imported revision near the integer limit is still editable and recoverable', async () => {
  const file = JSON.parse(exportWorkspace(await sample()));
  file.workspaces[0].revision = Number.MAX_SAFE_INTEGER - 1;
  const {workspaces:[restored]} = await importBackup(backup(refreshChecksum(file)));
  assert.equal(restored.revision, 1);
  const trashed = await saveWorkspace({...restored,deletedAt:new Date().toISOString()});
  assert.equal(trashed.revision, 2);
  assert.equal((await saveWorkspace({...trashed,deletedAt:null})).revision, 3);
});

test('checksum rejects damage to syntactically valid notes or attachment data', async () => {
  assert.equal(crc32(new TextEncoder().encode('123456789')), 'cbf43926');
  const file = JSON.parse(exportWorkspace(await sample()));
  file.workspaces[0].attachments[1].base64 = btoa('still valid');
  await assert.rejects(importBackup(backup(file)), /checksum/);
  refreshChecksum(file);
  file.workspaces[0].notes += 'x';
  await assert.rejects(importBackup(backup(file)), /checksum/);
  assert.equal((await listWorkspaces()).length, 0);
});

test('interrupted database upgrade leaves original rows at version 1 and retries cleanly', async t => {
  const row = { ...await sample(), revision: 1 };
  const request = indexedDB.open(DATABASE, 1);
  request.onupgradeneeded = () => {
    const db = request.result;
    db.createObjectStore('workspaces', { keyPath: 'id' }).add(row);
    db.createObjectStore('favorites', { keyPath: 'key' });
    db.createObjectStore('legacy', { keyPath: 'id' });
    db.createObjectStore('budget').add({
      bytes: new Blob([JSON.stringify(row)]).size + 1, workspaces: 1, favorites: 0, legacy: 0
    }, 'usage');
  };
  (await waitFor(request)).close();
  const add = IDBObjectStore.prototype.add;
  const failure = t.mock.method(IDBObjectStore.prototype, 'add', function (...args) {
    if (this.name === 'summaries') throw new DOMException('Full', 'QuotaExceededError');
    return add.apply(this, args);
  });
  await assert.rejects(listWorkspaceSummaries());
  failure.mock.restore();
  const oldDb = await waitFor(indexedDB.open(DATABASE, 1));
  assert.equal(oldDb.version, 1);
  assert.equal(oldDb.objectStoreNames.contains('summaries'), false);
  assert.deepEqual(await waitFor(oldDb.transaction('workspaces').objectStore('workspaces').get(row.id)), row);
  oldDb.close();
  assert.equal((await listWorkspaceSummaries())[0].id, row.id);
  assert.deepEqual(await getWorkspace(row.id), row);
  assert.equal((await saveWorkspace(row)).revision, 2);
});

test('a late asynchronous write error rolls back every imported row', async t => {
  await saveWorkspace(await sample());
  await saveWorkspace(await sample());
  await setFavorite(favorite, true);
  const file = backup(await exportVault());
  resetStorage();
  const previous = await saveWorkspace(await sample());
  const add = IDBObjectStore.prototype.add;
  t.mock.method(IDBObjectStore.prototype, 'add', function (row) {
    if (this.name === 'favorites') add.call(this, row); // force a real ConstraintError on duplicate
    return add.call(this, row);
  });
  await assert.rejects(importBackup(file), /storage is unavailable/);
  assert.deepEqual(await listWorkspaces(), [previous]);
  assert.deepEqual(await listFavorites(), []);
});

test('old private data migration is atomic, idempotent, scoped, and included in a portable backup', async t => {
  const entries = {
    'chemvault-notes': '[{"id":"1","title":"Note","body":"A private note"}]',
    'chemvault-imported-records': '[{"title":"Private record","body":"Citation","href":"javascript:alert(1)"}]',
    'chemvault-saved': '["ethanol","unmapped"]',
    'chemvault-score': '{"correct":2,"attempted":3,"streak":1}',
    'chemvault-calc-history': 'invalid',
    'chemvault-local-leads': 'excluded personal contact',
    'chemvault-theme': 'dark'
  };
  resetStorage(entries);
  assert.ok(hasLegacyData());
  const index = [reagent, { ...favorite, type: 'compound' }];
  const add = IDBObjectStore.prototype.add;
  const fail = t.mock.method(IDBObjectStore.prototype, 'add', function (...args) {
    if (this.name === 'favorites') throw new DOMException('Full', 'QuotaExceededError');
    return add.apply(this, args);
  });
  await assert.rejects(migrateLegacy(index), /storage is full/);
  fail.mock.restore();
  assert.deepEqual(await listLegacy(), []);
  assert.equal(localStorage.getItem('chemvault-notes'), entries['chemvault-notes']);
  assert.deepEqual(await migrateLegacy(index), { imported: 5, favorites: 1 });
  assert.deepEqual(await migrateLegacy(index), { imported: 0, favorites: 0 });
  assert.deepEqual((await listFavorites()).map(item => item.key), [reagent.key]);
  const history = await listLegacy();
  assert.ok(history.some(item => item.body === 'A private note'));
  assert.ok(history.some(item => item.kind === 'unreadable'));
  assert.ok(history.some(item => item.body === '2 of 3 correct'));
  assert.doesNotMatch(JSON.stringify(history), /javascript:/);
  const text = await exportVault();
  assert.doesNotMatch(text, /excluded personal contact|chemvault-theme/);
  resetStorage();
  await importBackup(backup(text));
  assert.deepEqual(await listLegacy(), history);
  assert.equal(JSON.parse(await exportVault()).legacy.length, 5);
  await setFavorite(reagent, false);
  assert.deepEqual(await listFavorites(), []);
});

test('byte limits and cancellation fail without registering an incomplete backup', async () => {
  const oneMiB = new Blob([new Uint8Array(1024 * 1024)]);
  const exact = new File(Array(5).fill(oneMiB), 'data.bin');
  const item = await encodeAttachment(exact);
  assert.equal(decodeAttachment(item).byteLength, limits.attachment);
  await assert.rejects(encodeAttachment(new File([exact, 'x'], 'extra.bin')), /5 MiB/);
  const w = await sample();
  w.attachments.push(item, item);
  await assert.rejects(saveWorkspace(w), /8 MiB/);
  await assert.rejects(importBackup(new Blob([...Array(64).fill(oneMiB), 'x'])), /64 MiB/);
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(importBackup(backup(exportWorkspace(await sample())), { signal: controller.signal }), { name: 'AbortError' });
  assert.deepEqual(await listWorkspaces(), []);
});

test('older bookmarks resolve when the catalog becomes available without undoing a later removal', async () => {
  resetStorage({ 'chemvault-saved': '["ethanol"]' });
  assert.deepEqual(await migrateLegacy(), { imported: 1, favorites: 0 });
  assert.deepEqual(await migrateLegacy([reagent]), { imported: 0, favorites: 1 });
  await setFavorite(reagent, false);
  assert.deepEqual(await migrateLegacy([reagent]), { imported: 0, favorites: 0 });
  assert.deepEqual(await listFavorites(), []);
});

test('a full vault still permits edits, trash and recovery of capacity', async () => {
  const row = await sample();
  const archive = {
    kind: 'ChemVaultBackup', schemaVersion: 1, favorites: [], legacy: [],
    workspaces: Array.from({ length: limits.workspaces }, () => ({ ...row, id: crypto.randomUUID() }))
  };
  await importBackup(backup(refreshChecksum(archive)));
  await assert.rejects(saveWorkspace(row), /record limit/);
  const list = await listWorkspaceSummaries();
  assert.equal(list.length, limits.workspaces);
  const previous = await getWorkspace(list[0].id);
  const updated = await saveWorkspace({ ...previous, notes: 'Smaller' });
  const trashed = await saveWorkspace({ ...updated, deletedAt: new Date().toISOString() });
  await purgeWorkspace(trashed.id, trashed.revision);
  assert.equal((await saveWorkspace(row)).revision, 1);
  assert.equal((await listWorkspaceSummaries()).length, limits.workspaces);
});

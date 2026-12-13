// Opt-in memory-intensive check. All records live in a new in-memory database.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { IDBFactory } from 'fake-indexeddb';
import { migrate } from '../catalog/migrate.mjs';
import { buildLibrary } from '../content/library.mjs';
import { checkFavorite } from './schema.js';
import {
  decodeAttachment, encodeAttachment, exportVault, getWorkspace, importBackup,
  limits, listWorkspaces, listWorkspaceSummaries, saveWorkspace
} from './index.js';

function draft(model) {
  const { structure, source, attachment, guide } = model;
  const now = new Date().toISOString();
  return {
    schemaVersion: 1, id: crypto.randomUUID(), revision: 0, createdAt: now, updatedAt: now, deletedAt: null,
    title: model.title, structure,
    source: guide ? { ...source, entryKey: guide.key, links: [...source.links, ...guide.sources] } : source,
    view: { mode: '3d', style: 'ball', rotation: [0, 0, 0, 1], zoom: 1, labels: false },
    selection: ['a1'], measurements: [], notes: '', attachments: [attachment],
    annotations: (guide?.examples ?? []).map((row, i) => ({ ...row, id: 'example-' + i, structureId: structure.id }))
  };
}

const raw = JSON.parse(readFileSync('data/public-record-index.json', 'utf8'));
const { records, models } = await buildLibrary(migrate(raw.records).records);
globalThis.indexedDB = new IDBFactory();
for (const { key, title, url } of records) checkFavorite({ key, title, url });
for (const model of models.values()) await saveWorkspace(draft(model));
const before = await listWorkspaces();
assert.equal(before.length, models.size);
const all = new Blob([await exportVault()]);
globalThis.indexedDB = new IDBFactory();
await importBackup(all);
assert.deepEqual(await listWorkspaces(), before);
console.log(records.length, 'valid bookmark targets and', models.size, 'model round trips.');

globalThis.indexedDB = new IDBFactory();
const sample = draft(models.get('compound:cyclohexane'));
const originalBytes = decodeAttachment(sample.attachments[0]).byteLength;
const otherBytes = limits.attachmentBytes - limits.attachment - originalBytes;
sample.attachments.push(
  await encodeAttachment(new File([new Uint8Array(limits.attachment)], 'alpha.bin')),
  await encodeAttachment(new File([new Uint8Array(otherBytes)], 'beta.bin'))
);
let first;
for (let i = 0; i < 5; i++) {
  const saved = await saveWorkspace({ ...sample, id: crypto.randomUUID() });
  first ??= saved;
}
await assert.rejects(saveWorkspace(sample), /64 MiB/);
assert.equal((await listWorkspaceSummaries()).length, 5);
const resized = await saveWorkspace({ ...first, attachments: first.attachments.slice(0, 1) });
const last = await saveWorkspace(sample);
const full = new Blob([await exportVault()]);
assert.ok(full.size > 50 * 1024 * 1024 && full.size < limits.backup);
await assert.rejects(importBackup(full), /64 MiB/);
assert.equal((await listWorkspaceSummaries()).length, 6);
globalThis.indexedDB = new IDBFactory();
await importBackup(full);
assert.equal((await listWorkspaceSummaries()).length, 6);
assert.deepEqual(await getWorkspace(first.id), resized);
assert.deepEqual(await getWorkspace(last.id), last);
console.log(full.size, 'byte restore, atomic overflow refusal and space recovery passed.');

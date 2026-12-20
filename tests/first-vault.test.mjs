import assert from 'node:assert/strict';
import { test } from 'node:test';
import { workItem } from '../web/ui/vault.js';
import { savedURL } from '../web/ui/common.js';

const row = {
  id: '76cef7b1-a262-45eb-8b35-e011c9ae35a7', title: 'Caffeine',
  method: 'PubChem3D · generated conformer', atomCount: 24,
  updatedAt: '2026-12-20T00:00:00.000Z',
};

test('Open and the workspace name keep the same local target and the original row index', () => {
  const item = workItem(row, 7);
  const links = [...item.matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>/g)];
  assert.deepEqual(links.map(link => link[1]), [savedURL(row.id), savedURL(row.id)]);
  assert.match(item, /data-index="7"/);
  assert.match(item, /<a [^>]*>Caffeine<\/a>/);
  assert.match(item, /<a [^>]*aria-label="Open Caffeine"[^>]*>Open\b/);
  assert.match(item, /data-action="rename" aria-describedby="vault-title-7"/);
  assert.match(item, /id="vault-title-7"/);
  assert.match(item, /aria-label="Export Caffeine"/);
  assert.match(item, /aria-label="Move Caffeine to trash"/);
});

test('the workspace name stays escaped in the Open label and out of the URL', () => {
  const item = workItem({ ...row, title: 'A "trial" & <img src=x>' }, 0);
  assert.match(item, /aria-label="Open A &quot;trial&quot; &amp; &lt;img src=x&gt;"/);
  assert.doesNotMatch(item, /<img|href="[^"]*trial/);
});

test('trash offers restore and permanent deletion only, without a workspace link', () => {
  const item = workItem({ ...row, deletedAt: row.updatedAt }, 1);
  assert.doesNotMatch(item, /<a\b|#workspace=|vault-open/);
  assert.deepEqual([...item.matchAll(/data-action="([^"]+)"/g)].map(m => m[1]), ['restore', 'purge']);
});

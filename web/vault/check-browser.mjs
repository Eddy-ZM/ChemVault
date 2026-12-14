import { workerURL } from '../worker-url.js';
// Isolated real IndexedDB + module worker contract check, independent of the UI.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { build } from 'esbuild';
import { chromium, firefox, webkit } from 'playwright';
import pins from '../content/structure-sources.json' with { type:'json' };

const { outputFiles } = await build({
  entryPoints: ['web/vault/index.js', 'web/vault/worker.js', 'web/chem/index.js', 'web/chem/worker.js'],
  outbase: 'web', outdir: 'v1', bundle: true, format: 'esm', splitting: true, write: false, minify: true
});
const assets = new Map(outputFiles.map(f => ['/' + path.relative(process.cwd(), f.path).replaceAll('\\', '/'), f.contents]));
const csp = readFileSync('_headers', 'utf8').match(/^\s*Content-Security-Policy:\s*(.*)$/mi)?.[1];
assert.ok(csp);
const server = createServer((req, res) => {
  res.setHeader('Content-Security-Policy', csp);
  const kind = ['chem', 'vault'].find(name => req.url === workerURL(name));
  const key = kind ? '/v1/' + kind + '/worker.js' : req.url;
  if (req.url === '/') {
    res.setHeader('Content-Type', 'text/html;charset=utf-8');
    return res.end('<!doctype html><html lang="en"><title>Local vault test</title></html>');
  }
  if (!assets.has(key)) return res.writeHead(404).end();
  res.setHeader('Content-Type', 'text/javascript');
  res.end(assets.get(key));
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = 'http://127.0.0.1:' + server.address().port;
const example = readFileSync('web/content/structures/cyclohexane.sdf', 'utf8');

async function writeExample({example,source}) {
  const v = await import('/v1/vault/index.js');
  const c = await import('/v1/chem/index.js');
  const file = new File([example], 'chair.sdf');
  const structure = await c.readStructure(file);
  const now = new Date().toISOString();
  const note = await v.saveWorkspace({
    schemaVersion: 1, id: crypto.randomUUID(), revision: 0, createdAt: now, updatedAt: now, deletedAt: null,
    title: 'Cyclohexane', structure,
    source,
    view: { mode: '3d', style: 'ball', rotation: [0, 0.6, 0.8, 0], zoom: 1.8, labels: true },
    selection: ['a1', 'a2'], measurements: [{ id: 'dist', structureId: structure.id, atomIds: ['a1', 'a2'] }],
    annotations: [{ id: 'mark', structureId: structure.id, atomIds: ['a1'], text: 'Annotation' }],
    notes: 'Portable notes α',
    attachments: [
      await v.encodeAttachment(file),
      await v.encodeAttachment(new File([new Uint8Array([255, 0, 127])], 'data.bin'))
    ]
  });
  localStorage.setItem('chemvault-notes', JSON.stringify([{ title: 'Earlier', body: 'Old note' }]));
  await v.migrateLegacy();
  await v.setFavorite({ key: 'article:cyclohexane-chair', title: 'Chair', url: '/knowledge/cyclohexane-chair' }, true);
  const text = await v.exportVault();
  const worker = window.Worker;
  let fallback;
  try {
    window.Worker = undefined;
    fallback = await v.exportVault();
  } finally {
    window.Worker = worker;
  }
  const put = IDBObjectStore.prototype.put;
  let quota = false;
  IDBObjectStore.prototype.put = function (...args) {
    if (this.name === 'budget') throw new DOMException('Quota', 'QuotaExceededError');
    return put.apply(this, args);
  };
  try {
    await v.saveWorkspace({ ...note, notes: 'Should fail' });
  } catch (error) {
    quota = error.message.includes('storage is full');
  } finally {
    IDBObjectStore.prototype.put = put;
  }
  return { text, quota, note, matchesFallback: text === fallback };
}

async function restoreExample(text) {
  const v = await import('/v1/vault/index.js');
  const file = new File([text], 'backup.cvault');
  const abort = new AbortController();
  const first = v.importBackup(file, { signal: abort.signal });
  abort.abort();
  const aborted = await first.then(() => false, error => error.name === 'AbortError');
  const damaged = JSON.parse(text);
  damaged.workspaces[0].structure.atoms[0].x = 99;
  const rejected = await v.importBackup(new Blob([JSON.stringify(damaged)]))
    .then(() => false, error => error.message.includes('checksum'));
  const count = (await v.listWorkspaces()).length;
  await v.importBackup(file);
  const [summary] = await v.listWorkspaceSummaries();
  const note = await v.getWorkspace(summary.id);
  return {
    aborted, rejected, count, note, summary, bytes: [...v.decodeAttachment(note.attachments[1])],
    history: await v.listLegacy(), stars: await v.listFavorites()
  };
}

async function run(engine, prior) {
  const browser = await engine.launch({ headless: true });
  const errors = [];
  async function openFresh() {
    const context = await browser.newContext();
    const page = await context.newPage();
    page.on('pageerror', e => errors.push(e.message));
    page.on('request', r => { if (new URL(r.url()).origin !== origin) errors.push('External request'); });
    await page.goto(origin);
    return page;
  }
  try {
    const page = await openFresh();
    const saved = await page.evaluate(writeExample, {example,source:pins['pc-00001f8e00000001-v1'].references[1]});
    assert.equal(saved.quota, true);
    assert.equal(saved.matchesFallback, true);
    await page.reload();
    const refreshed = await page.evaluate(async id => (await import('/v1/vault/index.js')).getWorkspace(id), saved.note.id);
    assert.deepEqual(refreshed, saved.note);
    await page.context().close();
    for (const source of prior ? [saved, prior] : [saved]) {
      const fresh = await openFresh();
      const restored = await fresh.evaluate(restoreExample, source.text);
      assert.equal(restored.count, 0);
      assert.equal(restored.aborted, true);
      assert.equal(restored.rejected, true);
      assert.deepEqual(restored.bytes, [255, 0, 127]);
      assert.deepEqual(restored.note, source.note);
      assert.equal(restored.summary.revision, source.note.revision);
      assert.equal(restored.summary.atomCount, 18);
      assert.equal(restored.history[0].body, 'Old note');
      assert.equal(restored.stars[0].key, 'article:cyclohexane-chair');
      await fresh.context().close();
    }
    assert.deepEqual(errors, []);
    console.log(engine.name(), browser.version(), 'saved, rolled back, refreshed and restored a portable backup in fresh storage.');
    return saved;
  } finally {
    await browser.close();
  }
}

try {
  const baseline = await run(chromium);
  await run(firefox, baseline);
  await run(webkit, baseline);
} finally {
  server.close();
}

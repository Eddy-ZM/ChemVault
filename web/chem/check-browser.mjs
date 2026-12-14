import { workerURL } from '../worker-url.js';
// Standalone cross-engine contract check. No generated assets, uploads or DB.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { basename } from 'node:path';
import { build } from 'esbuild';
import { chromium, firefox, webkit } from 'playwright';
import { parseStructure } from './parse.js';

const dir = new URL('../content/structures/', import.meta.url);
const inputs = readdirSync(dir).filter(name => name.endsWith('.sdf')).sort().map(name => ({
  name, text: readFileSync(new URL(name, dir), 'utf8'),
}));
const expected = [];
for (const { name, text } of inputs) {
  const structure = await parseStructure(text, 0, 'sdf');
  assert.equal(structure.layout?.length, structure.atoms.length, name);
  expected.push(structure);
}
const csp = readFileSync('_headers', 'utf8').match(/^\s*Content-Security-Policy:\s*(.*)$/mi)?.[1];
assert(csp, 'Missing site CSP');
const { outputFiles } = await build({
  entryPoints: ['web/chem/index.js', 'web/chem/worker.js'],
  format: 'esm', platform: 'browser', minify: true, bundle: true, write: false, outdir: 'in-memory',
});
const assets = new Map(outputFiles.map(file => ['/v1/chem/' + basename(file.path), file.contents]));
const server = createServer((req, res) => {
  res.setHeader('Content-Security-Policy', csp);
  const kind = ['chem', 'vault'].find(name => req.url === workerURL(name));
  const key = kind ? '/v1/' + kind + '/worker.js' : req.url;
  if (assets.has(key)) {
    res.setHeader('Content-Type', 'text/javascript');
    res.end(assets.get(key));
  } else if (req.url === '/') {
    res.setHeader('Content-Type', 'text/html');
    res.end('<!doctype html><html lang="en"><title>Structure reader test</title><body></body></html>');
  } else {
    res.writeHead(404).end();
  }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = 'http://127.0.0.1:' + server.address().port;

async function verifyBrowser(engine) {
  const browser = await engine.launch({ headless: true });
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', req => {
      if (new URL(req.url()).origin !== origin) errors.push('Unexpected external request');
    });
    await page.goto(origin);
    const result = await page.evaluate(async (files) => {
      const { parseFile, readStructure, measure, exportStructure } = await import('/v1/chem/index.js');
      const structures = [];
      for (const { name, text } of files) {
        const input = new File([text], name);
        structures.push(await readStructure(input));
      }
      const sample = name => files.find(file => file.name === name).text;
      const multi = new File([sample('caffeine.sdf'), sample('cyclohexane.sdf')], 'two.sdf');
      const { records } = await parseFile(multi);
      const selected = await readStructure(multi, 1);
      const roundTrip = await readStructure(new File([exportStructure(selected, 'mol')], 'sample.mol'));
      async function failure(task) {
        try { await task(); } catch (error) { return error.name + ' ' + error.message; }
        throw new Error('The invalid or cancelled operation unexpectedly succeeded.');
      }
      const controller = new AbortController();
      const abort = failure(() => readStructure(multi, 0, { signal: controller.signal }));
      controller.abort();
      const malformed = new File([new Uint8Array([0xff, 0])], 'broken.sdf');
      const oversized = new File([new Uint8Array(2 * 1024 * 1024 + 1)], 'excess.mol');
      const valid = sample('cyclohexane.sdf');
      const exactStart = valid.slice(0, valid.lastIndexOf('$$$$')) + '> <Test>\n';
      const tail = '\n\n$$$$\n';
      const atLimit = new File([exactStart, 'x'.repeat(2 * 1024 * 1024 -
        new Blob([exactStart, tail]).size), tail], 'limit.sdf');
      const edge = await readStructure(atLimit);
      const many = await parseFile(new File([valid.repeat(100)], 'many.sdf'));
      return {
        structures, records, selected, roundTrip,
        angle: measure(selected, ['a2', 'a1', 'a3']),
        distance: measure(selected, ['a1', 'a2']),
        cancel: await abort, malformed: await failure(() => parseFile(malformed)),
        oversized: await failure(() => parseFile(oversized)), edgeId: edge.id, count: many.records.length,
      };
    }, inputs);
    for (const [i, reference] of expected.entries()) {
      assert.deepEqual(result.structures[i], reference, engine.name() + ' ' + inputs[i].name);
    }
    assert.deepEqual(result.records, [{ index: 0, title: '2519' }, { index: 1, title: '8078' }]);
    const chair = expected[inputs.findIndex(input => input.name === 'cyclohexane.sdf')];
    assert.deepEqual(result.selected, { ...chair, recordIndex: 1 });
    for (const key of ['id', 'dimension', 'unit', 'mol', 'atoms', 'bonds', 'layout']) {
      assert.deepEqual(result.roundTrip[key], chair[key], key);
    }
    assert(Math.abs(result.distance - 1.526375698) < 1e-8);
    assert(Math.abs(result.angle - 111.635960746) < 1e-8);
    assert.match(result.cancel, /^AbortError/);
    assert.match(result.malformed, /UTF-8/);
    assert.match(result.oversized, /2 MiB/);
    assert.equal(result.edgeId, chair.id);
    assert.equal(result.count, 100);
    if (engine === chromium) {
      // Simulate a worker that starts but never returns data. Exercise the real
      // deadline in a browser independently of the unit-test mock timer.
      await page.route(/\/v1\/chem\/worker\.js\?v=\d+\.\d+\.\d+$/, route => route.fulfill({
        contentType: 'text/javascript', body: 'self.onmessage = () => {};',
      }), { times: 1 });
      const timeout = await page.evaluate(async (text) => {
        const { parseFile } = await import('/v1/chem/index.js');
        const start = performance.now();
        try { await parseFile(new File([text], 'timeout.sdf')); }
        catch (error) { return { elapsed: performance.now() - start, message: error.message }; }
        throw new Error('Expected the stalled worker to time out.');
      }, inputs[0].text);
      assert.match(timeout.message, /15 seconds/);
      assert(timeout.elapsed >= 14990);
      console.log('Stalled worker released after', Math.round(timeout.elapsed), 'ms.');
    }
    assert.deepEqual(errors, []);
    console.log(engine.name(), browser.version(), expected.length, 'structures matched Node. Multi-record, MOL, geometry, file limits, errors and abort passed.');
  } finally {
    await browser.close();
  }
}

try {
  for (const engine of [chromium, firefox, webkit]) await verifyBrowser(engine);
} finally {
  server.close();
}

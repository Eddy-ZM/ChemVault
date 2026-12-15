// Exercise the built workbench with public data and synthetic files only.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';
import { measure } from '../chem/index.js';
import { parseStructure } from '../chem/parse.js';

const baseURL = process.env.CV_PREVIEW || 'http://127.0.0.1:8788';
const origin = new URL(baseURL).origin;
assert(['127.0.0.1','localhost','[::1]'].includes(new URL(baseURL).hostname),'Use a loopback preview');
const out = path.resolve('.cache/rebuild/structure');
await fs.mkdir(out, { recursive: true });
const marker = 'CV_LOCAL_PROBE_6709';
const note = marker + ' · α notes <em id="private-mark">typed text</em>';
const annotation = 'Drawing only · ' + marker;
const fixture = (name, text) => ({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(text) });
const raw = async name => fs.readFile('web/content/structures/' + name + '.sdf', 'utf8');
const water = await raw('water');
const multi = fixture('two.sdf', (await raw('caffeine')) + water);
// Isotope labels and a stereobond make loss of chemistry on round-trip visible.
const flat = fixture('drawing.mol', [
  '\uFEFF' + marker + ' <em id="title-mark">drawing</em>',
  '  ChemTest01012500002D', '',
  '  4  3  0  0  1  0  0  0  0  0999 V2000',
  '    1.7321   -0.5000    0.0000 C   0  0  0  0  0  0  0  0  0  7  0  0',
  '    0.8660    0.0000    0.0000 C   0  0  0  0  0  0  0  0  0  0  0  0',
  '    0.8660    1.0000    0.0000 F   0  0  0  0  0  0  0  0  0  0  0  0',
  '    0.0000   -0.5000    0.0000 H   0  0  0  0  0  0  0  0  0  0  0  0',
  '  1  2  1  0  0  0  0', '  2  3  1  0  0  0  0', '  2  4  1  6  0  0  0',
  'M  ISO  2   1  13   4   2', 'M  END', '',
].join('\r\n'));
const expectedFlat = await parseStructure(flat.buffer.toString());
const expectedWater = await parseStructure(multi.buffer.toString(), 1, 'sdf');
const browser = await chromium.launch();
const report = {
  browser: 'Chromium ' + browser.version(), rejected: [], roundTrips: [],
  webgl: {}, externalRequests: 0, privateRequests: 0, writesToServer: 0, pageErrors: 0,
};
let page;
const button = name => page.getByRole('button', { name, exact: true });
const click = name => button(name).click();
const field = id => page.locator('#' + id);
const screenshot = name => page.screenshot({ path: path.join(out, name + '.png'), fullPage: true });
const dialog = () => page.getByRole('dialog');

async function start(mode = 'normal', file = false) {
  await page?.context().close();
  page = await browser.newPage({ baseURL, acceptDownloads: true, viewport: { width: 1440, height: 960 } });
  page.setDefaultTimeout(18000);
  page.on('pageerror', error => { report.pageErrors++; console.error(error.message); });
  await page.context().route('**/*', async route => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin !== origin) {
      report.externalRequests++;
      return route.abort();
    }
    if (!['GET', 'HEAD'].includes(req.method())) {
      report.writesToServer++;
      return route.abort();
    }
    if ([req.url(), req.postData(), ...Object.values(req.headers())].some(value => value?.includes(marker))) {
      report.privateRequests++;
      return route.abort();
    }
    await route.continue();
  });
  if (mode !== 'normal') {
    await page.addInitScript(mode => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
        if (kind.includes('webgl') || mode === 'no-canvas' && kind === '2d') return null;
        return original.call(this, kind, ...args);
      };
    }, mode);
  }
  const response = await page.goto('/workbench' + (file ? '?open=file' : ''));
  assert.equal(response.status(), 200);
  await field(file ? 'local-file' : 'notes').waitFor();
}

async function upload(file) {
  await field('local-file').setInputFiles(file);
  await click('Open file');
}

async function checkOpened(structure) {
  await dialog().waitFor({ state: 'hidden' });
  await field('save-state').filter({ hasText: 'Unsaved changes' }).waitFor();
  assert.equal(await field('work-title').inputValue(), structure.title);
  assert.equal(await page.locator('[data-atom]').count(), structure.atoms.length);
  assert.equal(await page.locator('#title-mark, #private-mark').count(), 0);
}

async function saveAndReload() {
  await click('Save');
  const saved = () => field('save-state').filter({ hasText: 'Saved in this browser' }).waitFor();
  await saved();
  assert.match(page.url(), /#workspace=/);
  await page.reload();
  await saved();
  assert.equal(await field('notes').inputValue(), note);
  assert.equal(await page.locator('#private-mark').count(), 0);
}

async function download(format, name) {
  await click('Export');
  const label = format === 'cvault' ? 'Download workspace (.cvault)' : 'Download ' + format.toUpperCase();
  const [transfer] = await Promise.all([page.waitForEvent('download'), click(label)]);
  const file = path.join(out, name + '.' + format);
  assert.equal(path.extname(transfer.suggestedFilename()), '.' + format);
  await transfer.saveAs(file);
  return file;
}

async function backup(name) {
  const data = JSON.parse(await fs.readFile(await download('cvault', name), 'utf8'));
  assert.equal(data.workspaces.length, 1);
  return data.workspaces[0];
}

async function roundTrip(before, format) {
  const file = await download(format, 'export');
  const content = await fs.readFile(file, 'utf8');
  assert.equal(content, before.structure[format]);
  assert(!content.includes(note));
  await start('normal', true);
  await upload(file);
  await checkOpened(before.structure);
  const after = await backup('reopened-' + format);
  assert.deepEqual(after.structure, { ...before.structure, recordIndex: 0 });
  assert.equal(after.notes, '');
  assert.deepEqual(after.annotations, []);
  assert.deepEqual(after.measurements, []);
  assert.deepEqual(Buffer.from(after.attachments[0].base64, 'base64'), Buffer.from(content));
  report.roundTrips.push({ format, dimension: after.structure.dimension, atoms: after.structure.atoms.length,
    bonds: after.structure.bonds.length, identicalSourceAndGeometry: true });
}

async function checkFiles() {
  await start();
  await field('notes').fill(note);
  await click('Open');
  await click('Cancel');
  assert.equal(await field('notes').inputValue(), note);
  await click('Open');
  await click('Choose file');
  // Delay one reader startup so cancellation is reproducible. The next attempt
  // must be able to use the reader again and the original edits must survive.
  // Pages builds pin workers to their commit. Local builds without a
  // commit variable use the shared release version.
  const reader = /\/v1\/chem\/worker\.js\?v=(?:[a-f0-9]{12}|\d+\.\d+\.\d+)$/;
  const requested = page.waitForResponse(reader);
  await page.route(reader, async route => {
    const commit=process.env.CF_PAGES_COMMIT_SHA?.match(/^[a-f0-9]{12}/i)?.[0];
    if (commit) assert.equal(new URL(route.request().url()).searchParams.get('v'),commit);
    const response = await route.fetch();
    assert.equal(response.status(), 200);
    const body = 'await new Promise(r => setTimeout(r, 5000));\n' + await response.text();
    await route.fulfill({ contentType: 'text/javascript', body });
  }, { times: 1 });
  await upload(multi);
  await requested;
  await page.locator('dialog[aria-busy=true]').waitFor();
  assert(await button('Open file').isDisabled());
  await screenshot('reading');
  await click('Cancel');
  await dialog().waitFor({ state: 'hidden' });
  assert.equal(await field('notes').inputValue(), note);
  await click('Open');
  await click('Choose file');
  report.cancelKeptUnsavedNotes = true;
  const invalid = [
    ['unknown.xyz', '1\nTest\nC 0 0 0', /\.mol or \.sdf/],
    ['empty.mol', '', /empty/],
    ['broken.mol', 'damaged', /V2000/],
    ['unsupported.mol', expectedFlat.mol.replace('V2000', 'V3000'), /V3000/],
    ['missing.mol', expectedFlat.mol.replace('1.7321', '      '), /coordinates/],
    ['incomplete.sdf', water.slice(0, water.lastIndexOf('$$$$')), /separate/],
    ['oversize.sdf', Buffer.alloc(2 * 1024 * 1024 + 1), /2 MiB/],
    ['too-many.sdf', water.repeat(101), /100 records/],
    ['atom-limit.mol', expectedFlat.mol.replace('  4  3', '501  3'), /500 atoms/],
  ];
  for (const [name, text, reason] of invalid) {
    await upload(fixture(name, text));
    const error = dialog().locator('[role=status][data-tone=error]');
    await error.waitFor();
    assert.match(await error.innerText(), reason);
    assert(await button('Open file').isEnabled());
    assert.equal(await field('notes').inputValue(), note);
    assert.match(await field('save-state').innerText(), /Unsaved/);
    report.rejected.push(name);
    if (name === 'missing.mol') await screenshot('missing-coordinates');
  }
  await upload(flat);
  await checkOpened(expectedFlat);
  assert(await button('3D').isDisabled());
  assert(await button('Measure').isDisabled());
  assert.match(await field('view-help').innerText(), /No 3D coordinates/);
  // Select once in the drawing and once in the equivalent atom list.
  const fluorine = page.locator('.viewer svg text').getByText('F', { exact: true });
  const box = await fluorine.boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await click('Select C2');
  assert.equal(await field('selection').innerText(), 'F3–C2');
  assert(await button('Measure').isDisabled());
  await click('Annotate');
  await field('label-text').fill(annotation);
  await dialog().getByRole('button', { name: 'Add annotation' }).click();
  await field('notes').fill(note);
  await saveAndReload();
  assert.match(await field('annotations').innerText(), /Drawing only/);
  assert.equal(await field('selection').innerText(), 'F3–C2');
  assert(await button('Measure').isDisabled());
  await screenshot('drawing');
  const drawing = await backup('drawing');
  assert.deepEqual(drawing.structure, expectedFlat);
  assert.deepEqual(drawing.measurements, []);
  assert.deepEqual(drawing.annotations[0].atomIds, ['a3', 'a2']);
  assert.equal(drawing.annotations[0].text, annotation);
  assert.deepEqual(Buffer.from(drawing.attachments[0].base64, 'base64'), flat.buffer);
  await roundTrip(drawing, 'mol');

  await start('normal', true);
  await upload(multi);
  const choice = page.getByLabel('Choose a record');
  await choice.waitFor();
  assert.deepEqual(await choice.locator('option').allTextContents(), ['1 · 2519', '2 · 962']);
  await choice.selectOption('1');
  await screenshot('multiple');
  await click('Open selected record');
  await checkOpened(expectedWater);
  await click('Select H2');
  await click('Select O1');
  await click('Select H3');
  await click('Measure');
  const angle = measure(expectedWater, ['a2', 'a1', 'a3']).toFixed(3) + '°';
  assert((await field('measurements').innerText()).includes(angle));
  await field('notes').fill(note);
  await saveAndReload();
  const selected = await backup('two-records');
  assert.deepEqual(selected.structure, expectedWater);
  assert.deepEqual(selected.measurements[0].atomIds, ['a2', 'a1', 'a3']);
  assert.deepEqual(Buffer.from(selected.attachments[0].base64, 'base64'), multi.buffer);
  await start('normal', true);
  await upload(path.join(out, 'two-records.cvault'));
  await page.waitForURL(/#workspace=/);
  await field('measurements').filter({ hasText: angle }).waitFor();
  assert.equal(await field('notes').inputValue(), note);
  assert.deepEqual(await backup('multi-restored'), selected);
  report.multiRecord = { count: 2, selected: 2, originalBytes: multi.buffer.length,
    angle, wholeWorkspaceRestoredInNewContext: true };
  await roundTrip(selected, 'sdf');
}

async function checkRendering(mode) {
  await start(mode);
  await page.waitForFunction(() => !document.querySelector('.viewer canvas:nth-child(2)').hidden ||
    document.querySelector('#view-warning').textContent);
  await field('notes').fill(note);
  await click('Select C1');
  if (mode === 'normal') {
    const capability = await page.evaluate(() => {
      const gpu = document.querySelector('.viewer canvas:nth-child(2)');
      const gl = !gpu.hidden && gpu.getContext('webgl2');
      if (!gl) return { available: false };
      const info = gl.getExtension('WEBGL_debug_renderer_info');
      const software = info ? /swiftshader|llvmpipe/i.test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : null;
      const extension = gl.getExtension('WEBGL_lose_context');
      extension?.loseContext();
      return { available: true, software, lossTriggered: !!extension };
    });
    Object.assign(report.webgl, capability);
    if (!capability.lossTriggered) {
      report.webgl.contextLoss = 'Unavailable in this Chromium build';
      return;
    }
  }
  if (mode === 'no-canvas') {
    await page.locator('.viewer svg text').first().waitFor();
    assert(await button('Measure').isDisabled());
    assert.equal(await button('2D').getAttribute('aria-pressed'), 'true');
    assert(await button('3D').isDisabled());
    assert.match(await field('view-warning').innerText(), /3D display is unavailable/);
    assert.doesNotMatch(await field('view-help').innerText(), /Switch to 3D/);
    report.webgl.bothCanvasAPIsDisabled = 'SVG retained with 3D unavailable';
  } else {
    await field('view-warning').filter({ hasText: /software/i }).waitFor();
    const cpu = page.locator('.viewer canvas').first();
    await cpu.waitFor();
    assert(await cpu.evaluate(c => c.getContext('2d').getImageData(0, 0, c.width, c.height).data.some(v => v)));
    // A marked atom must still be hit-testable at its rendered screen position.
    const ring = page.locator('.viewer svg circle').first();
    const before = await ring.boundingBox();
    const x = before.x + before.width / 2, y = before.y + before.height / 2;
    await page.mouse.click(x, y);
    assert.equal(await field('selection').innerText(), 'No atoms selected');
    await page.mouse.click(x, y);
    assert.equal(await field('selection').innerText(), 'C1');
    await page.mouse.down();
    await page.mouse.move(x + 28, y - 10, { steps: 6 });
    await page.mouse.up();
    await page.waitForFunction(x => {
      const box = document.querySelector('.viewer svg circle')?.getBoundingClientRect();
      return box && Math.abs(box.x + box.width / 2 - x) > 3;
    }, x);
    assert.equal(await field('selection').innerText(), 'C1');
    await click('Rotate left');
    await click('Zoom in');
    await click('Select C2');
    await click('Measure');
    assert.match(await field('measurements').innerText(), /1\.5264 Å/);
    report.webgl[mode === 'normal' ? 'contextLoss' : 'initiallyDisabled'] =
      'Software view, pointer selection, rotation, measurement, backup and save retained';
  }
  assert.equal(await field('notes').inputValue(), note);
  const label = mode === 'normal' ? 'context-loss' : mode;
  await screenshot(label);
  const current = await backup(label);
  assert.equal(current.notes, note);
  assert.equal(current.selection[0], 'a1');
  assert.equal(current.view.zoom, mode === 'no-canvas' ? 1 : 1.16);
  assert.deepEqual(Buffer.from(current.attachments[0].base64, 'base64'), await fs.readFile('web/content/structures/cyclohexane.sdf'));
  await saveAndReload();
  assert.equal(await field('selection').innerText(), mode === 'no-canvas' ? 'C1' : 'C1–C2');
}

try {
  await checkFiles();
  for (const mode of ['normal', 'no-webgl', 'no-canvas']) await checkRendering(mode);
  assert.equal(report.externalRequests, 0);
  assert.equal(report.privateRequests, 0);
  assert.equal(report.writesToServer, 0);
  assert.equal(report.pageErrors, 0);
  await fs.writeFile(path.join(out, 'results.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(report);
} catch (error) {
  if (page && !page.isClosed()) await screenshot('failure');
  throw error;
} finally {
  await browser.close();
}

// Chromium UI recovery checks. Only Playwright's disposable profiles are used.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';

const baseURL = process.env.CV_PREVIEW || 'http://127.0.0.1:8788';
const origin = new URL(baseURL).origin;
assert(['127.0.0.1','localhost','[::1]'].includes(new URL(baseURL).hostname),'Use a loopback preview');
const target = path.resolve('.cache/rebuild/recovery');
await fs.mkdir(target, { recursive: true });
const browser = await chromium.launch({ headless: true });
const report = { engine: 'chromium', version: browser.version(), origin, passed: [], screenshots: [], errors: [] };
const savedNote = 'Saved reference · chair geometry';
const quotaNote = 'Edits after the first save · β';
const blockedNote = 'Offline recovery · Δ';
const title = 'Local geometry notebook';
const renamed = 'Renamed geometry notebook';
const discarded = 'Temporary workspace in Trash';
const attachment = { name: 'geometry.dat', mimeType: 'application/octet-stream', buffer: Buffer.from([0, 255, 42, 10, 128]) };
const legacy = {
  'chemvault-notes': JSON.stringify([{ id: '17', title: 'Earlier notebook', body: 'Private note <img src=x onerror=alert(1)>' }]),
  'chemvault-imported-records': JSON.stringify([{ id: 'pubchem-2519', title: 'Caffeine · previous private citation', body: 'Private imported citation' }]),
  'chemvault-saved': JSON.stringify(['ethanol']),
  'chemvault-local-leads': 'excluded-test-fixture'
};
let active;

function pass(scenario) {
  report.passed.push(scenario);
  console.log('PASS', scenario);
}

async function shot(page, name) {
  const file = name + '.png';
  // The external sprite can finish loading after the list is interactive.
  if (name !== 'failure') {
    await page.waitForFunction(() => [...document.querySelectorAll('button svg use')].every(use =>
      !use.closest('svg').getClientRects().length || use.getBBox().width || use.getBBox().height));
  }
  await page.screenshot({ path: path.join(target, file), fullPage: true });
  report.screenshots.push(file);
}

async function fresh() {
  const context = await browser.newContext({ baseURL, acceptDownloads: true, viewport: { width: 1440, height: 960 } });
  context.setDefaultTimeout(12000);
  context.on('page', page => page.on('pageerror', error => report.errors.push(error.message)));
  await context.route('**/*', async route => {
    const req = route.request();
    const url = req.url();
    const privateValues = [savedNote, quotaNote, blockedNote, title, renamed, attachment.name, 'Private imported citation'];
    if (new URL(url).origin !== origin) report.errors.push('Unexpected request outside the local origin');
    else if (req.method() !== 'GET' && req.method() !== 'HEAD') report.errors.push('Unexpected data submission');
    else if (privateValues.some(value => url.includes(value) || url.includes(encodeURIComponent(value)))) {
      report.errors.push('A private value appeared in a request URL');
    } else return route.continue();
    await route.abort();
  });
  return context;
}

const button = (root, name) => root.getByRole('button', { name, exact: true });
const link = (root, name) => root.getByRole('link', { name, exact: true });
const dialog = page => page.getByRole('dialog');
const notes = page => page.getByRole('textbox', { name: 'Notes', exact: true });
const main = page => page.getByRole('main');
const inputName = root => root.getByRole('textbox', { name: 'Workspace name', exact: true });
const status = (root, text) => root.getByRole('status').filter({ hasText: text }).first().waitFor();
const section = (page, name, count) => button(page.getByRole('group', { name: 'My Vault sections' }), name + ' ' + count);
const vaultLink = page => link(page.getByRole('navigation', { name: 'Main navigation' }), 'My Vault');

async function go(page, url) {
  active = page;
  const response = await page.goto(url);
  assert.equal(response?.status(), 200, 'Expected a working preview at ' + url);
}

async function download(page, trigger, name) {
  const [file] = await Promise.all([page.waitForEvent('download'), trigger.click()]);
  const dest = path.join(target, name);
  await file.saveAs(dest);
  return fs.readFile(dest);
}

async function backup(page, name, full = false) {
  await button(main(page), full ? 'Export full backup' : 'Export').click();
  const trigger = button(dialog(page), full ? 'Download backup' : 'Download workspace (.cvault)');
  const data = await download(page, trigger, name + '.cvault');
  const result = JSON.parse(data);
  assert.equal(result.schemaVersion, 1);
  assert.equal(result.kind, full ? 'ChemVaultBackup' : 'ChemVaultWorkspace');
  return result;
}

async function upload(page, name, expectedError) {
  await button(main(page), 'Import backup').click();
  const dlg = dialog(page);
  await dlg.locator('input[type=file]').setInputFiles(path.join(target, name + '.cvault'));
  await button(dlg, 'Import backup').click();
  if (expectedError) {
    await status(dlg, expectedError);
    await shot(page, name);
    await button(dlg, 'Cancel').click();
  }
  await dlg.waitFor({ state: 'hidden' });
  if (!expectedError) await status(main(page), /Imported \d+ workspace/i);
}

// Throw after earlier writes were queued. A successful first put must not be
// mistaken for a committed save when the transaction subsequently aborts.
function failQuota(once = false) {
  const put = IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put = function (...args) {
    if (this.name === 'budget') {
      if (once) IDBObjectStore.prototype.put = put;
      throw new DOMException('Simulated quota', 'QuotaExceededError');
    }
    return put.apply(this, args);
  };
}

async function failedSave(page, note, warning) {
  await notes(page).fill(note);
  await button(main(page), 'Save').click();
  await status(main(page), /Save failed/i);
  await status(page, warning);
  assert.equal(await notes(page).inputValue(), note);
  assert.equal(await main(page).getByText('Saved in this browser', { exact: true }).count(), 0);
}

async function retrySave() {
  const context = await fresh();
  const page = await context.newPage();
  await go(page, '/workbench');
  await page.evaluate(failQuota, true);
  await failedSave(page, quotaNote, /storage is full/i);
  const save = button(main(page), 'Save');
  await save.focus();
  await page.keyboard.press('Enter');
  await status(main(page), /Saved in this browser/);
  assert.equal(await page.locator('#notice').isVisible(), false, 'Old error remained visible after retry');
  assert(await save.evaluate(control => document.activeElement === control), 'Save lost keyboard focus');
  await page.reload();
  await status(main(page), /Saved in this browser/);
  assert.equal(await notes(page).inputValue(), quotaNote);
  await context.close();
  pass('Keyboard retry after a quota failure cleared the warning, retained focus and restored the saved draft on reload');
}

async function leave(page, accept) {
  let type;
  await Promise.all([
    page.waitForEvent('dialog').then(async dlg => {
      type = dlg.type();
      if (accept) await dlg.accept();
      else await dlg.dismiss();
    }),
    vaultLink(page).click()
  ]);
  assert.equal(type, 'beforeunload');
}

async function saveAndFail() {
  const context = await fresh();
  const page = await context.newPage();
  await go(page, '/workbench');
  await inputName(page).fill(title);
  await page.evaluate(entries => {
    for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, value);
  }, legacy);
  await notes(page).fill(savedNote);
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), button(page, 'Attach file').click()]);
  await chooser.setFiles(attachment);
  await button(page, attachment.name).waitFor();
  await button(main(page), 'Save').click();
  await status(main(page), /Saved in this browser/);
  const savedURL = page.url();
  assert.match(savedURL, /#workspace=/);
  await page.evaluate(failQuota);
  await failedSave(page, quotaNote, /storage is full/i);
  await shot(page, 'quota-failure');
  const rescue = await backup(page, 'quota-rescue');
  assert.equal(rescue.workspaces[0].notes, quotaNote);
  assert.deepEqual(Buffer.from(rescue.workspaces[0].attachments[1].base64, 'base64'), attachment.buffer);
  const reader = await context.newPage();
  await go(reader, savedURL);
  assert.equal(await notes(reader).inputValue(), savedNote);
  await button(reader, attachment.name).waitFor();
  await reader.close();
  active = page;
  pass('Quota failure kept the previous commit and exported the pending edits and attachment');

  await button(main(page), 'Open').click();
  await button(dialog(page), 'Cancel').click();
  await leave(page, false);
  assert.equal(page.url(), savedURL);
  assert.equal(await notes(page).inputValue(), quotaNote);
  pass('Cancelling file replacement and navigation preserved unsaved edits');

  const interrupted = await context.newPage();
  await interrupted.addInitScript(failQuota);
  await go(interrupted, '/vault');
  await status(main(interrupted), /Earlier records were left in place/);
  await section(interrupted, 'Favorites', 0).waitFor();
  assert.ok(await button(main(interrupted), 'Export full backup').isDisabled());
  assert.equal(await interrupted.evaluate(() => localStorage.getItem('chemvault-notes')), legacy['chemvault-notes']);
  await shot(interrupted, 'migration-interrupted');
  await interrupted.close();
  active = page;
  await leave(page, true);
  await page.waitForURL('**/vault');
  await status(main(page), /Earlier records were recovered/);
  await section(page, 'Favorites', 1).waitFor();
  await page.reload();
  await section(page, 'Earlier records', 3).click();
  await page.getByText('Earlier notebook', { exact: true }).click();
  await page.getByText('Private note <img src=x onerror=alert(1)>', { exact: true }).waitFor();
  assert.equal(await page.locator('img[src=x]').count(), 0);
  await shot(page, 'legacy');
  await section(page, 'Favorites', 1).click();
  assert.equal(await link(main(page), 'Ethanol').getAttribute('href'), '/knowledge/reagent/ethanol');
  pass('Interrupted migration retried once, kept the old text inert and matched only the reagent favorite');
  return page;
}

async function organize(page) {
  await go(page, '/search?q=caffeine');
  const caffeine = main(page).locator('a[href="/molecules/caffeine"]').first();
  await caffeine.waitFor();
  const results = await main(page).innerText();
  assert.doesNotMatch(results, /previous private citation|Private imported citation|Earlier notebook/);
  assert.ok(!results.includes(title));
  pass('Public search kept private records, notes and workspace names out of matching public results');
  await caffeine.click();
  await button(page, 'Save to favorites').click();
  await button(page, 'Remove from favorites').waitFor();
  await vaultLink(page).click();
  await section(page, 'Favorites', 2).waitFor();
  await link(main(page), title).waitFor();
  await button(main(page), 'Rename').click();
  await inputName(dialog(page)).fill(renamed);
  await button(dialog(page), 'Save name').click();
  await link(main(page), renamed).waitFor();
  await button(page, 'Move ' + renamed + ' to trash').click();
  await section(page, 'Workspaces', 0).waitFor();
  await section(page, 'Trash', 1).click();
  await button(main(page), 'Delete forever').click();
  await button(dialog(page), 'Cancel').click();
  await shot(page, 'trash');
  await button(main(page), 'Restore').click();
  await section(page, 'Trash', 0).waitFor();
  await section(page, 'Workspaces', 1).click();
  await link(main(page), renamed).click();
  assert.equal(await notes(page).inputValue(), savedNote);
  assert.equal(await inputName(page).inputValue(), renamed);
  // Include one trashed item in the backup and confirm it stays in Trash.
  await go(page, '/workbench');
  await inputName(page).fill(discarded);
  await button(main(page), 'Save').click();
  await status(main(page), /Saved in this browser/);
  await vaultLink(page).click();
  await button(page, 'Move ' + discarded + ' to trash').click();
  await section(page, 'Workspaces', 1).waitFor();
  await section(page, 'Trash', 1).waitFor();
  const full = await backup(page, 'full', true);
  assert.deepEqual(full.favorites.map(item => item.key).sort(), ['compound:caffeine', 'reagent:ethanol']);
  assert.equal(full.legacy.length, 3);
  assert.ok(!JSON.stringify(full).includes(legacy['chemvault-local-leads']));
  assert.equal(full.workspaces.length, 2);
  const kept = full.workspaces.find(item => !item.deletedAt);
  assert.equal(full.workspaces.find(item => item.deletedAt).title, discarded);
  assert.equal(kept.title, renamed);
  assert.equal(kept.notes, savedNote);
  assert.deepEqual(Buffer.from(kept.attachments[1].base64, 'base64'), attachment.buffer);
  pass('Renamed, moved to trash, cancelled permanent deletion, restored, reopened and exported a full vault');
  await page.context().close();
  return full;
}

async function restore(full) {
  const context = await fresh();
  const page = await context.newPage();
  await go(page, '/vault');
  await section(page, 'Workspaces', 0).waitFor();
  await shot(page, 'empty');
  await fs.writeFile(path.join(target, 'unknown.cvault'), JSON.stringify({ ...full, schemaVersion: 999 }));
  await fs.writeFile(path.join(target, 'broken.cvault'), JSON.stringify(full).slice(0, -8));
  await fs.writeFile(path.join(target, 'damage.cvault'), JSON.stringify(full).replace(savedNote, 'Damaged note'));
  for (const [name, error] of [['unknown', /version is unsupported/], ['broken', /unreadable or incomplete/]]) {
    await upload(page, name, error);
    await page.reload();
    await section(page, 'Workspaces', 0).waitFor();
    await section(page, 'Favorites', 0).waitFor();
    assert.ok(await button(main(page), 'Export full backup').isDisabled());
  }
  pass('Unknown schema and truncated backups left the empty vault unchanged');
  await upload(page, 'full');
  await section(page, 'Workspaces', 1).waitFor();
  await section(page, 'Earlier records', 3).waitFor();
  await upload(page, 'damage', /checksum/);
  await page.reload();
  await section(page, 'Workspaces', 1).waitFor();
  const again = await backup(page, 'restored', true);
  assert.deepEqual(again, full);
  const bytes = await fs.readFile(path.join(target, 'full.cvault'));
  assert.ok(bytes.equals(await fs.readFile(path.join(target, 'restored.cvault'))), 'Restored backup differs byte for byte');
  report.matchingBackup = { bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') };
  await section(page, 'Favorites', 2).click();
  assert.equal(await link(main(page), 'Caffeine').getAttribute('href'), '/molecules/caffeine');
  assert.equal(await link(main(page), 'Ethanol').getAttribute('href'), '/knowledge/reagent/ethanol');
  await section(page, 'Trash', 1).click();
  await main(page).getByText(discarded, { exact: true }).waitFor();
  await button(main(page), 'Delete forever').click();
  await button(dialog(page), 'Delete forever').click();
  await section(page, 'Trash', 0).waitFor();
  await section(page, 'Workspaces', 1).click();
  const dismiss = button(page, 'Dismiss message');
  if (await dismiss.isVisible()) await dismiss.click();
  await shot(page, 'restored-vault');
  await link(main(page), renamed).click();
  assert.equal(await notes(page).inputValue(), savedNote);
  assert.deepEqual(await download(page, button(page, attachment.name), 'restored.dat'), attachment.buffer);
  pass('Fresh-context restore preserved the complete backup byte for byte, rejected corruption and allowed confirmed trash removal');

  await vaultLink(page).click();
  await upload(page, 'quota-rescue');
  await section(page, 'Workspaces', 2).waitFor();
  await link(main(page), title).click();
  assert.equal(await notes(page).inputValue(), quotaNote);
  await vaultLink(page).click();
  await link(main(page), renamed).click();
  assert.equal(await notes(page).inputValue(), savedNote);
  pass('Reimporting the emergency backup created a separate copy and preserved the original');

  const other = await context.newPage();
  await go(other, page.url());
  await inputName(other).fill('Changed in another tab');
  await button(main(other), 'Save').click();
  await status(main(other), /Saved in this browser/);
  active = page;
  await failedSave(page, 'Stale tab draft', /changed in another tab/i);
  assert.equal((await backup(page, 'stale-rescue')).workspaces[0].notes, 'Stale tab draft');
  await other.reload();
  assert.equal(await inputName(other).inputValue(), 'Changed in another tab');
  assert.equal(await notes(other).inputValue(), savedNote);
  pass('An edit from a stale tab could be exported without overwriting the newer revision');
  await context.close();
}

async function blockedStorage() {
  const context = await fresh();
  const page = await context.newPage();
  await page.addInitScript(() => Object.defineProperty(window, 'indexedDB', {
    configurable: true, get() { throw new DOMException('Simulated denial', 'SecurityError'); }
  }));
  await go(page, '/vault');
  await page.getByRole('alert').filter({ hasText: /storage is blocked/i }).waitFor();
  await button(page, 'Retry').waitFor();
  await shot(page, 'storage-blocked');
  await go(page, '/workbench');
  await failedSave(page, blockedNote, /storage is blocked/i);
  const backupData = await backup(page, 'blocked-rescue');
  assert.equal(backupData.workspaces[0].notes, blockedNote);
  await context.close();
  const working = await fresh();
  const retry = await working.newPage();
  await go(retry, '/vault');
  await upload(retry, 'blocked-rescue');
  await link(main(retry), backupData.workspaces[0].title).click();
  assert.equal(await notes(retry).inputValue(), blockedNote);
  pass('Blocked IndexedDB offered recovery, allowed emergency export and restored in a new browser context');
  await working.close();
}

try {
  await retrySave();
  const full = await organize(await saveAndFail());
  await restore(full);
  await blockedStorage();
  assert.deepEqual(report.errors, []);
  report.ok = true;
} catch (error) {
  report.ok = false;
  report.errors.push(error.message);
  if (active && !active.isClosed()) await shot(active, 'failure');
  throw error;
} finally {
  await fs.writeFile(path.join(target, 'results.json'), JSON.stringify(report, null, 2) + '\n');
  await browser.close();
}

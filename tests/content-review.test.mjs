import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { migrate } from '../web/catalog/migrate.mjs';
import { caseFile } from '../web/content/case-file.mjs';
import { buildLibrary } from '../web/content/library.mjs';
import { knowledge, molecule } from '../web/pages/detail.js';

const input = JSON.parse(readFileSync('data/public-record-index.json', 'utf8')).records;
const migrated = migrate(input).records;
const { records, models } = await buildLibrary(migrated);
const byURL = new Map(records.map(r => [r.url, r]));
const cases = records.filter(r => r.caseStudy);

test('worked cases have a pending review in the download and a matching way back from each comparison molecule', () => {
  assert.equal(cases.length, 2);
  for (const record of cases) {
    const file = caseFile(record, byURL);
    const { next, revision } = file.caseStudy;
    assert.equal(revision.scientificReview, 'Pending');
    const article = knowledge(record, null, file);
    assert(article.includes(revision.editor) && article.includes(revision.updated));
    const target = byURL.get(next.url);
    assert.equal(target.formula, next.formula);
    assert(target.identifiers.includes(next.identifier));
    assert.equal(target.sources.filter(s => s.url === file.sources[next.reference - 1].url).length, 1);
    const html = molecule(target, models.get(target.key));
    assert(html.includes('href="' + file.url + '"'));
    assert(html.includes(file.title));
    if (target.id === 'benzaldehyde') assert(article.includes(target.identity.conformer));
  }
  assert.match(molecule(byURL.get('/molecules/bromobenzene')), /webbook.nist.gov.*C108861/);
});

test('a valid URL for the wrong molecule or a non-existent source cannot silently pass', async () => {
  const record = cases.find(r => r.id === 'halogen-isotope');
  const invalid = structuredClone(record);
  invalid.caseStudy.next.reference = 0;
  assert.throws(() => caseFile(invalid, byURL), /comparison record/);
  const other = structuredClone(record);
  other.caseStudy.next.url = '/molecules/benzaldehyde';
  await assert.rejects(buildLibrary(migrated.map(r => r.key === record.key ? other : r)), /Comparison record/);
  const changed = structuredClone(record);
  changed.caseStudy.revision.scientificReview = 'Passed by automation';
  assert.throws(() => caseFile(changed, byURL), /editorial status/);
});

test('chair references are actionable and both exercise links point to the same versioned model', () => {
  const guide = byURL.get('/knowledge/cyclohexane-chair');
  const html = knowledge(guide, models.get(guide.moleculeKey));
  for (const i of guide.sources.keys()) {
    assert(html.includes('href="#source-' + (i + 1) + '"'));
    assert(html.includes('id="source-' + (i + 1) + '"'));
  }
  const links = Array.from(html.matchAll(/href="(\/workbench\?[^"]*cyclohexane-chair[^"]*)"/g), m => m[1]);
  assert.equal(links.length, 2);
  assert.equal(links[0], links[1]);
  assert(links[0].includes(guide.conformer.toLowerCase()));
  assert(html.includes('111.636°') && html.includes('1.5264 Å'));
});

test('the chair example labels agree with the axis of the deposited conformer', () => {
  const { atoms } = models.get('compound:cyclohexane').structure;
  const to = (a, b) => ['x', 'y', 'z'].map(d => atoms[b - 1][d] - atoms[a - 1][d]);
  // C1, C4 and C5 are alternate vertices in this file's ring order.
  const [x, y, z] = to(1, 4);
  const [u, v, w] = to(1, 5);
  const normal = [y*w - z*v, z*u - x*w, x*v - y*u];
  const projection = bond => normal.reduce((s, n, i) => s + n*bond[i], 0) /
    (Math.hypot(...normal) * Math.hypot(...bond));
  assert(Math.abs(projection(to(1, 7))) > 0.98);
  assert(Math.abs(projection(to(1, 8))) < 0.4);
  assert(projection(to(1, 7)) * projection(to(2, 9)) < 0);
});

test('unassigned series and catalogue records give concrete next steps without a viewer or empty article', () => {
  const series = molecule(byURL.get('/molecules/syscat-alkane-c1'));
  assert.match(series, /name="robots" content="noindex/);
  assert.match(series, /href="\/molecules\?availability=family"/);
  for (const html of [series, molecule(byURL.get('/molecules/bromobenzene'))]) {
    assert(!html.includes('data-model=') && !html.includes('Structure &amp; properties'));
    assert(!html.includes('/knowledge?q=') && !html.includes('Open in Workbench'));
    assert(html.includes('Export text') && html.includes('/workbench?open=file'));
    assert(html.includes('/molecules?availability=model'));
  }
  const template = records.find(r => r.disposition === 'reagent-template');
  assert(knowledge(template).includes('Catalogue template'));
});

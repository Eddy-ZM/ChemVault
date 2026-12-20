import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { migrate } from '../web/catalog/migrate.mjs';
import { buildLibrary } from '../web/content/library.mjs';
import { molecule } from '../web/pages/detail.js';

const input = JSON.parse(readFileSync('data/public-record-index.json', 'utf8')).records;
const { records, models } = await buildLibrary(migrate(input).records);
const caffeine = records.find(r => r.key === 'compound:caffeine');

test('caffeine explains the catalogue flag separately from the cited computed structure', () => {
  const model = models.get(caffeine.key);
  const html = molecule(caffeine, model);
  assert.equal(caffeine.status, 'Needs review');
  assert.match(html, /class="status">Needs review<\/span>\s*<a href="#sources">Sources<\/a>/);
  assert.match(html, /class="record-review">No completed review is recorded for this catalogue entry\.\s+Check the sources before citing it\./);
  assert.match(html, /id="sources" tabindex="-1" aria-labelledby="sources-title"><h2 id="sources-title">Sources<\/h2>/);
  assert.match(html, /ChemVault local catalogue[\s\S]*href="https:\/\/pubchem\.ncbi\.nlm\.nih\.gov\/compound\/2519"/);
  assert.match(html, /PubChem3D · generated conformer.*This is a computed model\./);
  assert.match(html, /Hazards have not been assessed here\./);
  assert(html.includes('/workbench?record=compound%3Acaffeine&amp;version=' + model.source.version));
});

test('review guidance follows the record status and availability of sources, independent of a model', () => {
  for (const record of records.filter(r => r.type === 'compound' && r.status === 'Needs review')) {
    const html = molecule(record, models.get(record.key));
    assert(html.includes('class="record-review"'), record.key);
    assert.equal(html.includes('href="#sources"'), !!record.sources.length, record.key);
    assert.equal(html.includes('No external source is listed.'), !record.sources.length, record.key);
  }
  const series = records.find(r => r.type === 'compound' && r.generated);
  const html = molecule(series);
  assert(html.includes(series.status));
  assert(!html.includes('record-review'));
  assert(!molecule({ ...caffeine, status: 'Other status' }, models.get(caffeine.key)).includes('record-review'));
});

import { readFileSync, writeFileSync } from 'node:fs';
import { migrate } from '../web/catalog/migrate.mjs';
import { buildLibrary } from '../web/content/library.mjs';
import { secondaryURLs } from '../web/pages/secondary.mjs';

const origin='https://chemvault.science';
const original=JSON.parse(readFileSync('data/public-record-index.json','utf8'));
const { records }=await buildLibrary(migrate(original.records).records);
const pages=['/','/knowledge','/molecules','/help',...secondaryURLs,'/pages/privacy','/pages/terms'];
// Templates remain available at stable URLs and in the local catalogue.
const articles=records.filter(r=>!r.generated && r.disposition!=='reagent-template').map(r=>r.url);
const paths=[...pages,...articles].sort();
if (new Set(paths).size!==paths.length || !paths.every(p=>/^\/[a-z0-9/-]*$/.test(p))) {
  throw new Error('Invalid or duplicate canonical route');
}
// No invented last-modified dates. Only index the public, pre-rendered pages.
const xml=['<?xml version="1.0" encoding="UTF-8"?>',
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ...paths.map(p=>`  <url><loc>${origin}${p}</loc></url>`),
  '</urlset>',''].join('\n');
writeFileSync('sitemap.xml',xml);
console.log('Public sitemap', {origin, urls:paths.length, records:articles.length});

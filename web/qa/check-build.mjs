// Run from the repository root after npm run build. Nothing in dist is executed or written.
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { LEGACY_PAGES } from '../catalog/legacy.js';
import { migrate } from '../catalog/migrate.mjs';
import { makeIndex } from '../catalog/search.js';
import { compoundIndex } from '../catalog/compound-index.mjs';
import { buildLibrary } from '../content/library.mjs';
import { verifyPins } from '../content/pin.mjs';
import { secondaryURLs } from '../pages/secondary.mjs';
import { esc, workbenchURL } from '../ui/html.js';

const origin='https://chemvault.science';
const report={files:0,bytes:0,details:0,publicDetails:0,generated:0,models:0,legacy:0,sitemap:0,secondary:0,failures:{}};
const files=new Set(), scanned=new Set(), links=new Set();
const publicPaths=new Set(['/','/knowledge','/molecules','/help']);
const privatePaths=new Set(['/404','/search','/vault','/workbench']);
const legal=['/pages/privacy','/pages/terms'];
const fileFor=url=>url==='/'?'index.html':url.slice(1).replace(/\.html$/,'')+'.html';
const check=(ok,reason,where)=>{
  if (ok) return;
  const failure=report.failures[reason]??={count:0,examples:[]};
  failure.count++;
  if (failure.examples.length<4) failure.examples.push(where);
};

// Keep examples to filenames. A failed privacy check must not print the matched data.
const internal=new Set(['.git','.wrangler','.npmrc','.netrc','.git-credentials','.cache','.ssh','node_modules','tests','functions','migrations']);
const restricted=/^(?:\.env|\.dev\.vars|\.?secrets?|credentials|service-account|id_rsa|id_ed25519)(?:\.|$)|^wrangler\.(?:toml|jsonc?)$|\.(?:key|pem|p12|pfx|jks|sql|sqlite3?|db|cvault)$/i;
const privateData=/CV_LOCAL_PROBE_6709|vault-note-body-6c61c05b|private-search-782f30|old-private-query|Private geometry – β|Saved reference · chair geometry|Edits after the first save|Offline recovery · Δ|(?:Local|Renamed) geometry notebook|Private imported citation|Earlier notebook|-----BEGIN (?:[A-Z]+ )*PRIVATE KEY(?: BLOCK)?-----/;
function inventory(dir='') {
  for (const entry of fs.readdirSync(path.join('dist',dir),{withFileTypes:true})) {
    const name=path.posix.join(dir,entry.name);
    if (internal.has(entry.name.toLowerCase()) || restricted.test(entry.name) || entry.isSymbolicLink()) {
      check(false,'restricted file or symlink',name);
    } else if (entry.isDirectory()) inventory(name);
    else if (entry.isFile()) files.add(name);
    else check(false,'unexpected entry',name);
  }
}
function read(name) {
  if (!files.has(name)) {
    check(false,'missing artifact',name);
    return Buffer.alloc(0);
  }
  const bytes=fs.readFileSync(path.join('dist',name));
  if (!scanned.has(name)) {
    scanned.add(name);
    report.files++;
    report.bytes+=bytes.length;
    check(!privateData.test(bytes.toString('utf8')),'private test marker or private key',name);
  }
  return bytes;
}
const text=name=>read(name).toString('utf8');
function json(name) {
  try { return JSON.parse(text(name)); }
  catch { throw new Error('Missing or invalid JSON in '+name); }
}

// The generated templates use quoted attributes. Only read inert markup, including when verifying a bad build.
const attributes=tag=>Object.fromEntries([...tag.matchAll(/\s([\w-]+)\s*=\s*(["'])([\s\S]*?)\2/g)]
  .map(([,name,,value])=>[name.toLowerCase(),value]));
const resources=new Map();
function resourceKey(file) {
  if (!resources.has(file)) {
    const hash=createHash('sha256').update(read(file.startsWith('cv/')?'cv/version.json':file)).digest('hex');
    resources.set(file,hash.slice(0,12));
  }
  return resources.get(file);
}
function inspect(html,url,{noindex=false,kind,record}={}) {
  const head=html.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i)?.[1]||'';
  const metas=(head.match(/<meta\b[^>]*>/gi)||[]).map(attributes);
  const values=name=>metas.filter(m=>m.name===name).map(m=>m.content||'');
  const canonicals=(head.match(/<link\b[^>]*>/gi)||[]).map(attributes).filter(link=>link.rel==='canonical');
  const titles=[...head.matchAll(/<title>([^<]*)<\/title>/gi)].map(m=>m[1]);
  const descriptions=values('description');
  check(titles.length===1 && titles[0].trim(),'missing or duplicate title',url);
  check(descriptions.length===1 && descriptions[0].trim(),'missing or duplicate description',url);
  check(values('robots').some(value=>/\bnoindex\b/i.test(value))===noindex,'wrong robots directive',url);
  check(noindex?canonicals.length===0:canonicals.length===1 && canonicals[0].href===origin+url,'wrong canonical',url);
  if (url==='/vault' || url==='/workbench') check(values('referrer').includes('no-referrer'),'private referrer policy',url);
  if (!kind) return;
  const body=attributes(html.match(/<body\b[^>]*>/i)?.[0]||'');
  check(body['data-page']===kind && head.includes('src="/v1/app.js?v='+resourceKey('v1/app.js')+'"'),'wrong page shell',url);
  for (const [,file,query] of head.matchAll(/\b(?:src|href)="\/((?:cv|v1|scripts)\/[\w-]+\.(?:js|css))([^"]*)"/g)) {
    check(query==='?v='+resourceKey(file),'unversioned or stale resource '+file,url);
  }
  for (const [,target] of html.matchAll(/\s(?:href|src|action)="(\/[^"?#]*)/g)) links.add(target);
  if (!record) return;
  const title=esc(record.title);
  check(body['data-key']===record.key && html.includes('<h1>'+title+'</h1>') && titles[0]===title+' · ChemVault',
    'incorrect record identity or title',url);
  check(descriptions[0]===esc(record.summary.slice(0,230)),'incorrect record description',url);
}

function inspectModels(models) {
  check(models.size===40,'unexpected model count',models.size);
  const expected=new Set();
  for (const [key,model] of models) {
    const slug=key.slice('compound:'.length);
    const base='v1/models/'+slug+'.json',sdf='v1/files/'+slug+'.sdf',svg='v1/drawings/'+slug+'.svg';
    for (const file of [base,sdf,svg]) expected.add(file);
    const original=fs.readFileSync('web/content/structures/'+slug+'.sdf');
    const built=json(base);
    check(read(sdf).equals(original) && built.attachment?.base64===original.toString('base64'),'changed SDF bytes',key);
    // JSON serialisation converts negative zero in generated 2D coordinates to zero.
    check(isDeepStrictEqual(built,JSON.parse(JSON.stringify(model))),'model, geometry or source mismatch',key);
    check(/<svg\b[\s\S]*<\/svg>/.test(text(svg)),'missing molecular drawing',svg);
    report.models++;
  }
  for (const name of files) if (/^v1\/(?:models|files|drawings)\//.test(name)) {
    check(expected.has(name),'orphaned model artifact',name);
  }
  verifyPins(models);
}

async function inspectCatalog() {
  const source=fs.readFileSync('data/public-record-index.json');
  check(source.equals(read('data/public-record-index.json')),'stale public data','data/public-record-index.json');
  const migrated=migrate(JSON.parse(source).records);
  // Re-derive expected public fields and geometry from the source data, independently of the deployed files.
  const {records,models}=await buildLibrary(migrated.records);
  const index=json('v1/catalog.json'), expected=makeIndex(records);
  check(isDeepStrictEqual(index,expected),'public index differs from source','v1/catalog.json');
  check(isDeepStrictEqual(json('v1/compound-names.json'),JSON.parse(JSON.stringify(compoundIndex(expected)))),
    'compound names differ from public identities','v1/compound-names.json');
  check(isDeepStrictEqual(json('v1/knowledge.json'),expected.filter(row=>row.type!=='compound')),
    'knowledge index differs from source','v1/knowledge.json');
  const summary=json('v1/migration.json');
  check(summary.input===migrated.summary.input && summary.publicRecords===records.length && summary.linkedModels===models.size,
    'migration counts differ','v1/migration.json');
  const byKey=new Map(records.map(row=>[row.key,row]));
  const details=new Set();
  for (const row of index) {
    const item=byKey.get(row.key);
    if (!item || item.url!==row.url || details.has(fileFor(row.url))) {
      check(false,'unknown or duplicate detail route',row.key);
      continue;
    }
    const url=item.url,file=fileFor(url),html=text(file);
    details.add(file);
    const template=item.disposition==='reagent-template';
    if (item.generated) report.generated++;
    else if (template) report.templates=(report.templates||0)+1;
    else { report.publicDetails++; publicPaths.add(url); }
    inspect(html,url,{kind:item.type==='compound'?'molecule':'reading',noindex:item.generated||template,record:item});
    const model=models.get(item.moleculeKey||item.key);
    check(!!model===!!row.hasStructure && !!model===html.includes('data-model="'),'structure availability differs',url);
    if (model) {
      const target=esc(workbenchURL(model,item.article));
      check(html.includes('data-model="'+model.source.recordKey+'"') && html.includes('href="'+target+'"'),
        'wrong workbench structure, version or article',url);
    }
  }
  for (const name of files) if (/^(?:knowledge|molecules)\/.*\.html$/.test(name)) {
    check(details.has(name),'orphaned detail page',name);
  }
  report.details=details.size;
  check(details.size===records.length && report.publicDetails===387 && report.templates===210 &&
    report.generated===9406,'unexpected V1 record coverage',details.size);
  inspectModels(models);
}

function inspectRoutes() {
  const aliases=new Map(text('_redirects').split(/\r?\n/).filter(line=>line.startsWith('/')).map(line=>line.split(/\s+/)));
  check(aliases.get('/compounds')==='/molecules','obsolete compound redirect','_redirects');
  for (const [url,kind] of Object.entries({'/':'home','/knowledge':'knowledge','/molecules':'molecules','/help':'help',
    '/404':'missing','/workbench':'workbench','/vault':'vault','/search':'search'})) {
    inspect(text(fileFor(url)),url,{kind,noindex:privatePaths.has(url)});
  }
  for (const slug of LEGACY_PAGES) {
    const url='/pages/'+slug;
    inspect(text(fileFor(url)),url,{kind:'legacy',noindex:true});
    report.legacy++;
  }
  for (const url of [...secondaryURLs,...legal]) {
    inspect(text(fileFor(url)),url,{kind:legal.includes(url)?undefined:'secondary'});
    publicPaths.add(url);
    report.secondary++;
  }
  for (const slug of ['account-export','account-delete','dashboard','feedback']) {
    const url='/pages/'+slug;
    inspect(text(fileFor(url)),url,{kind:'secondary',noindex:true});
  }
  check(/<h1\b/.test(text('archive/research.html')),'missing research archive','archive/research.html');
  for (const target of links) {
    check(files.has(target.slice(1)) || files.has(fileFor(target)) || aliases.has(target),'broken internal reference',target);
  }
}

function inspectSitemap() {
  const xml=text('sitemap.xml'), seen=new Set();
  const entries=[...xml.matchAll(/<url>([\s\S]*?)<\/url>/g)];
  check(/<urlset\b[^>]*xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9"[^>]*>/.test(xml) &&
    /<\/urlset>\s*$/.test(xml) && entries.length===(xml.match(/<loc>/g)||[]).length,'invalid sitemap','sitemap.xml');
  check(text('robots.txt').includes('Sitemap: '+origin+'/sitemap.xml'),'missing sitemap declaration','robots.txt');
  for (const [,entry] of entries) {
    const loc=entry.match(/<loc>([^<]+)<\/loc>/)?.[1]||'';
    const url=loc.slice(origin.length);
    if (!loc.startsWith(origin+'/') || !/^\/(?:[a-z0-9-]+(?:\/[a-z0-9-]+)*)?$/.test(url)) {
      check(false,'noncanonical sitemap entry',loc.split('?')[0].slice(0,100));
      continue;
    }
    check(!seen.has(url),'duplicate sitemap entry',url);
    seen.add(url);
    check(publicPaths.has(url),'private, generated or unrecognized sitemap entry',url);
  }
  for (const url of publicPaths) check(seen.has(url),'missing public sitemap entry',url);
  report.sitemap=entries.length;
}

try {
  if (!fs.lstatSync('dist').isDirectory()) throw new Error('Expected a local dist directory');
  inventory();
  for (const name of ['_headers','_redirects','v1/app.js','v1/site.css','v1/editor.css',
    'v1/catalog/worker.js','v1/chem/worker.js','v1/vault/worker.js','v1/names/worker.js',
    'v1/create/worker.js','v1/create/resources.json','v1/nazuchem-LICENSE.txt']) check(read(name).length>0,'missing runtime file',name);
  const grammar=[...files].filter(n=>/^v1\/assets\/names-[a-f0-9]{16}\.bin$/.test(n));
  check(grammar.length===1 && read('v1/names/worker.js').includes('/'+grammar[0]),'missing name grammar','v1/names/worker.js');
  const {version}=json('cv/version.json');
  const manifest=json('deploy-manifest.json');
  const {buildId}=manifest;
  check(/^[a-f0-9]{12}$/.test(buildId),'invalid build ID','deploy-manifest.json');
  const modules=[...files].filter(n=>n.startsWith('v1/assets/')&&n.endsWith('.js'));
  check(modules.length>0,'missing split modules','v1/assets');
  for(const name of modules) {
    check(name.startsWith('v1/assets/'+version+'-') && name.includes('-'+buildId+'-'),'wrong build for module',name);
  }
  check(text('v1/app.js').includes('-'+buildId+'-'),'wrong build for entry script','v1/app.js');
  report.buildId=buildId;
  await inspectCatalog();
  inspectRoutes();
  inspectSitemap();
  report.builtAt=manifest.generatedAt;
  for (const name of files) if (!scanned.has(name)) read(name);
  check(manifest.files===report.files-1 && manifest.bytes===report.bytes-read('deploy-manifest.json').length,
    'deployment manifest file or byte counts differ','deploy-manifest.json');
  for (const name of manifest.excluded) check(!files.has(name),'excluded build artifact',name);
} catch (error) {
  check(false,'could not finish inspection',error.message);
}
report.ok=Object.keys(report.failures).length===0;
const result=JSON.stringify(report,null,2)+'\n';
fs.mkdirSync('.cache/rebuild',{recursive:true});
fs.writeFileSync('.cache/rebuild/check-build.json',result);
console.log(result);
if (!report.ok) process.exitCode=1;

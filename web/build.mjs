import fs from 'node:fs';
import { createHash, randomBytes } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import path from 'node:path';
import { build } from 'esbuild';
import { emitDesign } from '../design/sync.mjs';
import { version as designVersion } from '../design/products.mjs';
import { migrate } from './catalog/migrate.mjs';
import { makeIndex } from './catalog/search.js';
import { compoundIndex } from './catalog/compound-index.mjs';
import { LEGACY_PAGES } from './catalog/legacy.js';
import { buildLibrary } from './content/library.mjs';
import { caseFile } from './content/case-file.mjs';
import { verifyPins } from './content/pin.mjs';
import { knowledge, molecule } from './pages/detail.js';
import { page, editor, missing } from './pages/shell.js';
import { vault } from './pages/vault.js';
import { home } from './pages/home.js';
import { help } from './pages/help.js';
import { browse } from './pages/browse.js';
import { secondaryPages } from './pages/secondary.mjs';
import { diagram } from './view/drawing.js';

const icons = `arrow-up-right arrow-right arrow-left arrow-down arrow-up search upload book-open file-down folder-open save box chart-no-axes-column
  chevron-right chevron-left chevron-down bookmark bookmark-check circle-alert circle-help x plus minus pencil-line mouse-pointer-2
  ruler tag tags download notebook-pen panel-right-close panel-left-close panel-left panel-right rotate-ccw rotate-cw file-up
  paperclip list maximize refresh-cw move-3d rotate-3d flask-conical atom network microscope folder-heart trash-2 pencil undo-2
  archive clock-3 hard-drive chevrons-up-down library library-big table-2 check circle-check info filter layers book-marked
  orbit file-text list-filter hexagon git-branch file search-x external-link folder lock-keyhole chevron-up link-2`.trim().split(/\s+/);

function sprite() {
  return '<svg xmlns="http://www.w3.org/2000/svg">'+icons.map(id=>{
    const svg=fs.readFileSync('node_modules/lucide-static/icons/'+id+'.svg','utf8');
    const body=svg.match(/<svg[^>]*>([\s\S]+)<\/svg>/)[1];
    return `<symbol id="${id}" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="none">${body}</symbol>`;
  }).join('')+'</svg>';
}

export async function bundle(out) {
  // Hub can build the same commit more than once, without a Pages commit
  // variable. Give this entire bundle a single, fresh cache key.
  const buildId=randomBytes(6).toString('hex');
  // Load the local name parser only when a name needs interpreting. Precompress
  // the data so an edge that skips binary compression never sends 20 MB.
  const grammar=gzipSync(fs.readFileSync('node_modules/nazuchem/dist/nazuchem_bg.wasm'),{level:9});
  const grammarPath='assets/names-'+createHash('sha256').update(grammar).digest('hex').slice(0,16)+'.bin';
  await build({
    entryPoints: ['web/app.js','web/chem/worker.js','web/vault/worker.js','web/catalog/worker.js',
      'web/names/worker.js','web/create/worker.js','web/site.css','web/editor.css','web/secondary.css'],
    outdir:path.join(out,'v1'),outbase:'web',
    define:{__CV_BUILD__:JSON.stringify(buildId),
      __CV_GRAMMAR__:JSON.stringify('/v1/'+grammarPath)},
    // A cached 404 for a lazy import must not follow it into the next build.
    chunkNames:`assets/${designVersion}-[name]-${buildId}-[hash]`,assetNames:'assets/[name]-[hash]',
    format:'esm',target:['es2022'],bundle:true,splitting:true,minify:true,legalComments:'eof',
    external:['/assets/*'],
  });
  fs.writeFileSync(path.join(out,'v1/icons.svg'),sprite());
  fs.writeFileSync(path.join(out,'v1',grammarPath),grammar);
  fs.copyFileSync('node_modules/openchemlib/dist/resources.json',path.join(out,'v1/create/resources.json'));
  fs.writeFileSync(path.join(out,'v1/nazuchem-LICENSE.txt'),['LICENSE-MIT','LICENSE-APACHE','NOTICE','THIRD-PARTY-NOTICES.txt']
    .map(name=>fs.readFileSync('node_modules/nazuchem/'+name,'utf8')).join('\n\n'));
  for (const lib of ['openchemlib','lucide-static','three']) {
    fs.copyFileSync('node_modules/'+lib+'/LICENSE',path.join(out,'v1/'+lib+'-LICENSE.txt'));
  }
  return buildId;
}

export async function buildProduct(out) {
  const source=JSON.parse(fs.readFileSync('data/public-record-index.json','utf8'));
  const migrated=migrate(source.records);
  const {records,models}=await buildLibrary(migrated.records);
  verifyPins(models);
  const index=makeIndex(records);
  const [buildId]=await Promise.all([bundle(out),emitDesign(path.join(out,'cv'))]);
  // The CDN caches even unversioned entry points. Use the actual output bytes
  // for each script/style and one shared digest for the shell and its preload.
  const digests=new Map();
  function versioned(_,attr,file) {
    // Bind the switcher and both stylesheets to the exact release manifest,
    // including its source revision. The shadow root reuses the same query.
    const source=file.startsWith('cv/')?'cv/version.json':file;
    if (!digests.has(source)) {
      const hash=createHash('sha256').update(fs.readFileSync(path.join(out,source))).digest('hex');
      digests.set(source,hash.slice(0,12));
    }
    return `${attr}="/${file}?v=${digests.get(source)}"`;
  }
  const made=new Set(), dirs=new Set();
  function write(name,data) {
    const destination=path.resolve(out,name);
    if (!destination.startsWith(path.resolve(out)+path.sep) || made.has(destination.toLowerCase())) throw new Error('Invalid output path '+name);
    made.add(destination.toLowerCase());
    const dir=path.dirname(destination);
    if (!dirs.has(dir)) { fs.mkdirSync(dir,{recursive:true}); dirs.add(dir); }
    if (name.endsWith('.html')) {
      data=data.replace(/\b(src|href)="\/((?:cv|v1|scripts)\/[\w-]+\.(?:js|css))"/g,versioned);
    }
    fs.writeFileSync(destination,data);
  }
  for (const [key,model] of models) {
    const slug=key.slice(9);
    write('v1/models/'+slug+'.json',JSON.stringify(model));
    write('v1/files/'+slug+'.sdf',Buffer.from(model.attachment.base64,'base64'));
    const svg=diagram(model.structure,model.title);
    if (!svg) throw new Error('Missing layout for '+key);
    write('v1/drawings/'+slug+'.svg',svg.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" '));
  }
  const summary={...migrated.summary,added:records.length-source.records.length,publicRecords:records.length,linkedModels:models.size};
  write('v1/migration.json',JSON.stringify(summary,null,2));
  write('v1/catalog.json',JSON.stringify(index));
  write('v1/compound-names.json',JSON.stringify(compoundIndex(index)));
  write('v1/knowledge.json',JSON.stringify(index.filter(r=>r.type!=='compound')));
  console.log('V1 public migration',summary);
  write('index.html',home(records,models));
  write('help.html',help());
  for (const kind of ['knowledge','molecules','search']) write(kind+'.html',browse(kind,index));
  write('workbench.html',editor());
  write('vault.html',vault());
  write('404.html',missing());
  for (const [name,html] of secondaryPages(source.records.length)) write(name,html);

  // Reuse the published legal text verbatim inside the standard page layout.
  for (const name of ['privacy','terms']) {
    const file='pages/'+name+'.html';
    const document=fs.readFileSync(file,'utf8');
    const content=document.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1];
    if (!content || /<script\b/i.test(content)) throw Error('Review '+file);
    const title=name==='privacy'?'Privacy Policy':'Terms of Service';
    write(file,page({path:'/pages/'+name,title,kind:'legal',description:'ChemVault '+title,content}));
  }
  for (const slug of LEGACY_PAGES) {
    write('pages/'+slug+'.html',page({path:'/pages/'+slug,kind:'legacy',noindex:true,
      title:'Opening your record',description:'Find the updated location for this chemistry record.',
      content:`<div class="empty"><h1>Finding your record</h1><p role="status" class="loading">Looking up the original link…</p><a href="/search">Search the library</a></div>`}));
  }
  const pages=new Set(records.map(r=>r.url));
  for (const r of records) {
    const model=models.get(r.moleculeKey || r.key);
    const example=r.caseStudy ? caseFile(r,pages) : null;
    if (example) write('v1/cases/'+r.id+'.json',JSON.stringify(example,null,2)+'\n');
    const html=r.type==='compound'?molecule(r,model):knowledge(r,model,example);
    write(r.url.slice(1)+'.html',html);
  }
  return buildId;
}

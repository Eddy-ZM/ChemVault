import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFile, readdir, mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { version } from './products.mjs';

const source = dirname(fileURLToPath(import.meta.url));
const releaseFile = resolve(source,'release.json');
const targets = {
  docs: 'ChemVault-docs/ChemVault-docs/public',
  files: 'ChemVault-files/public',
  user: 'ChemVault-user/public',
  download: 'ChemVault-Download/public',
  forms: 'ChemVault-Forms/public',
  lab: 'ChemVault-Lab/public',
  mail: 'ChemVault-Mail/mail-vue/public',
  model: 'ChemVault-molstudio/public',
  notify: 'ChemVault-notif/public',
  zh: 'zh-ChemVault'
};

// These custom domains also cache stable script and stylesheet paths. Update
// only literal public asset references and keep app-owned routing untouched.
// User Center already publishes the shell inside a content-addressed directory.
const references = {
  docs:['astro.config.mjs','src/pages/404.astro'],
  files:['src/components/FilesLayout.astro'],
  download:['src/layouts/BaseLayout.astro'],
  forms:['src/layouts/BaseLayout.astro'],
  lab:['index.html'],
  model:['src/app/layout.tsx','src/components/layout/Header.tsx'],
  mail:['index.html'],
  notify:['src/app/layout.tsx']
};
async function updateReferences(key,root,digest,check) {
  const sourceDir=key==='zh'?root:resolve(root,'..');
  const entries=key==='zh'
    ? ['404.html','index.html',...(await readdir(resolve(root,'pages'))).filter(n=>n.endsWith('.html')).map(n=>'pages/'+n)]
    : references[key] || [];
  for (const entry of entries) {
    const file=resolve(sourceDir,entry);
    const before=await readFile(file,'utf8');
    let seen=false;
    const after=before.replace(/(["'])(\/cv\/(?:suite\.js|shell\.css|design\.css))(?:\?v=[a-f0-9]{12})?\1/g,
      (_,quote,url)=>{ seen=true; return quote+url+'?v='+digest+quote; });
    if (!seen) throw new Error('Review missing shell reference in '+file);
    if (after===before) continue;
    if (check) throw new Error('Stale shell reference in '+file);
    await writeFile(file,after);
  }
}

async function compile() {
  const { outputFiles } = await build({
    entryPoints:[resolve(source,'suite.js')], write:false, platform:'browser', target:'es2022',
    bundle:true, format:'iife', minify:true, charset:'utf8', legalComments:'none'
  });
  const files = new Map([['suite.js',Buffer.from(outputFiles[0].contents)]]);
  for (const name of ['design.css','shell.css','mark.svg']) {
    files.set(name, Buffer.from((await readFile(resolve(source,name),'utf8')).replaceAll('\r\n','\n')));
  }
  for (const font of ['inter-400-v1.woff2','inter-600-v1.woff2','LICENSE-Inter.txt']) {
    const bytes = await readFile(resolve(source,'../assets/fonts',font));
    files.set(font, font.endsWith('.txt') ? Buffer.from(bytes.toString().replaceAll('\r\n','\n')) : bytes);
  }
  const hash = createHash('sha256');
  for (const [name,data] of files) hash.update(name).update(data);
  const sha256 = hash.digest('hex');
  const release = JSON.parse(await readFile(releaseFile,'utf8').catch(e=>{
    if (e.code !== 'ENOENT') throw e;
    return '{}';
  }));
  const sourceCommit = release.sha256 === sha256 && release.version === version ? release.sourceCommit : null;
  const manifest = {version,source:'chemvault/design',sourceCommit,sha256};
  files.set('version.json',Buffer.from(JSON.stringify(manifest,null,2)+'\n'));
  return files;
}

export async function emitDesign(directory, check = false, files = null) {
  files ??= await compile();
  if (!check) await mkdir(directory,{recursive:true});
  for (const [name, bytes] of files) {
    const path = resolve(directory,name);
    const actual = await readFile(path).catch(e => {
      if (e.code !== 'ENOENT') throw e;
    });
    if (actual?.equals(bytes)) continue;
    if (check) throw new Error('Different or missing file: '+path);
    await writeFile(path, bytes);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [mode,...keys] = process.argv.slice(2);
  if (mode === '--pin' && !keys.length) {
    const inputs=['design.css','shell.css','mark.svg','suite.js','products.mjs','language.mjs','sync.mjs',
      '../assets/fonts/inter-400-v1.woff2','../assets/fonts/inter-600-v1.woff2','../assets/fonts/LICENSE-Inter.txt','../package-lock.json'];
    const git = (...args)=>execFileSync('git',[...args,'--',...inputs],{cwd:source,encoding:'utf8'}).trim();
    if (git('status','--porcelain')) throw new Error('Commit design sources before pinning a release.');
    const sourceCommit=git('log','-1','--format=%H');
    if (!/^[a-f0-9]{40}$/.test(sourceCommit)) throw new Error('No source revision');
    const {sha256}=JSON.parse((await compile()).get('version.json'));
    await writeFile(releaseFile,JSON.stringify({version,sourceCommit,sha256},null,2)+'\n');
    console.log('Pinned',version,sourceCommit,sha256);
    process.exit(0);
  }
  const selected = keys.length === 1 && keys[0] === 'all' ? Object.keys(targets) : keys;
  if (!['--check','--write'].includes(mode) || !selected.length || selected.some(k => !Object.hasOwn(targets,k))) {
    throw new Error('Usage: node design/sync.mjs --pin or --check|--write all|'+Object.keys(targets).join(' '));
  }
  const files = await compile();
  const manifest=JSON.parse(files.get('version.json'));
  if (!manifest.sourceCommit) throw new Error('Update version, commit sources, then use --pin.');
  const digest=manifest.sha256.slice(0,12);
  for (const key of selected) {
    const root = resolve(source,'../..',targets[key]);
    await readFile(resolve(root,key === 'zh' ? 'package.json' : '../package.json'));
    await emitDesign(resolve(root,'cv'),mode === '--check',files);
    await updateReferences(key,root,digest,mode==='--check');
    console.log(mode, key, version, digest);
  }
}

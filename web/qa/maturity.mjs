// Starts with an empty profile. The only files selected are downloads of public examples.
// node web/qa/maturity.mjs [chromium|edge|firefox|webkit] [1440|390|320] [--production]
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium, firefox, webkit } from 'playwright';
import { products, version } from '../../design/products.mjs';
import { spectroscopyCases } from '../content/spectroscopy.js';

const [engine='chromium',widthText='1440',mode] = process.argv.slice(2);
const live=mode==='--production';
const width=Number(widthText);
assert(live || !mode);
assert([1440,390,320].includes(width));
const viewport={width,height:width===1440?960:width===390?844:640};
const name=engine+'-'+width;
const out=path.resolve(process.env.CV_EVIDENCE || '.cache/rebuild/maturity',live?'production':'candidate',name);
await mkdir(out,{recursive:true});
const origin=key=>live?products[key].origin:'http://127.0.0.1:'+(products[key].port+200);
const browser=await ({edge:chromium,chromium,firefox,webkit})[engine].launch(engine==='edge'?{channel:'msedge'}:{});
const context=await browser.newContext({viewport,hasTouch:width<500,locale:'en-GB',serviceWorkers:'block',reducedMotion:'reduce'});
const report={started:new Date().toISOString(),version,engine,browser:browser.version(),viewport,live,
  steps:[],shots:{},cases:[],transfers:[],errors:[],passed:false};
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const step=label=>{report.steps.push(label);console.log(label);};
let last;
context.on('page',p=>{
  p.setDefaultTimeout(live?32000:17500);
  p.on('pageerror',e=>report.errors.push(e.message.slice(0,150)));
  last=p;
});
const page=await context.newPage();
const press=locator=>width<500?locator.tap():locator.click();
const button=(p,name)=>p.getByRole('button',{name,exact:true});
async function settle(p) {
  await p.evaluate(async()=>{await document.fonts.ready;await new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok)));});
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Horizontal overflow '+p.url());
}
async function shot(p,id,fullPage=false) {
  await settle(p);
  const image=await p.screenshot({path:path.join(out,id+'.png'),animations:'disabled',caret:'hide',fullPage});
  report.shots[id]=sha(image);
}
async function save(p,trigger,label) {
  const [download]=await Promise.all([p.waitForEvent('download'),press(trigger)]);
  const file=path.join(out,label);
  await download.saveAs(file);
  return {file,bytes:await readFile(file),suggested:download.suggestedFilename()};
}
async function newTab(p,link,target) {
  assert.equal(await link.getAttribute('href'),target);
  assert.match(await link.getAttribute('rel'),/noreferrer/);
  const [tab]=await Promise.all([context.waitForEvent('page'),press(link)]);
  await tab.waitForURL(target,{waitUntil:'domcontentloaded'});
  assert.equal(await tab.evaluate(()=>document.referrer),'');
  assert.equal(await tab.evaluate(()=>!!opener),false);
  return tab;
}
async function home() {
  assert.equal((await page.goto(origin('main')+'/',{waitUntil:'domcontentloaded'})).status(),200);
  await page.locator('.feature-model [data-action="2d"]:enabled').waitFor();
  assert.equal(await page.locator('main .primary').count(),1);
  assert.equal(await page.locator('.case-list article').count(),spectroscopyCases.size);
  await settle(page);
  assert(await page.locator('.chair .source-link').evaluate(a=>a.clientHeight<=2.1*parseFloat(getComputedStyle(a).lineHeight)));
  assert.equal(await page.evaluate(()=>window.ChemVaultDesign.version),version);
}
async function example([key,expected]) {
  await home();
  const href='/knowledge/'+key.replace(':','/');
  await press(page.locator(`.case-list h3 a[href="${href}"]`));
  await page.waitForURL(origin('main')+href);
  assert.equal(await page.locator('h1').innerText(),expected.title);
  assert.equal(await page.locator('body').getAttribute('data-key'),key);
  const table=page.locator('.observations');
  const cols=await table.locator('thead th[scope=col]').allTextContents();
  const values=await table.locator('tbody tr').evaluateAll(rows=>rows.map(tr=>[...tr.cells].map(c=>c.textContent)));
  assert.deepEqual(cols,expected.caseStudy.table.columns);
  assert.deepEqual(values,expected.caseStudy.table.rows);
  assert.equal(await page.locator('#sources li').count(),expected.sources.length);
  assert.deepEqual(await page.locator('#sources a').evaluateAll(links=>links.map(a=>a.href)),expected.sources.map(s=>s.url));
  assert.match(await page.locator('.case-checks').innerText(),/Scientific review\s+Pending/);
  const id=key.split(':')[1];
  const download=await save(page,page.locator('.case-input a[download]'),id+'.json');
  const file=JSON.parse(download.bytes);
  assert.equal(file.key,key);
  assert.equal(file.url,href);
  for(const prop of ['title','summary','provenance','caseStudy','sections','sources'])assert.deepEqual(file[prop],expected[prop]);
  assert.match(file.status,/needs review/i);
  assert((await page.locator('.case-checks').textContent()).includes(file.buildCheck));
  const lead=page.locator('.citations a').first();
  const target=await lead.getAttribute('href');
  await press(lead);
  await page.waitForURL(origin('main')+href+target);
  assert(await page.locator(target).evaluate(n=>n.matches(':target')));
  if(width<500)await press(page.locator('.reader-group summary'));
  await press(page.locator('nav[aria-label=Contents] a[href="#section-0"]'));
  await page.waitForURL(origin('main')+href+'#section-0');
  await shot(page,id+'-table');
  await press(page.locator('.next-record'));
  await page.waitForURL(origin('main')+expected.caseStudy.next.url);
  if(id==='aldehyde-vs-ketone') {
    await press(page.getByRole('link',{name:'Open in Workbench'}).first());
    await page.locator('#notes').waitFor({state:'attached'});
    assert.equal(new URL(page.url()).searchParams.get('record'),'compound:benzaldehyde');
    if(width<500)await page.locator('.mobile-panels [data-action="objects"]').tap();
    for(const atom of ['O1','C8','H14'])await press(button(page,'Select '+atom));
    assert.equal(await page.locator('[data-atom][aria-pressed=true]').count(),3);
  } else {
    assert.equal((await page.locator('.identity .formula').first().textContent()).trim(),'C6H5Br');
    assert.equal(await page.getByRole('link',{name:'Open in Workbench'}).count(),0);
  }
  await shot(page,id+'-next');
  report.cases.push({key,href,target:expected.caseStudy.next.url,rows:values.length,sources:file.sources.length,sha256:sha(download.bytes)});
  step(key+' page, references, JSON and follow-up');
}
async function exchange(format) {
  await page.goto(origin('main')+'/knowledge/cyclohexane-chair');
  await press(page.getByRole('link',{name:'Open in Workbench'}).first());
  await page.locator('#annotations').waitFor({state:'attached'});
  const model=JSON.parse(await readFile('dist/v1/models/cyclohexane.json','utf8'));
  assert.equal(new URL(page.url()).searchParams.get('version'),model.source.version);
  await press(button(page,'Export'));
  const selected=await save(page,page.locator(`dialog [data-action="${format}"]`),'chair.'+format);
  assert.equal(selected.bytes.toString(),model.structure[format]);
  const next=page.locator('.structure-next');
  assert((await next.locator('[role=status]').innerText()).includes(selected.suggested));
  await shot(page,'send-'+format);
  const studio=await newTab(page,next.locator('a'),origin('model')+'/molecule/?mode=upload');
  const pick=studio.locator('input[aria-label="Structure file"]');
  await pick.waitFor({state:'attached'});
  assert.equal(await pick.evaluate(el=>el.files.length),0);
  assert(await button(studio,'Load File').isDisabled());
  await pick.setInputFiles(selected.file);
  await press(button(studio,'Load File'));
  await studio.getByText('Structure loaded',{exact:true}).first().waitFor();
  const panel=studio.locator('.studio-export');
  const exported=await save(studio,button(panel,format.toUpperCase()),'return.'+format);
  assert(selected.bytes.equals(exported.bytes));
  const delivery=panel.getByRole('status').filter({hasText:/download requested/i});
  await delivery.waitFor();
  assert((await delivery.innerText()).includes(exported.suggested));
  await shot(studio,'receive-'+format,true);
  const back=await newTab(studio,panel.locator('a[data-cv-link=main]'),origin('main')+'/workbench?open=file');
  const field=back.locator('#local-file');
  assert.equal(await field.evaluate(el=>el.files.length),0);
  await field.setInputFiles(exported.file);
  await press(button(back,'Open file'));
  await back.locator('#save-state').filter({hasText:'Unsaved changes'}).waitFor({state:'attached'});
  await press(button(back,'Export'));
  const recovered=await save(back,button(back,'Download workspace (.cvault)'),'reopened-'+format+'.cvault');
  const workspace=JSON.parse(recovered.bytes).workspaces[0];
  for(const key of ['atoms','bonds','dimension','unit','id'])assert.deepEqual(workspace.structure[key],model.structure[key],key);
  assert.equal(workspace.notes,'');
  for(const key of ['selection','annotations','measurements'])assert.deepEqual(workspace[key],[]);
  assert.equal(workspace.source.kind,'import');
  assert.deepEqual(workspace.source.links,[]);
  assert.deepEqual(Buffer.from(workspace.attachments[0].base64,'base64'),selected.bytes);
  report.transfers.push({format,bytes:selected.bytes.length,sha256:sha(selected.bytes),atoms:workspace.structure.atoms.length,
    bonds:workspace.structure.bonds.length,unit:workspace.structure.unit,identical:true,source:workspace.source.kind});
  await back.close();
  await studio.close();
  last=page;
  await button(page,'Close dialog').click();
  step(format+' manual transfer through Studio and back, empty file inputs, identical structure');
}
try {
  for(const entry of spectroscopyCases)await example(entry);
  for(const format of ['sdf','mol'])await exchange(format);
  assert.deepEqual(report.errors,[]);
  report.passed=true;
} catch(error) {
  report.failure=error.message.slice(0,650);
  if(last && !last.isClosed())await last.screenshot({path:path.join(out,'issue.png'),fullPage:true}).catch(()=>{});
  throw error;
} finally {
  report.finished=new Date().toISOString();
  await writeFile(path.join(out,'checks.json'),JSON.stringify(report,null,2)+'\n');
  await browser.close();
}

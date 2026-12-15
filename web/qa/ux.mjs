// Only the isolated loopback preview is allowed to simulate failures.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium, firefox, webkit } from 'playwright';

const baseURL = new URL(process.env.CV_PREVIEW || 'http://127.0.0.1:8788').origin;
assert(['127.0.0.1','localhost','[::1]'].includes(new URL(baseURL).hostname));
const engine = process.argv[2] || 'chromium';
const browser = await ({chromium,firefox,webkit})[engine].launch();
const fixture = await readFile(new URL('../content/structures/cyclohexane.sdf',import.meta.url));
const widths = process.argv.slice(3).map(Number);
const errors = [], writes = [];
async function run(width) {
  const options = {baseURL, viewport:{width,height:880}, hasTouch:width<500, locale:'en-GB',
    reducedMotion:'reduce', serviceWorkers:'block'};
  const open = async () => {
    const page = await browser.newPage(options);
    page.setDefaultTimeout(12000);
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',r=>{if(r.method()!=='GET')writes.push(new URL(r.url()).pathname);});
    return page;
  };
  let p=await open();
  const first = s=>p.locator(s).first();
  const press = selector=>width<500 ? first(selector).tap() : first(selector).click();
  const act = name=>press('[data-action="'+name+'"]:visible');
  const annotation='First pair · source SDF';
  const read = async file=>{
    await first('#local-file').setInputFiles(file);
    await act('read');
    await first('#work-title').waitFor();
  };
  let modelRequests=0;
  await p.route('**/v1/models/**',route=>{modelRequests++;return route.abort();});
  await p.goto('/workbench?open=file');
  await first('#local-file').waitFor();
  await p.keyboard.press('Escape');
  await first('dialog').waitFor({state:'hidden'});
  assert.equal(await first('#work-title').count(),0);
  await act('open');
  await read({name:'ring-'+'1234567890'.repeat(12)+'.sdf',mimeType:'chemical/x-mdl-sdfile',buffer:fixture});
  assert.equal(modelRequests,0);
  if(width<=1000)await act('objects');
  const atom = id=>press('[data-atom="a'+id+'"]');
  for(const n of [1,2,3,4])await atom(n);
  await act('measure');
  assert.equal(await first('#selection-size').textContent(),'4 selected');
  assert.match(await first('#measure-help').innerText(),/Deselect/);
  for(const n of [4,3])await atom(n);
  await act('measure');
  await first('#measurements').filter({hasText:'1.5264'}).waitFor();
  await first('#notes').fill('Notebook · water reference');
  const ime=await first('#notes').evaluate(el=>el.dispatchEvent(new KeyboardEvent('keydown',
    {key:'s',ctrlKey:true,bubbles:true,cancelable:true,isComposing:true})));
  assert(ime,'Do not handle save shortcuts during composition');
  await act('annotate');
  await first('#label-text').fill(annotation);
  await p.keyboard.press('Escape');
  await first('#discard-annotation').waitFor();
  await p.keyboard.press('Escape');
  await first('#discard-annotation').waitFor({state:'hidden'});
  assert.equal(await first('#label-text').inputValue(),annotation);
  await press('dialog form [type=submit]');
  await first('dialog').waitFor({state:'hidden'});
  await first('#attachment').setInputFiles({name:'Δ-notes.txt',mimeType:'text/plain',buffer:Buffer.from('Å and °')});
  await first('#attachments').filter({hasText:'Δ-notes.txt'}).waitFor();
  for(const [section,content] of [['attachments','Δ-notes.txt'],['annotations',annotation],['measurements','1.5264']]){
    await press('#'+section+' [data-action="'+(section==='attachments'?'detach':'remove')+'"]');
    assert(!(await first('#'+section).innerText()).includes(content));
    await act('undo');
    await first('#'+section).filter({hasText:content}).waitFor();
  }
  await first('#work-title').fill('');
  await act('save');
  await first('#save-state').filter({hasText:/Name this workspace/}).waitFor();
  await act('export');
  const downloaded=p.waitForEvent('download');
  await act('workspace');
  const dl=await downloaded;
  const bytes=await readFile(await dl.path());
  const workspace=JSON.parse(bytes.toString()).workspaces[0];
  assert(workspace.title.trim());
  assert.equal(workspace.attachments.length,2);
  assert.equal(workspace.measurements.length,1);
  assert.deepEqual(workspace.selection,['a1','a2']);
  assert.equal(workspace.annotations.length,1);
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
  const name=dl.suggestedFilename();
  await p.context().close();
  p=await open();
  await p.goto('/workbench?open=file');
  await read({name,mimeType:'application/octet-stream',buffer:bytes});
  await p.waitForURL(/#workspace=/);
  await p.reload();
  await first('#work-title').waitFor();
  if (!await first('#notes').isVisible()) await act('inspect');
  assert.equal(await first('#notes').inputValue(),workspace.notes);
  for(const [selector,value] of [['#measurements','1.5264'],['#annotations',annotation],['#attachments','Δ-notes.txt']])
    assert((await first(selector).innerText()).includes(value),selector);
  await p.context().close();
  assert.deepEqual(errors,[]);
  assert.deepEqual(writes,[]);
  console.log(JSON.stringify({engine,version:browser.version(),width,modelRequests,writes,errors,
    selectionKept:true,annotationKept:true,undo:['attachment','annotation','measurement'],blankTitleBackup:true,
    importedFresh:true,reloaded:true}));
}
try { for (const width of widths.length?widths:[320,1440]) await run(width); }
finally { await browser.close(); }

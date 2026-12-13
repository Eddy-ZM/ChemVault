import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { chromium, firefox, webkit } from 'playwright';

const baseURL=process.env.CV_PREVIEW || 'http://127.0.0.1:8788';
assert(['127.0.0.1','localhost','[::1]'].includes(new URL(baseURL).hostname),'Use a loopback preview');
const target=path.resolve('.cache/rebuild/flow');
await fs.mkdir(target,{recursive:true});
const engines={chromium,firefox,webkit};
const results=[];
for (const name of process.argv.length>2?process.argv.slice(2):Object.keys(engines)) {
  const browser=await engines[name].launch();
  const requests=[],errors=[];
  let p;
  async function create() {
    const page=await browser.newPage({baseURL,acceptDownloads:true,viewport:{width:1440,height:960}});
    page.setDefaultTimeout(7000);
    page.on('request',req=>{if (new URL(req.url()).origin!==new URL(baseURL).origin) requests.push(req.url());});
    page.on('pageerror',e=>{errors.push(e.message);console.error(name,e.message);});
    page.on('console',msg=>{if (msg.type()==='error') console.error(name,msg.text().slice(0,150));});
    return page;
  }
  const btn=label=>p.getByRole('button',{name:label,exact:true});
  const choose=async labels=>{ for (const id of labels) await btn('Select '+id).click(); };
  const shown=async text=>p.getByText(text,{exact:true}).first().waitFor();
  const screenshot=async label=>p.screenshot({path:path.join(target,name+'-'+label+'.png'),fullPage:true});
  const note='Private geometry – β angle 111.6° <img src=x onerror="alert(1)">';
  const extra=Buffer.from([0,1,3,254,255,60,100,62]);
  try {
    p=await create();
    await p.goto('/');
    await p.locator('main input[name=q]').fill('cyclohexane');
    await p.locator('main .search-box button').click();
    await p.locator('#match-list:not([aria-busy]) a[href="/knowledge/cyclohexane-chair"]').click();
    await p.locator('.preview .viewer canvas:not([hidden])').first().waitFor();
    await screenshot('guide');
    await p.getByRole('link',{name:'Open in Workbench'}).click();
    await p.waitForURL(/workbench\?.*version=pc-00001f8e00000001-v1.*entry=article/);
    await p.locator('#annotations').waitFor();
    assert.match(await p.locator('#annotations').innerText(),/Axial H7/);
    assert.match(await p.locator('#annotations').innerText(),/Equatorial H8/);
    await choose(['C1','C2']);
    await btn('Measure').click();
    await shown('C1–C2 · 1.5264 Å');
    await btn('Clear').click();
    await choose(['C2','C1','C3']);
    await btn('Measure').click();
    await shown('C2–C1–C3 · 111.636°');
    await btn('Annotate').click();
    await p.getByLabel('Annotation',{exact:true}).fill('Chair angle');
    await p.getByRole('dialog').getByRole('button',{name:'Add annotation'}).click();
    await btn('2D').click();
    assert.equal(await btn('Measure').isDisabled(),true);
    assert.equal(await p.locator('[data-atom][aria-pressed=true]').count(),3);
    await btn('3D').click();
    await btn('Rotate left').click();
    await btn('Zoom in').click();
    await p.getByLabel('Display style').selectOption('stick');
    await p.locator('#notes').fill(note);
    await p.locator('#attachment').setInputFiles({name:'test.dat',mimeType:'application/octet-stream',buffer:extra});
    await p.getByText('test.dat',{exact:true}).waitFor();
    await btn('Save').click();
    await shown('Saved in this browser');
    assert.equal(await p.locator('#notice').isVisible(),false,'Attachment reminder remained after save');
    const url=p.url();
    assert.match(url,/#workspace=/);
    await p.reload();
    await shown('Saved in this browser');
    async function verifyPage(){
      await p.locator('#notes').waitFor();
      assert.equal(await p.locator('#notes').inputValue(),note);
      assert.equal(await p.locator('#display-style').inputValue(),'stick');
      assert.equal(await p.locator('#selection').textContent(),'C2–C1–C3');
      assert.match(await p.locator('#annotations').innerText(),/Chair angle/);
      assert.equal(await p.locator('#measurements .observation').count(),2);
      assert.equal(await p.locator('#attachments .observation').count(),2);
      assert.equal(await p.locator('img[src=x]').count(),0);
    }
    await verifyPage();
    await p.getByRole('link',{name:'My Vault',exact:true}).click();
    await p.locator('.vault-list .item-name a').first().waitFor();
    await screenshot('vault');
    await p.locator('.vault-list').getByRole('link',{name:'The cyclohexane chair',exact:true}).click();
    await p.waitForURL(url);
    await verifyPage();
    await screenshot('workbench');
    const getBackup=async suffix=>{
      await btn('Export').click();
      await p.getByRole('dialog').getByText(/original file plus 1 attachment\./).waitFor();
      const saved=p.waitForEvent('download');
      await btn('Download workspace (.cvault)').click();
      const file=path.join(target,name+'-'+suffix+'.cvault');
      await (await saved).saveAs(file);
      return file;
    };
    const file=await getBackup('before');
    const before=JSON.parse(await fs.readFile(file,'utf8')).workspaces[0];
    assert.equal(before.source.entryKey,'article:cyclohexane-chair');
    assert.equal(before.source.version,'pc-00001f8e00000001-v1');
    assert.equal(before.view.zoom,1.16);
    assert.deepEqual(Buffer.from(before.attachments[0].base64,'base64'),await fs.readFile('web/content/structures/cyclohexane.sdf'));
    assert.deepEqual(Buffer.from(before.attachments[1].base64,'base64'),extra);
    await p.context().close();
    p=await create();
    await p.goto('/workbench?open=file');
    await p.locator('#local-file').setInputFiles(file);
    await btn('Open file').click();
    await p.waitForURL(/#workspace=/,{timeout:18000});
    await verifyPage();
    const after=JSON.parse(await fs.readFile(await getBackup('after'),'utf8')).workspaces[0];
    assert.deepEqual(after,before);
    assert.deepEqual(requests,[]);
    assert.deepEqual(errors,[]);
    const report={engine:name,version:browser.version(),source:after.source.version,atomCount:after.structure.atoms.length,
      measurementCount:after.measurements.length,annotations:after.annotations.length,files:after.attachments.length,
      vaultReopened:true,newContextIdentical:true,externalRequests:requests.length,scriptErrors:errors.length};
    results.push(report);
    console.log(report);
  } catch(error) {
    if (p && !p.isClosed()) {
      console.error(p.url(),(await p.locator('body').innerText()).slice(0,1900));
      await screenshot('failure');
    }
    throw error;
  } finally { await browser.close(); }
}
await fs.writeFile(path.join(target,'results.json'),JSON.stringify(results,null,2));

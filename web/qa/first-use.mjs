// Use fresh, signed-out desktop windows. Never run against a hosted vault.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import axe from 'axe-core';
import { chromium } from 'playwright';

const baseURL=new URL(process.env.CV_PREVIEW||'http://127.0.0.1:8788').origin;
assert(['localhost','127.0.0.1','[::1]'].includes(new URL(baseURL).hostname),'Use a loopback preview');
const chrome=process.env.CV_FIRST_USE_CHROME==='1';
const folder='.cache/rebuild/first-use/'+(chrome?'chrome':'chromium');
await mkdir(folder,{recursive:true});
const browser=await chromium.launch(chrome?{channel:'chrome'}:{});
const report={baseURL,browser:browser.version(),axe:axe.version,windows:[]};

async function check(width) {
  const viewport={width,height:640};
  const result={viewport,checks:[],screens:[],errors:[],unexpected:[]};
  report.windows.push(result);
  const note='Check atom labels before comparing conformers.';
  let page;
  const $=selector=>page.locator(selector);
  const act=name=>$('[data-action="'+name+'"]');
  const key=k=>page.keyboard.press(k);
  const pass=message=>result.checks.push(message);
  async function fresh() {
    await page?.context().close();
    page=await browser.newPage({baseURL,viewport,serviceWorkers:'block',locale:'en-GB'});
    page.setDefaultTimeout(18000);
    page.on('pageerror',error=>result.errors.push(error.message));
    await page.addInitScript({content:axe.source});
    await page.context().route('**/*',async route=>{
      const req=route.request(), url=new URL(req.url());
      if (url.origin!==baseURL || req.method()!=='GET' ||
          [decodeURIComponent(url.href),...Object.values(await req.allHeaders())].some(v=>v.includes(note))) {
        result.unexpected.push([req.method(),url.origin]);
        return route.abort();
      }
      return route.continue();
    });
  }
  async function screen(name) {
    await page.evaluate(()=>document.fonts.ready);
    const shot=width+'-'+name+'.png';
    await page.screenshot({path:folder+'/'+shot,fullPage:true,animations:'disabled'});
    const state=await page.evaluate(async()=>{
      const overflow=document.documentElement.scrollWidth-innerWidth;
      const scan=await window.axe.run(document,{runOnly:{type:'tag',
        values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']},resultTypes:['violations']});
      return {overflow,violations:scan.violations.map(v=>[v.id,v.nodes.map(n=>[n.target,n.failureSummary])])};
    });
    result.screens.push({shot,...state});
    assert.equal(state.overflow,0,shot);
    assert.deepEqual(state.violations,[],shot);
  }
  async function tabFrom(from,to) {
    await $(from).focus();
    await key('Tab');
    assert(await $(to).evaluate(node=>node===document.activeElement && node.matches(':focus-visible') &&
      getComputedStyle(node).outlineStyle!=='none' && node.getBoundingClientRect().height>=44),to);
  }
  async function save() {
    await act('save').click();
    await $('#save-state').filter({hasText:'Saved in this browser'}).waitFor();
    assert.match(page.url(),/#workspace=/);
  }
  async function openSaved(name) {
    await page.goto('/vault');
    await $('.vault-item').first().waitFor();
    await $('.vault-tools input').fill(name);
    const open=page.getByRole('link',{name:'Open '+name,exact:true});
    const title='.vault-item .item-name a';
    const href=await $(title).getAttribute('href');
    assert.match(href,/^\/workbench#workspace=/);
    assert.equal(await open.getAttribute('href'),href);
    assert.match(await $('.storage-hint').innerText(),/Saved in this browser[\s\S]*Signing in does not sync/);
    for (const action of ['rename','export','trash']) assert(await act(action).isVisible());
    await tabFrom(title,'.vault-item a.vault-open');
    if (name==='Caffeine') await screen('vault');
    await key('Enter');
    await page.waitForURL(baseURL+href);
    assert.equal(await $('#work-title').inputValue(),name);
  }
  async function download() {
    await act('export').click();
    const file=page.waitForEvent('download');
    await act('workspace').click();
    return readFile(await (await file).path());
  }
  async function caffeine() {
    await page.goto('/');
    assert.match(await $('.model-source').innerText(),/Generated conformer.*CID 2519/s);
    await $('.feature-model').scrollIntoViewIfNeeded();
    await act('2d').click();
    await $('.feature-model [data-action="2d"][aria-pressed=true]').waitFor();
    await act('3d').click();
    await $('.feature-model .viewer canvas:not([hidden])').first().waitFor();
    await screen('home');
    await $('#catalogue-query').fill('caffiene');
    await key('Enter');
    await $('#match-list .empty').waitFor();
    assert.equal(await $('#catalog-form input').inputValue(),'caffiene');
    assert.match(await $('#result-count').innerText(),/^0 records in ChemVault for “caffiene”/);
    assert.match(await $('#external p').first().innerText(),/“caffiene” to NCBI PubChem\. No files, notes or local results/);
    for (const id of ['custom-smiles','custom-draw','pubchem']) assert(await act(id).isVisible());
    assert.equal(await $('#spelling a').getAttribute('href'),'/search?q=caffeine');
    await tabFrom('.filters .btn','#spelling a');
    await screen('spelling');
    await key('Enter');
    await $('#match-list a[href="/molecules/caffeine"]').waitFor();
    assert.equal(page.url(),baseURL+'/search?q=caffeine');
    assert(await $('#result-count').evaluate(el=>el===document.activeElement));
    await page.goBack();
    await $('#spelling a').waitFor();
    await $('#catalog-form input').fill('different');
    assert.equal(await $('#spelling a').isVisible(),false);
    assert.equal(await act('pubchem').count(),0);
    await $('#catalog-form input').fill('caffiene');
    await $('#spelling a').click();
    await $('#match-list a[href="/molecules/caffeine"]').click();
    pass('Home preview, explicit local spelling suggestion, back and stale hint removal');
    await $('.identity .record-review').waitFor();
    await $('.preview [data-action="3d"]:enabled').waitFor();
    await $('.identity [data-action=favorite]:enabled').waitFor();
    assert.match(await $('.identity .review-meta').innerText(),/Needs review/);
    assert.match(await $('.identity .record-review').innerText(),/Check the sources before citing/);
    await screen('record');
    await tabFrom('.trail a','.review-meta a');
    await key('Enter');
    await $('#sources:focus').waitFor();
    await key('Tab');
    assert.equal(await $('#sources a:focus').getAttribute('href'),'https://pubchem.ncbi.nlm.nih.gov/compound/2519');
    const links=page.getByRole('link',{name:'Open in Workbench',exact:true});
    const workspaces=await links.evaluateAll(nodes=>nodes.map(a=>a.getAttribute('href')));
    assert.equal(new Set(workspaces).size,1);
    assert.match(workspaces[0],/^\/workbench\?record=compound%3Acaffeine&version=/);
    await links.first().click();
    await $('.stage .viewer canvas:not([hidden])').first().waitFor();
    assert.equal(await $('#work-title').inputValue(),'Caffeine');
    if (width<=1000) await $('.mobile-panels [data-action=objects]').click();
    for (const id of ['O1','C7']) await page.getByRole('button',{name:'Select '+id,exact:true}).click();
    await act('measure').click();
    await $('#measurements').filter({hasText:'O1–C7 · 2.3419 Å'}).waitFor();
    await $('#notes').fill(note);
    // The in-editor finder must never replace the active, unsaved notebook.
    await act('find').click();
    const finder=$('dialog.finder input');
    await finder.fill('apsirin');
    await $('dialog.finder [data-action=spelling]').waitFor();
    assert.equal(await finder.inputValue(),'apsirin');
    assert.match(await $('.finder-more').innerText(),/name or CID to NCBI PubChem.*notes and files stay here/);
    await screen('finder');
    await $('dialog.finder [data-action=spelling]').press('Enter');
    await $('dialog.finder [data-cid="2244"]').waitFor();
    assert.equal(await finder.inputValue(),'aspirin');
    await finder.dispatchEvent('keydown',{key:'Escape',isComposing:true});
    assert.ok(await finder.isVisible());
    await key('Escape');
    await $('dialog.finder').waitFor({state:'detached'});
    assert.ok(await act('find').evaluate(node=>node===document.activeElement));
    assert.equal(await $('#work-title').inputValue(),'Caffeine');
    assert.equal(await $('#notes').inputValue(),note);
    pass('Find molecule spelling correction retains the unsaved Caffeine notebook');
    await save();
    await page.reload();
    async function verify() {
      assert.equal(await $('#notes').inputValue(),note);
      assert.match(await $('#measurements').textContent(),/O1–C7 · 2\.3419 Å/);
    }
    await verify();
    await openSaved('Caffeine');
    await verify();
    if (width<=1000) await $('.mobile-panels [data-action=inspect]').click();
    await screen('restored');
    pass('Review and source link, O1–C7 distance, note, reload, Vault and keyboard Open');
    const bytes=await download();
    await fresh();
    await page.goto('/vault');
    await $('#vault-content .empty').waitFor();
    assert.equal(await $('.vault-item').count(),0);
    await act('restore-backup').click();
    await $('#local-file').setInputFiles({name:'first.cvault',mimeType:'application/octet-stream',buffer:bytes});
    await act('read').click();
    await $('.vault-item a.vault-open').click();
    await verify();
    assert.ok(bytes.equals(await download()),'Workspace changed across export and fresh import');
    result.backup={bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')};
    pass('Fresh-context .cvault import and byte-identical re-export');
  }
  async function create() {
    await page.goto('/workbench?create=1');
    const submit=()=>$('.builder button[type=submit]').click();
    const example='2,2-dimethylpentane';
    await act('example-name').click();
    await $('.preview-description strong').waitFor();
    assert.equal(await $('#chemical-name').inputValue(),example);
    assert.equal(await $('#molecule-geometry').inputValue(),'auto');
    assert.equal(await $('#geometry-hint').textContent(),'');
    await screen('create');
    await submit();
    await $('.stage .viewer canvas:not([hidden])').first().waitFor();
    assert.equal(await $('#work-title').inputValue(),example);
    assert.equal(await act('measure').isEnabled(),true);
    assert.equal(await $('#notice').isVisible(),false);
    assert.match(await $('#measure-help').textContent(),/Local 3D estimate/);
    const model=await $('.stage .viewer').boundingBox();
    assert.ok(model.y+model.height/2<viewport.height && (await $('.work-head').boundingBox()).y>=0);
    await page.screenshot({path:folder+'/'+width+'-estimate-viewport.png',animations:'disabled'});
    await screen('estimate');
    const leave=page.getByRole('navigation',{name:'Main navigation'}).getByRole('link',{name:'My Vault'});
    await Promise.all([page.waitForEvent('dialog').then(async d=>{
      assert.equal(d.type(),'beforeunload');
      await d.dismiss();
    }),leave.click()]);
    assert.equal(await $('#work-title').inputValue(),example);
    if (width<=1000) await $('.mobile-panels [data-action=objects]').click();
    for (const id of ['a1','a2']) await $('[data-atom="'+id+'"]').click();
    await act('measure').click();
    await $('#notes').fill(note);
    const measurement=await $('#measurements .observation').innerText();
    assert.match(measurement,/Å/);
    await save();
    await openSaved(example);
    assert.equal(await $('#notes').inputValue(),note);
    assert.equal((await $('#measurements .observation').textContent()).trim(),measurement);
    pass('Default example, real 3D measurement, unsaved warning cancelled, saved copy restored');
    const unspecified='2,3-dimethylpentane';
    const stereo=$('#molecule-stereo');
    const warning=$('#measure-help').filter({hasText:'Assumed stereochemistry'});
    async function previewConfiguration(index) {
      await $('.sketch-preview .small').filter({hasText:'Example configuration '+(index+1)+' of 2'}).waitFor();
      await $('.sketch-preview .viewer canvas:not([hidden])').first().waitFor();
      assert.equal(await stereo.inputValue(),String(index));
      const text=await $('#geometry-hint').innerText();
      assert.match(text,/Stereochemistry is unspecified/i);
      const example=/example configuration \(([RS])\)/i.exec(text);
      assert.ok(example,'Identify the example without changing the supplied structure');
      return example[1];
    }
    async function assumedModel() {
      await $('dialog.creator').waitFor({state:'detached'});
      await $('.stage .viewer canvas:not([hidden])').first().waitFor();
      // Labels appear only after a worker checks the saved structure.
      await warning.filter({hasText:/Assumed stereochemistry \([RS]\)/}).waitFor();
      assert.equal(await act('3d').getAttribute('aria-pressed'),'true');
      for (const action of ['3d','measure','edit-copy']) assert(await act(action).isEnabled(),action);
      const configuration=/Assumed stereochemistry \(([RS])\)/.exec(await warning.innerText());
      assert.ok(configuration,'The workbench must identify the assumed configuration');
      return configuration[1];
    }
    await page.goto('/workbench?create=1');
    await $('#chemical-name').fill(unspecified);
    const initial=await previewConfiguration(0);
    assert(await act('use-smiles').isVisible());
    assert.equal(await stereo.locator('option').count(),2);
    await stereo.selectOption('1');
    const selected=await previewConfiguration(1);
    assert.notEqual(initial,selected);
    await act('toggle-preview').click();
    await $('.sketch-preview .diagram').waitFor();
    await act('toggle-preview').click();
    assert.equal(await previewConfiguration(1),selected);
    assert.equal(await $('#chemical-name').inputValue(),unspecified);
    await screen('stereo-preview');
    await submit();
    const original=await assumedModel();
    assert.equal(original,selected);
    const hint=await warning.boundingBox();
    assert.ok((await $('.work-head').boundingBox()).y>=0 && hint.y+hint.height<viewport.height);
    await screen('stereo');
    if (width<=1000) await $('.mobile-panels [data-action=objects]').click();
    for (const id of ['a1','a2']) await $('[data-atom="'+id+'"]').click();
    await act('measure').click();
    const distance=await $('#measurements .observation').innerText();
    assert.match(distance,/Å/);
    if (width<=1000) await $('.mobile-panels [data-action=canvas]').click();
    await act('clear').click();
    await save();
    await page.reload();
    assert.equal(await assumedModel(),original);
    await openSaved(unspecified);
    assert.equal(await assumedModel(),original);
    assert.equal((await $('#measurements .observation').textContent()).trim(),distance);
    await act('edit-copy').press('Enter');
    await $('#molecule-smiles:focus').waitFor();
    assert.equal(await previewConfiguration(1),selected);
    const input=await $('#molecule-smiles').inputValue();
    assert.ok(input);
    assert.doesNotMatch(input,/@/);
    await stereo.selectOption('0');
    assert.equal(await previewConfiguration(0),initial);
    assert.equal(await $('#molecule-smiles').inputValue(),input);
    await $('#molecule-label').fill('Alternate configuration');
    await submit();
    const alternate=await assumedModel();
    assert.equal(alternate,initial);
    assert.equal(await $('#measurements .observation').count(),0);
    await save();
    await openSaved('Alternate configuration');
    assert.equal(await assumedModel(),alternate);
    await act('edit-copy').click();
    await previewConfiguration(0);
    await $('#molecule-smiles').fill('CC(C)[C@H](CC)C');
    await stereo.waitFor({state:'hidden'});
    await $('.sketch-preview .viewer canvas:not([hidden])').first().waitFor();
    await $('#molecule-label').fill('Specified copy');
    await submit();
    await $('dialog.creator').waitFor({state:'detached'});
    assert.equal(await $('#work-title').inputValue(),'Specified copy');
    assert.equal(await act('measure').isEnabled(),true);
    assert.equal(await warning.count(),0);
    await save();
    await openSaved('Specified copy');
    assert.equal(await warning.count(),0);
    assert.equal(await act('measure').isEnabled(),true);
    await openSaved(unspecified);
    assert.equal(await assumedModel(),original);
    assert.equal((await $('#measurements .observation').textContent()).trim(),distance);
    pass('Unspecified 3D preview, switched assumptions and explicit stereochemistry reopen as separate measured workspaces');
  }
  try {
    await fresh();
    await caffeine();
    await create();
    assert.deepEqual(result.errors,[]);
    assert.deepEqual(result.unexpected,[]);
    console.log('PASS',width,result.checks.length,'first-visit checks,',result.screens.length,'layouts and axe scans');
  } catch (error) {
    console.error(width,page?.url(),result.checks,result.errors,result.unexpected);
    await page?.screenshot({path:folder+'/'+width+'-failure.png',fullPage:true}).catch(()=>{});
    throw error;
  } finally { await page?.context().close(); }
}

try {
  for (const width of [1024,460,390]) await check(width);
} finally {
  await browser.close();
  await writeFile(folder+'/results.json',JSON.stringify(report,null,2)+'\n');
}

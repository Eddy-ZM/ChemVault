// Local only. Intercept the model and index once to exercise their failure paths.
// All recent items, including the long title, come from the normal Save action.
import { chromium, firefox, webkit } from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { molecularTools } from '../../design/products.mjs';

const baseURL=new URL(process.env.CV_PREVIEW||'http://127.0.0.1:8788').origin;
assert(['127.0.0.1','localhost','[::1]'].includes(new URL(baseURL).hostname));
const name=process.argv[2]||'chromium';
const engines={chromium,firefox,webkit,edge:chromium};
assert(Object.hasOwn(engines,name));
const browser=await engines[name].launch(name==='edge'?{channel:'msedge'}:{});
const folder=path.resolve('.cache/rebuild/polish',name);
await fs.mkdir(folder,{recursive:true});
const result={name,baseURL,version:browser.version(),checks:[],recent:[],layouts:[],errors:[],passed:false};
const pass=message=>result.checks.push(message);
const viewport={width:1440,height:900};
const page=await browser.newPage({baseURL,viewport,locale:'en-GB',timezoneId:'Europe/London',serviceWorkers:'block'});
page.setDefaultTimeout(12000);
page.on('pageerror',err=>result.errors.push(err.message));
const $=selector=>page.locator(selector);
const key=shortcut=>page.keyboard.press(shortcut);
const settle=()=>page.evaluate(async()=>{
  await document.fonts.ready;
  await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
});
async function shot(id) {
  await settle();
  const spill=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
  assert(spill<2,id+' overflows by '+spill+'px');
  await page.screenshot({path:path.join(folder,id+'.png'),animations:'disabled',caret:'hide'});
}
async function home() {
  await page.goto('/');
  await $('.feature-model [data-action="2d"]:enabled').waitFor();
  await settle();
}
async function verifySearch() {
  const trigger=$('.nav-search');
  const apple=await page.evaluate(()=>/Mac|iPhone|iPad|iPod/i.test(navigator.userAgentData?.platform||navigator.platform));
  assert.equal(await trigger.locator('kbd').textContent(),apple?'Cmd K':'Ctrl K');
  for (const shortcut of ['Control+k','Meta+k','Control+/','Meta+/','click']) {
    await $('#main').focus();
    if (shortcut==='click') await trigger.click();
    else await key(shortcut);
    const entry=$('dialog[open] input');
    await entry.waitFor();
    assert(await entry.evaluate(e=>e===document.activeElement));
    assert.match(await $('dialog h2').innerText(),/knowledge and molecules/i);
    await entry.fill('caffeine');
    if (shortcut==='Control+k') await shot('knowledge-search');
    await key('Escape');
    await $('dialog').waitFor({state:'detached'});
    assert(await (shortcut==='click'?trigger:$('#main')).evaluate(e=>document.activeElement===e),shortcut);
  }
  const conflicts=await page.evaluate(()=>{
    const field=document.querySelector('main input[type=search]');
    const edit=document.createElement('div');
    edit.contentEditable='true';
    edit.innerHTML='<strong>Editing</strong>';
    document.body.append(edit);
    const checks=[[field,{}],[edit.firstChild,{}],[document.body,{isComposing:true}],[document.body,{shiftKey:true}],
      [document.body,{altKey:true}],[document.body,{metaKey:true}],[document.body,{repeat:true}]];
    const allowed=checks.map(([target,options])=>target.dispatchEvent(new KeyboardEvent('keydown',
      {key:'k',bubbles:true,cancelable:true,ctrlKey:true,...options})));
    edit.remove();
    return allowed;
  });
  assert(conflicts.every(Boolean));
  await $('cv-products .switch').click();
  await key('Control+k');
  assert.equal(await $('body > dialog').count(),0);
  await key('Escape');
  await $('cv-products dialog').waitFor({state:'detached'});
  pass('Scoped search, Ctrl/Cmd K, legacy slash, Escape with a value, trigger focus, IME and editor exclusions');

  const waitForIndex=Promise.withResolvers();
  await page.route('**/v1/catalog.json',async route=>{
    await waitForIndex.promise;
    await route.fulfill({status:503,body:''});
  },{times:1});
  await key('Control+k');
  await $('dialog input').fill('cv-no-such-record-871056');
  await $('dialog input').press('Enter');
  await $('#match-list[aria-busy=true]').waitFor();
  assert.match(await $('#result-count').innerText(),/Searching/);
  await shot('loading-search');
  waitForIndex.resolve();
  await $('#result-count[data-tone=error]').waitFor();
  await shot('failed-search');
  await $('[data-action=retry-search]').click();
  await $('#match-list .empty').waitFor();
  assert.match(await $('#result-count').innerText(),/^0 records/);
  assert.match(await $('#match-list .empty').innerText(),/No matching records/);
  await shot('no-records');
  pass('Loading, controlled 503, retry against real index, genuine zero results');
}
async function verifyModel(width) {
  await page.setViewportSize({width,height:width===390?844:900});
  const gate=Promise.withResolvers();
  await page.route('**/v1/models/caffeine.json',async r=>{
    await gate.promise;
    await r.fulfill({status:503,body:''});
  },{times:1});
  await page.goto('/',{waitUntil:'domcontentloaded'});
  await $('.feature-model .viewer[aria-busy=true] svg').waitFor();
  // Scrolling a retry button into view changes viewport coordinates. Compare
  // document coordinates, including the start of the section below the viewer.
  const box=async()=>{
    await settle();
    return $('.feature-model .model-scene').evaluate(node=>{
      const r=node.getBoundingClientRect();
      return {x:r.left+scrollX,y:r.top+scrollY,width:r.width,height:r.height,
        below:document.querySelector('.study').getBoundingClientRect().top+scrollY};
    });
  };
  const loading=await box();
  await shot('loading-model-'+width);
  gate.resolve();
  await $('[data-action=retry-model]').waitFor();
  assert(await $('.feature-model .viewer svg').isVisible());
  const failed=await box();
  await shot('retry-model-'+width);
  await $('[data-action=retry-model]').click();
  await $('.feature-model [data-action="3d"][aria-pressed=true]').waitFor();
  await $('.feature-model .viewer canvas:visible').first().waitFor();
  const loaded=await box();
  assert(!await $('#notice').isVisible());
  const maxDelta=Math.max(...[failed,loaded].flatMap(r=>Object.keys(loading).map(k=>Math.abs(loading[k]-r[k]))));
  result.layouts.push({width,loading,failed,loaded,maxDelta});
  assert(maxDelta<=1,JSON.stringify(result.layouts.at(-1)));
  pass('Readable fallback, retry and stable scene at '+width);
}

async function verifyRecent() {
  await page.setViewportSize(viewport);
  await home();
  assert(!await $('#recent').isVisible());
  await shot('recent-0');
  const titles=['Caffeine · ring geometry','Caffeine · carbonyl oxygen','Caffeine · R3',
    'Caffeine · '+('C8H10N4O2'.repeat(11))+' <C1 & O2>'];
  const ids=[];
  for (const [i,title] of titles.entries()) {
    await $('.welcome a[href^="/workbench?record="]').click();
    await $('#work-title').fill(title);
    await $('#notes').fill('Local browser test '+(i+1));
    await page.getByRole('button',{name:'Save',exact:true}).click();
    await $('#save-state').getByText('Saved in this browser',{exact:true}).waitFor();
    await page.waitForURL(/#workspace=/);
    ids.unshift(new URL(page.url()).hash);
    await home();
    const rows=$('.recent-list a');
    await rows.first().waitFor();
    assert.deepEqual(await rows.locator('strong').allTextContents(),titles.slice(0,i+1).reverse().slice(0,3));
    assert.deepEqual(await rows.evaluateAll(links=>links.map(a=>a.hash)),ids.slice(0,3));
    assert(await rows.evaluateAll(links=>links.every(a=>{
      const time=a.querySelector('time');
      return Number.isFinite(Date.parse(time.dateTime)) && time.textContent.includes('Updated') && a.innerText.includes('Open');
    })));
    assert.match(await $('#recent').innerText(),/Saved in this browser/);
    for (const width of [1440,900,390,320]) {
      await page.setViewportSize({width,height:width<500?844:900});
      await settle();
      await $('#recent').evaluate(e=>e.scrollIntoView({block:'center'}));
      const rect=await $('#recent').boundingBox();
      const latest=await rows.first().locator('strong').evaluate(el=>({
        title:el.title, lines:el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight)
      }));
      assert.equal(latest.title,title);
      assert(latest.lines<=3.05);
      result.recent.push({saved:i+1,visible:await rows.count(),width,height:rect.height});
      if (width===1440 && !i) assert(rect.height<=100);
      if(i!==2) await shot('recent-'+(i+1)+'-'+width);
    }
    await page.setViewportSize(viewport);
  }
  assert.equal(new Set(ids).size,4);
  await $('.recent-all').click();
  await $('.vault-list .item-name a').nth(3).waitFor();
  assert.deepEqual(await $('.vault-list .item-name a').allTextContents(),titles.reverse());
  pass('0, 1, 2 and 4 real records, newest three in order, view all, long and escaped titles');
}
try {
  await home();
  await verifySearch();
  for (const width of [1440,390,320]) await verifyModel(width);
  await verifyRecent();
  await page.goto('/pages/molecular-modeling');
  for(const tool of Object.values(molecularTools)) {
    assert.equal(await page.getByRole('heading',{name:tool.name,exact:true}).count(),1);
    assert((await $('.tool-comparison').innerText()).includes(tool.input));
  }
  await shot('tools');
  pass('Three tool names and capabilities are sourced from the shared definition');
  assert.deepEqual(result.errors,[]);
  result.passed=true;
} catch (error) {
  result.failure=error.message.slice(0,500);
  await page.screenshot({path:path.join(folder,'failure.png')}).catch(()=>{});
  throw error;
} finally {
  await fs.writeFile(path.join(folder,'results.json'),JSON.stringify(result,null,2)+'\n');
  console.log(name,result.passed,result.checks,result.layouts.map(r=>r.maxDelta));
  await browser.close();
}

// Run against a Pages preview. Chromium covers the full matrix, the other engines smoke-test navigation.
import assert from 'node:assert/strict';
import { version as designVersion } from '../../design/products.mjs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, firefox, webkit } from 'playwright';

const baseURL=process.env.CV_PREVIEW || 'http://127.0.0.1:8788';
const origin=new URL(baseURL).origin;
assert(['127.0.0.1','localhost','[::1]'].includes(new URL(baseURL).hostname),'Use a loopback preview');
const target=path.resolve('.cache/rebuild/navigation');
await fs.mkdir(target,{recursive:true});
const engines={chromium,firefox,webkit};
const caffeine='/molecules/caffeine';
const alias='1,3,7-trimethylxanthine';
const row={CID:2519,Title:'Caffeine',MolecularFormula:'C8H10N4O2',InChIKey:'RYYVLZVUVIJVGH-UHFFFAOYSA-N'};
const identifiers=[alias,'C₈H₁₀N₄O₂','58‑08‑2','CAS 58-08-2','PubChem CID 2519',
  row.InChIKey,'CN1C=NC2=C1C(=O)N(C(=O)N2C)C'];
const legacy=[
  ['/pages/record.html?focus=compound%3Acaffeine',caffeine],
  ['/index.html?q=NaBH4','/search?q=NaBH4'],
  ['/platform','/knowledge'],
  ['/compounds','/molecules'],
  ['/search?q=caffeine&scope=compound','/molecules?q=caffeine'],
  ['/record?type=reagent&id=ethanol','/knowledge/reagent/ethanol'],
  ['/record?id=ethanol','/search?q=ethanol'],
  ['/record?type=compound&id=missing','/search?q=missing&type=compound'],
  ['/pages/search?source=imported&q=old-private-query','/vault'],
  ['/pages/search.html?q=ethyl%20acetate','/search?q=ethyl+acetate'],
  ['/pages/search?q=aldehyde&scope=reagent&facet=Reduction','/knowledge?q=aldehyde&type=reagent&topic=Reduction'],
  ['/app?view=molecule-explorer&q=aspirin','/molecules?q=aspirin'],
  ['/pages/workbench.html?id=suzuki-miyaura-platform','/knowledge/reaction/suzuki-miyaura-platform'],
  ['/pages/workbench?tab=routes&start=Alkene&goal=Epoxide','/knowledge/route/route-alkene-epoxide'],
  ['/workbench?id=ferrocene','/molecules/ferrocene'],
  ['/pages/atlas.html?id=sn1','/knowledge/mechanism/sn1'],
  ['/pages/research.html?case=unknown-carbonyl','/knowledge/research-case/unknown-carbonyl'],
  ['/pages/research.html','/archive/research'],
  ['/workbench?id=caffeine','/workbench?record=compound%3Acaffeine']
];

async function run(name) {
  const browser=await engines[name].launch();
  const page=await browser.newPage({baseURL,viewport:{width:1360,height:900},serviceWorkers:'block'});
  page.setDefaultTimeout(10000);
  const $=selector=>page.locator(selector);
  const button=label=>page.getByRole('button',{name:label,exact:true});
  const action=id=>$('[data-action="'+id+'"]');
  const cards=$('#match-list .result-card');
  const links=()=>cards.evaluateAll(items=>items.map(item=>item.getAttribute('href')));
  const screenshot=label=>page.screenshot({path:path.join(target,name+'-'+label+'.png'),fullPage:true});
  const errors=[],outbound=[],requests=[],checks=[];
  const secret='vault-note-body-6c61c05b';
  const pubchem='https://pubchem.ncbi.nlm.nih.gov';
  const property='/property/Title,MolecularFormula,InChIKey/JSON';
  let nextMock;
  page.on('pageerror',error=>errors.push(error.message));
  // Block the network boundary even on an unexpected request. Only arm one exact public URL per click.
  await page.context().route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url());
    const headers=await req.allHeaders();
    if ([req.url(),req.postData(),...Object.values(headers)].some(value=>value?.includes(secret))) {
      errors.push('Private note in a request');
      return route.abort();
    }
    if (url.origin===origin) return route.continue();
    if (!nextMock || url.href!==nextMock.url || req.method()!=='GET' || headers.referer || headers.cookie || req.postData()) {
      outbound.push(url.origin);
      return route.abort();
    }
    const {status,hold}=nextMock;
    nextMock=null;
    requests.push({path:url.pathname,status});
    if (hold) {
      await hold.promise;
      return route.abort();
    }
    await route.fulfill({status,headers:{'access-control-allow-origin':'*'},json:status===200?{PropertyTable:{Properties:[row]}}:{}});
  });
  function check(label) {
    assert.deepEqual(errors,[],label+' script or privacy error');
    assert.deepEqual(outbound,[],label+' unexpected external requests');
    checks.push(label);
  }
  async function at(expected) {
    const dest=new URL(expected,origin);
    await page.waitForURL(url=>url.origin===origin && url.pathname===dest.pathname &&
      url.searchParams.toString()===dest.searchParams.toString() && url.hash===dest.hash,{waitUntil:'domcontentloaded'});
  }
  async function ready(expected) {
    await at(expected);
    await $('.filters select:enabled').first().waitFor();
    await $('#match-list:not([aria-busy]) :is(.results,.empty)').waitFor();
    assert.equal(await $('#catalog-form input').inputValue(),new URL(expected,origin).searchParams.get('q')||'');
    assert.match(await $('#result-count').innerText(),/^[\d,]+ records?\b/);
  }
  async function search(q) {
    await $('#catalog-form input').fill(q);
    await $('#catalog-form button').click();
    await ready('/search?'+new URLSearchParams({q}));
  }
  async function delayedControls() {
    let release;
    const gate=new Promise(resolve=>{release=resolve;});
    const chunk=`**/v1/assets/${designVersion}-record-*.js`;
    await page.route(chunk,async route=>{await gate;await route.continue();},{times:1});
    try {
      const requested=page.waitForRequest(chunk);
      await page.goto(caffeine,{waitUntil:'domcontentloaded'});
      await requested;
      for (const id of ['favorite','export-record','2d','3d','reset','rotate']) {
        assert.equal(await action(id).isDisabled(),true,id+' enabled before binding');
      }
    } finally { release(); }
    await action('favorite').click();
    await button('Remove from favorites').waitFor();
    await action('3d').click();
    await $('.viewer canvas:not([hidden])').first().waitFor();
    assert.equal(await action('rotate').isEnabled(),true);
    await action('export-record').click();
    await page.getByRole('dialog').waitFor();
    await button('Close dialog').click();
    await page.reload();
    await button('Remove from favorites').waitFor();
    assert.equal(await $('body').getAttribute('data-key'),'compound:caffeine');
    assert.equal(await $('link[rel=canonical]').getAttribute('href'),'https://chemvault.science'+caffeine);
    check('delayed controls, favorite, export and reload');
  }
  async function searches() {
    await page.goto('/');
    await $('#main input[type=search]').fill('Caffeine');
    await $('#main input[type=search]').press('Enter');
    await ready('/search?q=Caffeine');
    assert.equal(await cards.first().getAttribute('href'),caffeine);
    for (const query of identifiers) {
      await search(query);
      assert.equal(await $('#spelling a').count(),0,query);
      assert.equal(await cards.first().getAttribute('href'),caffeine,query);
    }
    await search('C8H8O');
    assert.equal(await $('#spelling a').count(),0);
    const choices=['/molecules/acetophenone','/molecules/styrene-oxide'];
    assert.deepEqual((await links()).sort(),choices);
    await screenshot('choices');
    for (const url of choices) {
      await $('#match-list a[href="'+url+'"]').click();
      await at(url);
      assert.equal(await $('body').getAttribute('data-key'),'compound:'+url.split('/').pop());
      await page.goBack();
      await ready('/search?q=C8H8O');
      assert.deepEqual((await links()).sort(),choices);
    }
    check('names, aliases, identifiers and ambiguous formula selection');
  }
  async function spelling() {
    const hint=$('#spelling a');
    await search('caffiene');
    assert.equal(await hint.getAttribute('href'),'/search?q=caffeine');
    assert.equal(await cards.count(),0);
    await $('select[name=type]').selectOption('reagent');
    await ready('/search?q=caffiene&type=reagent');
    assert.equal(await hint.count(),0);
    await $('select[name=topic]').selectOption('Solvent');
    await $('select[name=type]').selectOption('');
    await ready('/search?q=caffiene&topic=Solvent');
    assert.equal(await hint.count(),0);
    await $('select[name=topic]').selectOption('');
    await ready('/search?q=caffiene');
    assert.equal(await hint.count(),1);
    await search('unknownproject');
    assert.equal(await hint.count(),0);
    for (const id of ['custom-smiles','custom-draw','pubchem']) assert.ok(await action(id).isVisible());
    await page.goto('/molecules?q=caffiene');
    await ready('/molecules?q=caffiene');
    assert.equal(await hint.getAttribute('href'),'/molecules?q=caffeine');
    await $('select[name=availability]').selectOption('model');
    await ready('/molecules?q=caffiene&availability=model');
    assert.equal(await hint.count(),0);
    await page.goto('/knowledge?q=caffiene');
    await ready('/knowledge?q=caffiene');
    assert.equal(await hint.count(),0);
    assert.deepEqual(requests,[]);
    check('spelling hints respect scope, active filters and unknown names');
  }
  async function filters() {
    await page.goto('/search');
    await ready('/search');
    await search('cyclohexane');
    await $('select[name=type]').selectOption('reagent');
    await ready('/search?q=cyclohexane&type=reagent');
    await $('select[name=topic]').selectOption('Solvent');
    const selected='/search?q=cyclohexane&type=reagent&topic=Solvent';
    await ready(selected);
    assert.deepEqual(await links(),['/knowledge/reagent/cyclohexane']);
    await page.reload();
    await ready(selected);
    assert.equal(await $('select[name=topic]').inputValue(),'Solvent');
    await page.goto('/knowledge?q=环己烷');
    await ready('/knowledge?q=环己烷');
    assert.equal(await cards.first().getAttribute('href'),'/knowledge/cyclohexane-chair');
    assert.equal(await $('#external button').count(),0);
    await page.goto('/molecules');
    await ready('/molecules');
    const model='/molecules?availability=model';
    await $('select[name=availability]').selectOption('model');
    await ready(model);
    const first=await links();
    assert.ok(first.length>0 && (await cards.allInnerTexts()).every(text=>text.includes('3D model')));
    await $('.pager [data-pager="2"]').click();
    await ready(model+'&page=2');
    const second=await links();
    assert.ok(second.length>0 && second.every(url=>!first.includes(url)));
    await page.goBack();
    await ready(model);
    assert.deepEqual(await links(),first);
    await page.goForward();
    await ready(model+'&page=2');
    await page.reload();
    await ready(model+'&page=2');
    assert.deepEqual(await links(),second);
    await $('select[name=availability]').selectOption('family');
    await ready('/molecules?availability=family');
    assert.ok((await links()).every(url=>url.startsWith('/molecules/syscat-')));
    await cards.first().click();
    await $('.no-structure').waitFor();
    assert.match(await $('meta[name=robots]').getAttribute('content'),/noindex/);
    assert.equal(await $('[data-model]').count(),0);
    check('filters, pagination, history, refresh and generated series');
  }
  async function compoundSearch() {
    const initial=requests.length;
    await page.goto('/molecules');
    await ready('/molecules');
    const field=$('#catalog-form input');
    await field.fill('布洛芬');
    const suggestion=$('.name-suggestions li').first();
    assert.equal(await suggestion.locator('[data-cid]').getAttribute('data-cid'),'3672');
    assert.equal(new URL(await suggestion.locator('.edit-structure').getAttribute('href')).search,'?mode=search&cid=3672');
    await field.press('Enter');
    await ready('/molecules?'+new URLSearchParams({q:'布洛芬'}));
    assert.equal(await $('.name-suggestions:visible').count(),0);
    assert.equal(await $('#match-list [data-cid]').first().getAttribute('href'),'/workbench?pubchem=3672');
    await page.goto('/workbench?pubchem=3672');
    await action('fetch').waitFor();
    await $('h1').filter({hasText:/Ibuprofen.*CID 3672/}).waitFor();
    assert.equal(requests.length,initial);
    await action('find').click();
    const find=$('dialog.finder input');
    await find.fill('caffiene');
    const correction=button('Find caffeine');
    await correction.waitFor();
    assert.equal(await find.inputValue(),'caffiene');
    assert.equal(await $('dialog.finder [data-cid]').count(),0);
    await correction.press('Enter');
    await $('dialog.finder [data-cid="2519"]').waitFor();
    assert.equal(await find.inputValue(),'caffeine');
    for (const event of [{isComposing:true},{keyCode:229}]) {
      await find.dispatchEvent('keydown',{key:'Escape',...event});
      assert.equal(await $('dialog.finder:visible').count(),1);
    }
    await at('/workbench?pubchem=3672');
    assert.equal(requests.length,initial);
    await find.fill('咖啡因');
    await $('dialog.finder [data-cid="2519"]').click();
    await $('#notes').waitFor();
    assert.equal(await $('#work-title').inputValue(),'Caffeine');
    assert.equal(await $('[data-atom]').count(),24);
    assert.equal(requests.length,initial);
    check('find by name, correct a typo without opening a model or contacting PubChem, then choose a pinned structure');
  }
  async function routes() {
    for (const [from,to] of name==='chromium'?legacy:legacy.slice(0,1)) {
      await page.goto(from,{waitUntil:'commit'});
      try { await at(to); }
      catch (cause) { throw new Error('Expected '+from+' to resolve to '+to,{cause}); }
      await $('h1').first().waitFor();
      if (to.startsWith('/workbench')) await $('#notes').waitFor();
      if (to==='/vault') await $('#vault-content .tabs').waitFor();
    }
    check('legacy redirects');
  }
  async function privateSearch() {
    await page.goto('/workbench?record=compound%3Acaffeine');
    const token='private-search-782f30';
    await $('#notes').fill(token+' '+secret);
    await button('Save').click();
    await page.getByText('Saved in this browser',{exact:true}).waitFor();
    await page.goto('/vault');
    await $('.vault-list .item-name a[href*="#workspace="]').click();
    assert.equal(await $('#notes').inputValue(),token+' '+secret);
    await action('global-search').click();
    await $('dialog input').fill('caffeine');
    await $('dialog input').press('Enter');
    await ready('/search?q=caffeine');
    assert.deepEqual(await links(),[caffeine]);
    assert.ok(!(await $('body').innerText()).includes(secret));
    await search(token);
    await $('#match-list .empty').waitFor();
    assert.deepEqual(await links(),[]);
    await $('#match-list .empty a').click();
    await ready('/search');
    assert.ok((await links()).length>0);
    assert.equal(await $('#external button').count(),0);
    check('private note isolation, global search, empty and clear');
  }
  async function failures() {
    const response=await page.goto('/molecules/not-a-real-molecule');
    assert.equal(response.status(),404);
    assert.equal(await $('body').getAttribute('data-page'),'missing');
    await page.route('**/v1/catalog.json',route=>route.fulfill({status:503,body:'Temporarily unavailable'}),{times:1});
    await page.goto('/search?q=caffeine');
    await action('retry-search').click();
    await ready('/search?q=caffeine');
    assert.deepEqual(await links(),[caffeine]);
    check('404, index failure and retry');
  }
  async function external() {
    const details=$('#external summary'),status=$('.lookup-state');
    await search('invalid/name');
    await details.click();
    await action('pubchem').click();
    await status.filter({hasText:/Enter a compound name/}).waitFor();
    await search('caffeine');
    await details.click();
    assert.match(await $('#external p').first().innerText(),/“caffeine” to NCBI PubChem/);
    assert.deepEqual(requests,[]);
    check('no implicit or invalid external search');
    async function lookup(path,statusCode,text) {
      nextMock={url:pubchem+'/rest/pug/compound/'+path+property,status:statusCode};
      await action('pubchem').click();
      await status.filter({hasText:text}).waitFor();
      assert.equal(nextMock,null);
      assert.deepEqual(await links(),[caffeine]);
    }
    await lookup('name/caffeine',500,/could not complete/);
    await delay(850); // The public lookup enforces 800 ms between requests.
    await lookup('name/caffeine',200,/1 PubChem record\b/);
    const result=$('#external li a.source-link');
    assert.equal(await result.getAttribute('href'),pubchem+'/compound/2519');
    assert.match(await result.getAttribute('rel'),/noreferrer/);
    assert.ok((await $('#external li').innerText()).includes(row.InChIKey));
    assert.equal(await $('#external li [data-load-public]').getAttribute('href'),'/workbench?pubchem=2519');
    const target=new URL(await $('#external li .edit-structure').getAttribute('href'));
    assert.equal(target.pathname,'/molecule/');
    assert.deepEqual(Object.fromEntries(target.searchParams),{mode:'search',cid:'2519'});
    await screenshot('pubchem-mock');
    await action('pubchem').click();
    await result.waitFor();
    assert.equal(requests.length,2,'repeat lookup should use the cache');
    await search('CID 2519');
    await details.click();
    await delay(850);
    await lookup('cid/2519',404,/No matching name/);
    assert.equal(requests.length,3);
    check('explicit mocked PubChem failure, retry, cache and CID miss preserve local matches');

    // The uncached alias exercises punctuation in the URL, AbortController and the real timeout.
    const aliasPath='name/'+encodeURIComponent(alias);
    await search(alias);
    await details.click();
    for (const outcome of ['cancelled','timed out']) {
      await delay(850);
      const hold=Promise.withResolvers();
      nextMock={url:pubchem+'/rest/pug/compound/'+aliasPath+property,status:outcome,hold};
      try {
        await Promise.all([page.waitForRequest(nextMock.url),action('pubchem').click()]);
        if (outcome==='cancelled') await action('cancel-lookup').click();
        await status.filter({hasText:outcome}).waitFor({timeout:15000});
        assert.equal(nextMock,null);
        assert.deepEqual(await links(),[caffeine]);
      } finally { hold.resolve(); }
    }
    await lookup(aliasPath,429,/PubChem is busy/);
    await action('pubchem').click();
    await status.filter({hasText:/requests are paused/}).waitFor();
    assert.equal(requests.length,6);
    assert.deepEqual(await links(),[caffeine]);
    check('cancellation, timeout and rate limit preserve local matches');
  }
  try {
    await delayedControls();
    await searches();
    if (name==='chromium') {
      await spelling();
      await filters();
      await privateSearch();
      await failures();
      await external();
    }
    await compoundSearch();
    await routes();
    const report={engine:name,version:browser.version(),preview:origin,status:'passed',checks,legacyRoutes:name==='chromium'?legacy.length:1,
      mockedRequests:requests,unexpectedExternal:outbound.length,scriptOrPrivacyErrors:errors.length};
    console.log(report);
    return report;
  } catch(error) {
    console.error(name,page.url(),{checks,errors,outbound,requests});
    await screenshot('failure').catch(()=>{});
    throw error;
  } finally { await browser.close(); }
}
const reports=[];
for (const name of process.argv.length>2?process.argv.slice(2):Object.keys(engines)) {
  try { reports.push(await run(name)); }
  catch (error) {
    reports.push({engine:name,preview:origin,status:'failed'});
    throw error;
  } finally { await fs.writeFile(path.join(target,'results.json'),JSON.stringify(reports,null,2)); }
}

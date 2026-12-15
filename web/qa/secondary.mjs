import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { chromium } from 'playwright';
import axe from 'axe-core';
import { molecularTools, products } from '../../design/products.mjs';
import { secondaryPages, secondaryURLs } from '../pages/secondary.mjs';

const baseURL = new URL(process.env.CV_PREVIEW || 'http://127.0.0.1:8788').origin;
assert(['127.0.0.1','localhost','[::1]'].includes(new URL(baseURL).hostname), 'Use a loopback preview');
const output = '.cache/rebuild/secondary';
const legal = ['/pages/privacy','/pages/terms'];
const paths = [...secondaryPages(10000).map(([file]) => '/' + file.replace(/\.html$/, '')), ...legal];
const contact = 'mailto:contact@chemvault.science';
const reportLink = 'https://forms.chemvault.science/security-report';
const docs = 'https://docs.chemvault.science/';
const files = 'https://file.chemvault.science/';
const mail = 'https://mail.chemvault.science/';
const github = 'https://github.com/Eddy-ZM';
const services = {
  'file-library':[files], mail:[mail,docs], 'molecular-modeling':[products.model.origin+molecularTools.studio.path,
    products.download.origin+molecularTools.windows.path],
  dashboard:[files, 'https://model.chemvault.science/', mail,docs], pricing:[files,docs,mail],
  projects:['https://lab.chemvault.science',docs], docs:[docs], contact:[contact,docs,github], developer:[github],
  research:['glossary','extract','knowledge-records','workflows','data-lifecycle','molecule-studio']
    .map(section => docs+'manual/'+section+'/'),
  security:[reportLink,contact], privacy:[reportLink,contact], terms:[contact],
  'account-export':[contact], 'account-delete':[contact],
};
// Check both the production destination in the built document and the exact local
// navigation target. Other external links retain the original allowlist.
function previewLink(href) {
  const url=new URL(href);
  const product=Object.values(products).find(p=>p.origin===url.origin);
  if (!product) return href;
  const destination=new URL(baseURL);
  const suiteOffset=Number(destination.port)-products.main.port;
  destination.port=product.port+([100,200].includes(suiteOffset)?suiteOffset:0);
  return new URL(url.pathname+url.search+url.hash,destination).href;
}
const launch = {
  'file-library':'Open ChemVault Files', mail:'Open ChemVault Mail', 'molecular-modeling':'Open Molecule Studio',
  docs:'Open ChemVault Docs', projects:'Open ChemVault Lab', security:'Security report form',
};
const forms = {
  'ai-paper-search': {'ai-paper-search-beta':['email','role','interestArea','consent']},
  pricing: {'pricing-enterprise-lead':['name','email','organization','message','consent'],
    'pricing-ai-beta':['email','role','interestArea','consent']},
  feedback: {feedback:['email','type','message'], lookup:['ticket']},
  'account-export': {'/api/account/export-request':['email','exportScope']},
  'account-delete': {'/api/account/deletion-request':['email','reason']},
};
const nav = ['/knowledge','/molecules','/workbench','/vault'];
const browser = await chromium.launch({args:['--disable-background-networking','--no-proxy-server',
  '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost, EXCLUDE [::1]']});
const results = [], errors = [], internal = new Set(), blocked = [];
await fs.mkdir(output,{recursive:true});

function inspect() {
  const visible = el => el.checkVisibility() && el.getBoundingClientRect().width > 0;
  const links = [...document.querySelectorAll('a[href]')].filter(visible);
  const hrefs = selector => links.filter(el => el.closest(selector)).map(el => el.getAttribute('href'));
  const clipped = [];
  for (const el of document.querySelectorAll('main :is(a,button,h1,h2,h3,p,summary,textarea,label,input,select,li)')) {
    if (!visible(el) || el.closest('.cv-table-wrap')) continue;
    const rect = el.getBoundingClientRect();
    if (rect.left < -2 || rect.right > innerWidth+2 ||
        (el.clientWidth && el.scrollWidth > el.clientWidth+3 && !el.matches('input,select,textarea'))) {
      clipped.push([el.tagName, el.textContent.trim().slice(0,45),rect.left,rect.right]);
    }
  }
  // Text can become unreadable even when the viewport itself has no horizontal overflow.
  const spacing = [];
  for (const el of document.querySelectorAll('main :is(span,strong)+:is(span,strong)')) {
    const prev = el.previousElementSibling;
    if (el.previousSibling!==prev || !visible(el) || !visible(prev)) continue;
    const a = [...prev.getClientRects()].at(-1), b = el.getClientRects()[0];
    if (Math.abs(a.y-b.y)<6 && b.left-a.right<2)
      spacing.push(['Touching labels',prev.textContent.trim(),el.textContent.trim().slice(0,30)]);
  }
  for (const cell of document.querySelectorAll('.cv-comparison-table td:not(:first-child)')) {
    const range = document.createRange();
    range.selectNodeContents(cell);
    if (visible(cell) && cell.textContent.trim()==='Included' && range.getClientRects().length>1)
      spacing.push(['Split table entry',cell.cellIndex]);
  }
  for (const box of document.querySelectorAll('label input[type=checkbox]')) {
    const range = document.createRange();
    range.selectNodeContents(box.closest('label'));
    range.setStartAfter(box);
    const text = [...range.getClientRects()].find(rect => rect.width>2);
    if (visible(box) && text && text.top>=box.getBoundingClientRect().bottom)
      spacing.push(['Detached checkbox',box.name,box.value]);
  }
  return {
    title:document.title, heading:document.querySelector('main h1')?.innerText,
    canonical:document.querySelector('link[rel=canonical]')?.href,
    noindex:document.querySelector('meta[name=robots]')?.content.includes('noindex') || false,
    overflow:document.documentElement.scrollWidth - innerWidth, clipped, spacing,
    original:links.map(el=>el.dataset.cvOriginal).filter(Boolean),
    hrefs:hrefs('body'), main:hrefs('main'), header:hrefs('header nav'), footer:hrefs('footer'),
    anchors:[...document.querySelectorAll('[id]')].map(el => el.id),
    missingFragments:links.filter(el => el.hash && el.pathname===location.pathname && !document.getElementById(el.hash.slice(1))).map(el => el.hash),
    forms:[...document.forms].map(form => ({
      id:form.dataset.formId || form.dataset.endpoint ||
        (form.hasAttribute('data-feedback-form') ? 'feedback' : form.hasAttribute('data-ticket-lookup-form') ? 'lookup' : ''),
      fields:[...form.elements].filter(visible).map(el => el.name).filter(Boolean),
      post:form.method==='post', submit:[...form.elements].some(el => el.type==='submit' && !el.disabled && visible(el)),
    })),
  };
}

async function check(page, cdp, path, width) {
  const response = await page.goto(path);
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  const state = await page.evaluate(inspect);
  const slug = path.split('/').at(-1);
  const issues = [];
  const verify = (ok,message) => { if (!ok) issues.push(message); };
  verify(response.status()===200 && page.url()===baseURL+path, 'Unexpected status or redirect');
  verify(state.title && state.heading && await page.getByRole('main').count()===1 &&
    await page.getByRole('heading',{level:1}).count()===1, 'Main landmark and heading');
  const indexed = secondaryURLs.includes(path) || legal.includes(path);
  verify(indexed ? !state.noindex && state.canonical==='https://chemvault.science'+path : state.noindex, 'SEO policy');
  const source = await response.text();
  for (const href of [docs,...(services[slug]||[])]) {
    verify(source.includes('href="'+href+'"') || (['dashboard','pricing'].includes(slug) && state.original.includes(href)),
      'Missing canonical link '+href);
  }
  if (!legal.includes(path)) {
    verify(await page.getByRole('navigation',{name:'Main navigation'}).count()===1 &&
      nav.every(href => state.header.includes(href)), 'Main navigation');
    verify(await page.getByRole('contentinfo').count()===1 &&
      [...legal,'/pages/sitemap','/help',previewLink(docs)].every(href => state.footer.includes(href)), 'Footer navigation');
    verify(['/','/search','/workbench?open=file'].every(href => state.hrefs.includes(href)), 'Home, search and import');
  } else if (slug==='terms') {
    verify(state.footer.includes('/') && await page.getByRole('navigation',{name:'Contents'}).count()===1, 'Terms navigation');
  } else {
    verify(state.hrefs.includes('/') && state.hrefs.includes('/pages/terms'), 'Privacy navigation');
  }
  if (slug==='sitemap') verify(paths.every(p => p===path || state.main.includes(p)), 'Directory coverage');
  const expectedLinks = (services[slug] || []).map(previewLink);
  for (const href of expectedLinks) verify(state.main.includes(href), 'Missing service '+href);
  if (launch[slug]) {
    const button = page.getByRole('main').getByRole('link',{name:launch[slug],exact:true});
    verify(await button.count()===1 && await button.isVisible() && await button.getAttribute('href')===expectedLinks[0],
      'Service button '+launch[slug]);
  }
  for (const href of state.hrefs) {
    const url = new URL(href,page.url());
    if (url.origin===baseURL) internal.add(url.pathname+url.search);
    else verify(href===previewLink(docs) || expectedLinks.includes(href), 'Unexpected link '+href);
  }
  const expected = forms[slug] || {};
  verify(state.forms.length===Object.keys(expected).length, 'Form count');
  for (const [index,form] of state.forms.entries()) {
    const {result} = await cdp.send('Runtime.evaluate',{expression:'document.forms['+index+']'});
    const {listeners} = await cdp.send('DOMDebugger.getEventListeners',{objectId:result.objectId});
    form.wired = listeners.some(listener => listener.type==='submit');
    verify(form.post && form.submit && form.wired && expected[form.id]?.every(name => form.fields.includes(name)),
      'Fields, submit button or handler missing for '+form.id);
  }
  verify(!state.overflow && !state.clipped.length && !state.spacing.length, 'Layout');
  verify(!state.missingFragments.length, 'Missing fragment');
  const violations = await page.evaluate(async () => {
    const report = await window.axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']},resultTypes:['violations']});
    return report.violations.map(v => ({rule:v.id,impact:v.impact,nodes:v.nodes.map(n => [n.target,n.failureSummary])}));
  });
  if (issues.length || violations.length)
    console.log(width,path,issues,violations.map(v => v.rule),state.clipped.slice(0,3),state.spacing.slice(0,2),state.missingFragments);
  state.screenshot = width+'-'+slug+'.png';
  await page.screenshot({path:output+'/'+state.screenshot,fullPage:!legal.includes(path),animations:'disabled'});
  if (slug==='pricing' && width===320) {
    const grid = page.getByRole('region',{name:'Current service access'});
    verify(!/Included\s+Included|Upgrade to Pro/.test(await grid.innerText()), 'No paid access promises');
    verify(/Waitlist only/.test(await grid.innerText()) && /Mailbox required/.test(await grid.innerText()), 'Separate mailbox and waitlist conditions');
    verify(await grid.count()===1 && await grid.evaluate(el => el.tabIndex===0), 'Focusable module comparison');
    if (await grid.count()===1 && await grid.evaluate(el => el.scrollWidth>el.clientWidth)) {
      await grid.press('ArrowRight');
      await page.waitForFunction(() => document.activeElement?.scrollLeft > 0,undefined,{timeout:2000});
      state.keyboardTableScroll = await grid.evaluate(el => el.scrollLeft);
    }
  }
  results.push({path,width,status:response.status(),issues,violations,...state});
}

// Follow only local redirects. Do not send forms, call APIs or contact linked services.
async function localStatus(request,pathname) {
  let url = new URL(pathname,baseURL);
  for (let i=0; i<6; i++) {
    if (url.origin!==baseURL || url.pathname.startsWith('/api/')) return {pathname,stopped:url.href};
    const response = await request.head(url.href,{maxRedirects:0});
    if (!response.headers().location) return {pathname,final:url.pathname+url.search,status:response.status()};
    url = new URL(response.headers().location,url);
  }
  return {pathname,loop:true};
}

const destinations = [];
try {
  for (const [width,height] of [[1440,960],[320,760]]) {
    const context = await browser.newContext({baseURL,viewport:{width,height},serviceWorkers:'block',reducedMotion:'reduce'});
    await context.route('**/*',route => {
      const request = route.request(), url = new URL(request.url());
      if (url.origin===baseURL && request.method()==='GET' && !url.pathname.startsWith('/api/')) return route.continue();
      blocked.push([request.method(),url.href]);
      return route.abort();
    });
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    page.on('pageerror',e => errors.push([width,page.url(),e.message]));
    page.on('requestfailed',r => errors.push([width,r.url(),r.failure()?.errorText]));
    page.on('console',msg => { if (msg.type()==='error') errors.push([width,page.url(),msg.text()]); });
    page.on('response',r => { if (r.status()>=400) errors.push([width,r.url(),r.status()]); });
    await page.addInitScript({content:axe.source});
    for (const path of paths) await check(page,cdp,path,width);
    if (width===320) for (const path of internal) destinations.push(await localStatus(context.request,path));
    await context.close();
  }
  for (const row of results) {
    for (const href of row.hrefs.filter(link => link.includes('#') && !link.startsWith('#'))) {
      const url = new URL(href,baseURL+row.path);
      const final = destinations.find(d => d.pathname===url.pathname+url.search)?.final;
      const target = results.find(r => r.width===row.width && r.path===final);
      if (target && !target.anchors.includes(url.hash.slice(1))) row.issues.push('Missing destination '+href);
    }
  }
} finally {
  const report = {baseURL,chromium:browser.version(),axe:axe.version,results,destinations,errors,blocked};
  await fs.writeFile(output+'/results.json',JSON.stringify(report,null,2));
  await browser.close();
}
console.log(results.length,'page checks,',destinations.length,'local destinations');
assert.deepEqual(errors,[]);
assert.deepEqual(blocked,[]);
assert.deepEqual(destinations.filter(row => row.status!==200),[]);
assert.equal(results.filter(row => row.issues.length || row.violations.length).length,0);

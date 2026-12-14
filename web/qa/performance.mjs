// Run against a built local Pages preview. Request routing would disable Chromium's HTTP cache.
import assert from 'node:assert/strict';
import { version as designVersion } from '../../design/products.mjs';
import fs from 'node:fs/promises';
import os from 'node:os';
import { chromium } from 'playwright';

const baseURL = new URL(process.env.CV_PREVIEW || 'http://127.0.0.1:8788').origin;
assert(['127.0.0.1', 'localhost', '[::1]'].includes(new URL(baseURL).hostname), 'Use a loopback preview');
const output = '.cache/rebuild/performance';
const runs = 3;
const isChunk = (url, name) => new URL(url, baseURL).pathname.startsWith(`/v1/assets/${designVersion}-${name}-`);
const routes = [
  ['home', '/', '.feature-model .viewer canvas:not([hidden])'],
  ['knowledge', '/knowledge/cyclohexane-chair', '.guide-model canvas:not([hidden])'],
  ['molecule', '/molecules/caffeine', '[data-action="3d"]:enabled'],
  ['workbench', '/workbench?record=compound%3Acyclohexane&entry=article%3Acyclohexane-chair', '.stage .viewer canvas:not([hidden])'],
  ['vault', '/vault', '.tabs'],
  ['search', '/search?q=caffeine', '#match-list:not([aria-busy]) a[href="/molecules/caffeine"]'],
];
const viewports = [{width:390,height:844}, {width:1440,height:960}];

function observePage() {
  const tasks = [];
  let lcp, cls = 0, session = 0, first = 0, previous = 0;
  const observers = ['largest-contentful-paint','layout-shift','longtask'].map(type => {
    const consume = entries => {
      for (const e of entries) {
        if (type === 'largest-contentful-paint') {
          lcp = {start:e.startTime, tag:e.element?.tagName, size:e.size};
        } else if (type === 'longtask') {
          tasks.push({start:e.startTime, duration:e.duration});
        } else if (!e.hadRecentInput) {
          if (!session || e.startTime - previous >= 1000 || e.startTime - first >= 5000) {
            first = e.startTime;
            session = 0;
          }
          previous = e.startTime;
          session += e.value;
          cls = Math.max(cls, session);
        }
      }
    };
    const observer = new PerformanceObserver(list => consume(list.getEntries()));
    observer.observe({type, buffered:true});
    return () => consume(observer.takeRecords());
  });
  window.readVitals = () => {
    for (const flush of observers) flush();
    return {observedMs:performance.now(), lcp, cls, tasks,
      fcpMs:performance.getEntriesByName('first-contentful-paint')[0]?.startTime};
  };
}

// Dedicated workers have separate performance timelines. Their bootstrap is in the creator's timeline.
function readResources() {
  return [...performance.getEntriesByType('navigation'), ...performance.getEntriesByType('resource')]
    .filter(r => r.name.startsWith('http'))
    .map(r => ({
      url:r.name.split('#')[0], type:r.initiatorType, transfer:r.transferSize, decoded:r.decodedBodySize,
      source:typeof document === 'undefined' ? location.pathname : 'document',
    }));
}

async function measure(page, route, ready, cold) {
  const requests = [];
  const track = request => {
    if (request.url().startsWith('http')) requests.push(request.url());
  };
  page.context().on('request', track);
  const response = cold ? await page.reload() : await page.goto(route);
  assert.equal(response.status(), 200, route);
  await page.locator(ready).first().waitFor({state:'visible',timeout:12000});
  const readyMs=await page.evaluate(()=>Math.round(performance.now()));
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise(resolve => setTimeout(resolve, Math.max(500, 1500 - performance.now())));
  });
  const vitals = await page.evaluate(() => window.readVitals());
  assert(vitals.lcp && vitals.fcpMs, 'Missing paint data for ' + route);
  const resources = await page.evaluate(readResources);
  for (const worker of page.workers()) resources.push(...await worker.evaluate(readResources));
  page.context().off('request', track);
  assert.deepEqual(requests.sort(), resources.map(r => r.url).sort(), 'Incomplete resource timeline on ' + route);
  const decoded = new Set();
  for (const r of resources) {
    assert.equal(new URL(r.url).origin, baseURL);
    // SVG fragments can trigger multiple validations. Count every transfer but each payload only once.
    if (decoded.has(r.url)) {
      r.decoded = 0;
      r.duplicate = true;
      continue;
    }
    decoded.add(r.url);
    // Chromium can return zero body sizes for revalidated resources. Keep transfer as observed.
    if (r.decoded === 0) r.decoded = resources.find(item => item.url === r.url && item.decoded)?.decoded ?? 0;
    if (cold && r.decoded === 0 && r.transfer <= 300) {
      r.decoded = cold.resources.find(item => item.url === r.url)?.decoded;
      r.decodedFromCold = true;
    }
    assert(r.decoded > 0, 'Unknown resource size for ' + r.url);
  }
  const scripts = resources.filter(r => new URL(r.url).pathname.endsWith('.js'));
  const sum = (rows, key) => rows.reduce((n, r) => n + r[key], 0);
  const metrics = {
    fcpMs:vitals.fcpMs, lcpMs:vitals.lcp.start, readyMs, cls:Number(vitals.cls.toFixed(5)),
    longTasks:vitals.tasks.length, longTaskMs:sum(vitals.tasks,'duration'),
    longestMs:Math.max(0, ...vitals.tasks.map(t => t.duration)), resources:resources.length,
    transferBytes:sum(resources,'transfer'), decodedBytes:sum(resources,'decoded'),
    jsTransferBytes:sum(scripts,'transfer'), jsDecodedBytes:sum(scripts,'decoded'),
    fontTransferBytes:sum(resources.filter(r => /\.(ttf|otf|woff2?)$/.test(r.url)), 'transfer'),
    workerFetchBytes:sum(resources.filter(r => r.source !== 'document'), 'transfer'),
  };
  const dependencies = {
    editor: scripts.some(r => isChunk(r.url,'editor')),
    webgl: scripts.some(r => isChunk(r.url,'gl')),
    chemistryWorker: scripts.some(r => new URL(r.url).pathname.endsWith('/chem/worker.js')),
    searchWorker: scripts.some(r => new URL(r.url).pathname.endsWith('/catalog/worker.js')),
    fullIndex: resources.some(r => r.url.endsWith('/catalog.json')),
    largeJs: scripts.filter(r => r.decoded >= 100_000).map(r => new URL(r.url).pathname),
  };
  return {metrics, dependencies, vitals, resources};
}

async function pair(browser, viewport, [name, route, ready], iteration) {
  const mobile = viewport.width === 390;
  const context = await browser.newContext({
    baseURL, viewport, isMobile:mobile, hasTouch:mobile, deviceScaleFactor:1,
    locale:'en-GB', timezoneId:'Europe/London', serviceWorkers:'block',
  });
  try {
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    context.on('requestfailed', r => errors.push([r.url(),r.failure()?.errorText]));
    context.on('response', r => { if (r.status() >= 400) errors.push([r.url(),r.status()]); });
    const cdp = await context.newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.setBlockedURLs', {urlPatterns:[
      {urlPattern:baseURL+'/*', block:false},
      {urlPattern:'http://*:*/*', block:true}, {urlPattern:'https://*:*/*', block:true},
    ]});
    await page.addInitScript(observePage);
    const cold = await measure(page, route, ready);
    const reload = await measure(page, route, ready, cold);
    assert.deepEqual(errors, []);
    return {name, route, viewport, iteration, cold, reload};
  } finally {
    await context.close();
  }
}

function medianMetrics(samples) {
  return Object.fromEntries(Object.keys(samples[0]).map(key => {
    const values = samples.map(row => row[key]).sort((a,b) => a-b);
    return [key, values[Math.floor(values.length / 2)]];
  }));
}

const browser = await chromium.launch({args:[
  '--no-proxy-server', '--disable-background-networking',
  '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost, EXCLUDE [::1]',
]});
const report = {
  baseURL, started:new Date().toISOString(), runs, viewports, chromium:browser.version(),
  node:process.version, os:[os.platform(),os.release(),os.arch()], cpu:os.cpus()[0]?.model,
  conditions:[
    'Sequential headless Chromium, one shared browser process, unthrottled local HTTP and CPU.',
    'DPR 1, 390px uses touch and mobile viewport emulation. No physical device or user data.',
    'One empty context per pair. Cold navigation then same-tab normal reload with HTTP caching enabled.',
    'readyMs measures elapsed navigation time on detection of the visible viewer, vault tabs or search result. It includes driver overhead.',
    'Observe through at least 1500 ms after navigation and 500 ms after route readiness, load and fonts.',
    'Latest LCP candidate, maximum CLS session window, main-thread long tasks only. No INP or field p75.',
    'Navigation and Resource Timing in page and live dedicated workers, cross-checked with Playwright requests.',
    'transferSize estimates headers at 300 B. Decoded sizes count each URL once, using cold values when missing.',
    'JS includes external .js resources and worker bootstraps. Worker fetch bytes exclude bootstraps.',
  ],
  medians:[], samples:[],
};
try {
  for (const viewport of viewports) {
    for (const route of routes) {
      const group = [];
      for (let i=1; i<=runs; i++) group.push(await pair(browser, viewport, route, i));
      report.samples.push(...group);
      for (const phase of ['cold','reload']) {
        const metrics = medianMetrics(group.map(sample => sample[phase].metrics));
        report.medians.push({width:viewport.width, page:route[0], phase, ...metrics});
      }
      console.log(viewport.width, route[0], 'complete');
    }
  }
} finally {
  await browser.close();
}
report.finished = new Date().toISOString();
await fs.mkdir(output, {recursive:true});
await fs.writeFile(output+'/results.json', JSON.stringify(report,null,2));
console.table(report.medians);
for (const {name,cold,reload} of report.samples) {
  for (const {dependencies:d} of [cold,reload]) {
    assert.equal(d.editor, name === 'workbench', name);
    assert.equal(d.webgl, name === 'workbench', name);
    assert.equal(d.chemistryWorker, false, name);
    assert.equal(d.searchWorker, name === 'search', name);
    assert.equal(d.fullIndex, name === 'search', name);
    assert(d.largeJs.every(url => isChunk(url,'gl')), 'Unexpected large initial JS on ' + name);
  }
}

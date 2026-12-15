import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';
import axe from 'axe-core';
import assert from 'node:assert/strict';

const baseURL=process.env.CV_PREVIEW || 'http://127.0.0.1:8788';
assert(['127.0.0.1','localhost','[::1]'].includes(new URL(baseURL).hostname),'Use a loopback preview');
const output=path.resolve('.cache/rebuild/screens');
await fs.mkdir(output,{recursive:true});
const browser=await chromium.launch();
const results=[];
const pages=[
  ['home','/','.feature-model .viewer canvas:not([hidden])'],
  ['guide','/knowledge/cyclohexane-chair','.guide-model canvas:not([hidden])'],
  ['molecule','/molecules/caffeine','[data-action="3d"]:enabled'],
  ['editor','/workbench?record=compound%3Acyclohexane&entry=article%3Acyclohexane-chair','.stage .viewer'],
  ['vault','/vault','.tabs'],
  ['knowledge','/knowledge','#match-list:not([aria-busy]) .result-card'],
  ['molecules','/molecules','#match-list:not([aria-busy]) .result-card'],
  ['query','/search?q=C8H8O','#match-list:not([aria-busy]) .result-card'],
  ['empty','/search?q=no-matching-record-cv246','#match-list .empty'],
  ['error','/workbench?record=compound%3Ainvalid','.empty [role="alert"]'],
  ['missing','/unknown-path-for-qa','h1'],
  ['help','/help','article h1'],
];
const profiles=[[1440,960,100],[390,844,100],[768,1024,100],[320,760,100],[1440,960,200],[768,1024,200],[320,760,200]];
const check = process.env.CV_AXE!=='0';
const errors=[];
try {
  for (const [width,height,scale] of profiles) {
    const key=width+'-'+scale;
    if(process.argv.length>2 && !process.argv.slice(2).includes(key)) continue;
    const page=await browser.newPage({baseURL,viewport:{width,height},reducedMotion:'reduce'});
    page.setDefaultTimeout(9000);
    page.on('pageerror',e=>errors.push([key,page.url(),e.message]));
    if (check) await page.addInitScript({content:axe.source});
    for (const [name,url,ready] of pages) {
      const res=await page.goto(url,{waitUntil:'domcontentloaded'});
      await page.locator(ready).first().waitFor();
      await page.evaluate(async scale=>{
        if(scale!==100) document.documentElement.style.fontSize=scale+'%';
        await document.fonts.ready;
        await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
      },scale);
      await page.waitForTimeout(160);
      const geometry=await page.evaluate(()=>{
        const clipped=[...document.querySelectorAll('a,button,h1,h2,h3,p,summary,textarea,label,td,th,li,#display-style')].filter(el=>{
          const r=el.getBoundingClientRect(), s=getComputedStyle(el);
          return r.width>0 && !el.classList.contains('skip') && !el.classList.contains('sr-only') && s.visibility!=='hidden' &&
            (r.left< -2 || r.right>innerWidth+2 || (el.scrollWidth>el.clientWidth+3 && el.clientWidth &&
              (s.overflowX==='hidden' || el.id==='display-style')));
        }).map(el=>[el.tagName,el.textContent.trim().slice(0,35)]);
        return {overflow:document.documentElement.scrollWidth-innerWidth,clipped};
      });
      const issues=check && scale===100 && [1440,390].includes(width) ? await page.evaluate(async()=>{
        const res=await window.axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']},resultTypes:['violations']});
        return res.violations.map(v=>({rule:v.id,impact:v.impact,nodes:v.nodes.slice(0,5).map(n=>[n.target.join(' '),n.failureSummary])}));
      }):[];
      const file=key+'-'+name+'.png';
      await page.screenshot({path:path.join(output,file),fullPage:true,animations:'disabled'});
      const result={profile:key,page:name,http:res.status(),...geometry,issues};
      if (result.overflow || issues.length || geometry.clipped.length || res.status()!==(name==='missing'?404:200)) console.log(JSON.stringify(result));
      results.push(result);
    }
    await page.close();
    console.log(key,'done');
  }
} finally {
  await browser.close();
  await fs.writeFile(path.join(output,'screens.json'),JSON.stringify({results,errors},null,2));
}
assert.deepEqual(errors,[]);
assert.equal(results.filter(r=>r.overflow>0 || r.clipped.length || r.issues.length || r.http!==(r.page==='missing'?404:200)).length,0);

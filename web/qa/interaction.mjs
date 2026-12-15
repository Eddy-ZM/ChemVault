import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import axe from 'axe-core';

const baseURL=new URL(process.env.CV_PREVIEW||'http://127.0.0.1:8788').origin;
assert(['127.0.0.1','localhost','[::1]'].includes(new URL(baseURL).hostname));
const folder=path.resolve('.cache/rebuild/interaction');
await fs.mkdir(folder,{recursive:true});
const browser=await chromium.launch();
const results={browser:browser.version(),checks:[],touch:[],errors:[],contrast:{},accessibility:[]};
const route='/workbench?record=compound%3Acyclohexane&version=pc-00001f8e00000001-v1&entry=article%3Acyclohexane-chair';
const notes='C1 has two different hydrogen positions. H7 is axial and H8 is equatorial. The C2–C1–C3 angle in this conformer is 111.636°.';
const mark='C1 is the vertex of this ring angle.';
let p;
const act=name=>p.locator('[data-action="'+name+'"]:visible').first();
const atom=n=>p.locator('[data-atom="a'+n+'"]');
const key=k=>p.keyboard.press(k);
const keyboardFocus=selector=>p.evaluate(selector=>document.activeElement.matches(selector),selector);
const pass=name=>{ results.checks.push(name);console.log('PASS',name); };
const shot=async(name,fullPage=false)=>{
  await p.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));});
  await p.screenshot({path:path.join(folder,name+'.png'),fullPage,animations:'disabled'});
};
async function scan(name) {
  const issues=await p.evaluate(async()=>{
    const res=await window.axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']},resultTypes:['violations']});
    return res.violations.map(v=>[v.id,v.nodes.slice(0,4).map(n=>[n.target,n.failureSummary])]);
  });
  results.accessibility.push({name,issues});
  if (issues.length) console.log(name,JSON.stringify(issues));
}
async function open(viewport,options={}) {
  if(p) await p.context().close();
  p=await browser.newPage({baseURL,viewport,reducedMotion:'reduce',...options});
  p.on('pageerror',e=>results.errors.push(e.message));
  p.on('request',req=>{
    if (!req.url().startsWith(baseURL+'/') || req.method()!=='GET') results.errors.push('Unexpected '+req.method()+' '+new URL(req.url()).origin);
  });
  p.setDefaultTimeout(8000);
  await p.addInitScript({content:axe.source});
}
async function tabTo(selector,reverse=false) {
  for(let i=0;i<85;i++){
    if (await keyboardFocus(selector)) {
      const good=await p.evaluate(()=>{
        const a=document.activeElement, s=getComputedStyle(a);
        return a.matches(':focus-visible') && s.outlineStyle!=='none' && parseFloat(s.outlineWidth)>=2;
      });
      assert(good,'Visible keyboard focus on '+selector);
      return;
    }
    await key(reverse?'Shift+Tab':'Tab');
  }
  throw new Error('Keyboard could not reach '+selector);
}
async function keyboard() {
  await open({width:1440,height:960});
  await p.goto(route);
  await p.locator('.stage canvas:not([hidden])').first().waitFor();
  await key('Tab');
  assert(await keyboardFocus('.skip'));
  await key('Enter');
  assert(await keyboardFocus('main'));
  assert.equal(new URL(p.url()).hash,'');
  await key('Control+/');
  await p.locator('dialog input').waitFor();
  assert(await keyboardFocus('dialog input'));
  await scan('Global search dialog');
  await key('Escape');
  await p.locator('dialog').waitFor({state:'detached'});
  assert(await keyboardFocus('main'));
  pass('Skip link, modified shortcut, modal focus and Escape return');
  await tabTo('[data-atom=a1]');
  await key('Space');await key('Tab');await key('Space');
  assert.equal(await p.locator('#selection').innerText(),'C1–C2');
  await tabTo('[data-action=measure]',true);
  await key('Enter');
  await p.locator('#measurements').getByText('C1–C2 · 1.5264 Å',{exact:true}).waitFor();
  await tabTo('[data-atom=a1]');
  await key('Space');await key('Space');await key('Tab');await key('Tab');await key('Space');
  assert.equal(await p.locator('#selection').innerText(),'C2–C1–C3');
  await tabTo('[data-action=measure]',true);await key('Enter');
  await p.locator('#measurements').getByText('C2–C1–C3 · 111.636°',{exact:true}).waitFor();
  await key('Tab');await key('Enter');
  await p.locator('#label-text').waitFor();
  assert(await keyboardFocus('#label-text'));
  await p.keyboard.insertText(mark);
  await scan('Annotation dialog');
  await key('Tab');await key('Enter');
  await p.locator('#annotations').getByText(mark,{exact:false}).waitFor();
  assert(await keyboardFocus('[data-action=annotate]'));
  pass('Keyboard-only atom selection, distance, angle and annotation');
  await tabTo('[data-action="2d"]');
  await key('Enter');
  assert(await act('measure').isDisabled());
  assert.equal(await p.locator('[data-atom][aria-pressed=true]').count(),3);
  await p.locator('.viewer svg circle[stroke="#1354be"]').first().waitFor();
  await key('Tab');await key('Enter');
  assert(!await act('measure').isDisabled());
  await tabTo('.stage .viewer');
  const shape=()=>p.locator('.viewer svg circle[stroke="#1354be"]').first().getAttribute('cx');
  const original=await shape();
  await key('ArrowRight');
  await p.waitForFunction(x=>document.querySelector('.viewer svg circle[stroke="#1354be"]').getAttribute('cx')!==x,original);
  await key('=');await key('-');await key('ArrowLeft');
  await tabTo('#notes');
  await p.keyboard.insertText(notes);
  await key('Control+s');
  await p.locator('#save-state').getByText('Saved in this browser',{exact:true}).waitFor();
  assert.match(p.url(),/#workspace=/);
  await p.reload();
  await p.locator('#notes').waitFor();
  const id=new URL(p.url()).hash;
  await key('Tab');await key('Enter');
  assert(await keyboardFocus('main'));
  assert.equal(new URL(p.url()).hash,id);
  assert.equal(await p.locator('#notes').inputValue(),notes);
  assert.equal(await p.locator('#selection').innerText(),'C2–C1–C3');
  assert.equal(await p.locator('#annotations .observation').count(),3);
  await p.locator('canvas:not([hidden])').first().waitFor();
  await p.waitForTimeout(240);
  await shot('saved');
  await scan('Saved editor');
  pass('2D mapping, rotation, zoom, keyboard save and restored notes');
  await p.goto('/');
  const resume=p.locator('#recent a[href*="workspace="]').first();
  await resume.waitFor();
  await shot('recent',true);
  await resume.click();
  await p.locator('#notes').waitFor();
  assert.equal(await p.locator('#notes').inputValue(),notes);
  await p.goto('/vault');
  await p.locator('.vault-list .item-name a').first().waitFor();
  await shot('vault');
  await scan('Vault with a saved record');
  pass('Continue working and a saved vault record');
}
async function touch(width,height) {
  await open({width,height},{isMobile:true,hasTouch:true});
  await p.goto('/knowledge/cyclohexane-chair');
  await p.getByRole('link',{name:'Open in Workbench'}).tap();
  await p.locator('.stage canvas:not([hidden])').first().waitFor();
  await act('objects').tap();
  await atom(1).tap();
  await act('canvas').tap();
  const ring=p.locator('.viewer svg circle[stroke="#1354be"]').first();
  await ring.waitFor();
  await ring.scrollIntoViewIfNeeded();
  const before=await ring.boundingBox();
  const x=Math.round(before.x+before.width/2), y=Math.round(before.y+before.height/2);
  await p.touchscreen.tap(x,y);
  assert.equal(await p.locator('#selection').innerText(),'No atoms selected');
  await p.touchscreen.tap(x,y);
  assert.equal(await p.locator('#selection').innerText(),'C1');
  const client=await p.context().newCDPSession(p);
  const swipe=(type,points)=>client.send('Input.dispatchTouchEvent',{type,touchPoints:points});
  await swipe('touchStart',[{x,y}]);
  await swipe('touchMove',[{x:x+35,y:y+13}]);
  await swipe('touchEnd',[]);
  await p.waitForFunction(x=>Math.abs(document.querySelector('.viewer svg circle[stroke="#1354be"]').getBoundingClientRect().x-x)>2,before.x);
  await act('reset').tap();
  await act('objects').tap();
  await atom(2).tap();
  await act('measure').tap();
  await p.locator('#measurements').getByText('C1–C2 · 1.5264 Å',{exact:true}).waitFor();
  await p.locator('#notes').fill('C1–C2 measures 1.5264 Å in the chair model.');
  await act('save').tap();
  await p.locator('#save-state').getByText('Saved in this browser',{exact:true}).waitFor();
  await p.reload();
  await act('inspect').tap();
  assert.match(await p.locator('#notes').inputValue(),/1\.5264/);
  const overflow=await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
  assert.equal(overflow,0);
  await shot(width+'-notes',true);
  if(width===390) await scan('Phone notebook');
  await act('canvas').tap();
  await p.locator('canvas:not([hidden])').first().waitFor();
  await p.evaluate(()=>scrollTo(0,0));
  await shot(width+'-canvas',true);
  const targets=await p.evaluate(()=>[...document.querySelectorAll('button,.nav-search,.mast .btn,.mast nav a')].flatMap(b=>{
    const {width,height}=b.getBoundingClientRect();
    return width && height && (width<44 || height<44) ? [[b.getAttribute('aria-label')||b.innerText,Math.round(width),Math.round(height)]]:[];
  }));
  results.touch.push({width,height,targetsBelow44:targets});
  assert.deepEqual(targets,[],'Workbench touch buttons should be at least 44 px on each side');
  pass(width+' touch tap, drag, panels, measurement, save and reopen');
}
async function loading() {
  await open({width:390,height:844},{isMobile:true,hasTouch:true});
  let unblock;
  const gate=new Promise(resolve=>unblock=resolve);
  await p.route('**/v1/models/cyclohexane.json',async r=>{await gate;await r.continue();});
  await p.goto(route,{waitUntil:'domcontentloaded'});
  await p.locator('.loading').waitFor();
  await shot('loading');
  await scan('Loading state');
  unblock();
  await p.locator('.stage canvas:not([hidden])').first().waitFor();
  await open({width:1440,height:960},{javaScriptEnabled:false});
  for (const [name,url] of [['home','/'],['guide','/knowledge/cyclohexane-chair'],['molecule','/molecules/caffeine']]) {
    await p.goto(url);
    assert(await p.locator('main h1').isVisible());
    assert(await p.locator('.viewer svg').first().isVisible());
    const surface=await p.evaluate(()=>[getComputedStyle(document.body).backgroundColor,getComputedStyle(document.body).opacity]);
    assert.deepEqual(surface,[name==='home'?'rgb(255, 255, 255)':'rgb(247, 248, 250)','1']);
    if(name==='guide') await p.screenshot({path:path.join(folder,'reading-without-js.png')});
  }
  await p.goto('/molecules');
  assert(await p.locator('#match-list .result-card').first().isVisible());
  assert(await p.locator('.catalog-pending').isHidden());
  pass('Loading status and server-rendered first paint with scripting disabled');
}
try {
  await keyboard();
  for(const size of [[390,844],[320,760],[768,1024]]) await touch(...size);
  await loading();
  const colors=await p.evaluate(()=>{
    const css=getComputedStyle(document.documentElement);
    return Object.fromEntries(['ink','text','muted','bg','surface','selected','primary','error','success','focus','pending','canvas','disabled'].map(k=>[k,css.getPropertyValue('--'+k).trim()]));
  });
  function luminance(color){
    const hex=color.slice(1);
    const rgb=(hex.length===3?[...hex].map(v=>v+v):hex.match(/../g)).map(c=>parseInt(c,16)/255)
      .map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
    return .2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];
  }
  for(const [a,b] of [['text','bg'],['ink','surface'],['muted','bg'],['muted','canvas'],['primary','selected'],['surface','primary'],['error','bg'],['success','bg'],['pending','bg'],['focus','surface']]){
    const lum=[luminance(colors[a]),luminance(colors[b])].sort((a,b)=>b-a);
    const ratio=(lum[0]+.05)/(lum[1]+.05);
    results.contrast[a+'/'+b]=Number(ratio.toFixed(2));
    assert(ratio>=(a==='focus'?3:4.5));
  }
  pass('Computed text, status, selection and focus contrast');
  assert.deepEqual(results.errors,[]);
  assert(results.accessibility.every(r=>!r.issues.length));
} finally {
  await fs.writeFile(path.join(folder,'results.json'),JSON.stringify(results,null,2)+'\n');
  await browser.close();
}

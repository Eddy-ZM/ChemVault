import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { languageTarget, helpTarget } from '../design/language.mjs';
import { products, productTasks } from '../design/products.mjs';

const map = (site,path,key) => languageTarget(site,new URL(path,'https://example.invalid'),key);

test('public catalogue IDs survive the English and Chinese route conventions', () => {
  const {records}=JSON.parse(readFileSync(new URL('../data/public-record-index.json',import.meta.url)));
  for(const {type,id} of records) {
    const key=type+':'+id;
    const path=type==='compound'?'/molecules/'+id:'/knowledge/'+type+'/'+id;
    const zh=map('main',path+'?token=never#local',key);
    assert.equal(zh?.site,'zh',key);
    assert.equal(zh.path,'/pages/record?type='+type+'&id='+id);
    assert.equal(map('zh',zh.path,key).path,path);
  }
  assert.equal(map('main','/molecules/cyclohexane','compound:cyclohexane'),null);
  assert.equal(map('zh','/pages/record?id=test&focus=private'),null);
  assert.equal(map('zh','/pages/record','compound:../../abc'),null);
  assert.equal(map('main','/knowledge/cyclohexane-chair','article:cyclohexane-chair')?.kind,'guide');
});

test('only the submitted public search query and corresponding scope can travel', () => {
  assert.equal(map('main','/search?q=cyclohexane&type=compound&p=2&code=123#local').path,
    '/pages/search?q=cyclohexane&scope=compound');
  assert.equal(map('zh','/pages/search.html?q=IR&scope=research%20case&maturity=80').path,
    '/search?q=IR&type=research-case');
  assert.equal(map('main','/knowledge?type=spectroscopy').path,'/pages/search?scope=spectroscopy');
  for(const term of ['a@b.org','https://example.com','secret key','0123456789012345678','C1CCCCC1','CNC','AB-356','internal draft','未公开结构']) {
    assert.equal(map('main','/search?q='+encodeURIComponent(term)).path,'/pages/search');
  }
  assert.equal(map('zh','/pages/search?source=imported&q=private'),null);
  for(const [site,path] of [['zh','/pages/workbench?id=abc'],['main','/workbench?file=private'],['user','/login?returnTo=hidden'],['main','/vault']])
    assert.equal(map(site,path),null);
  assert.equal(map('zh','/pages/about.html?returnTo=private').path,'/pages/about');
});

test('public task context selects a manual anchor without passing user input', () => {
  assert.deepEqual(Object.keys(products).sort(),Object.keys(productTasks).sort());
  for(const term of ['Caffeine','环己烷','醛与酮','Suzuki coupling']) {
    const out=map('zh','/pages/search?q='+encodeURIComponent(term)+'&scope=compound');
    assert.equal(out.query,term);
    assert.ok(out.path.endsWith('type=compound'));
  }
  for(const [site,page,section] of [
    ['main','/workbench','测量键长和键角'],['main','/workbench?open=file','在新浏览器中恢复'],
    ['main','/vault','选择要导出的内容'],['user','/login','无法登录时'],
    ['main','/knowledge/cyclohexane-chair','从环己烷开始'],['files','/files/','入口'],
    ['model','/molecule/','选择输入方式'],['zh','/pages/search.html','查找其他分子']
  ]) {
    const current=new URL(page,'https://example.invalid');
    current.searchParams.set('token','private');
    current.hash='private';
    const target=helpTarget(site,current,products[site].help);
    assert.equal(target.split('#')[1],section);
    assert.match(target,/^\/manual\/[a-z-]+\/#/);
    assert.ok(!target.includes('private'));
  }
});

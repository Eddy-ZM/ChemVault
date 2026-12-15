import { molecularTools, products, productTasks, sections, version } from './products.mjs';
import { helpTarget, languageTarget } from './language.mjs';

const script = new URL(document.currentScript.src);
const assets = new URL('.', script);
const release = script.searchParams.get('v');
const style = new URL('shell.css', assets);
if (/^[0-9a-f]{12}$/.test(release)) style.searchParams.set('v',release);
const local = ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname);
const isSite = key => Object.hasOwn(products, key);
function productURL(key, path = '/') {
  if (!isSite(key)) throw new TypeError('Unknown ChemVault site');
  const base = new URL(products[key].origin);
  if (local) {
    base.protocol = location.protocol;
    base.hostname = location.hostname;
    // Keep preview cohorts on their own ports so their storage stays isolated.
    const port = Number(location.port);
    const offset = [100,200,250].find(n=>port>=8790+n && port<=8800+n) || 0;
    base.port = String(products[key].port + offset);
    if (document.querySelector('cv-products')?.getAttribute('site') === key) base.port = location.port;
  }
  // Public links may contain a fragment/query but never change the chosen origin.
  const url = new URL(path, base);
  return url.origin === base.origin && !url.username && !url.password ? url.href : base.href;
}

function element(tag, text) {
  const result = document.createElement(tag);
  if (text) result.textContent = text;
  return result;
}
const paths = {
  account: 'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0M4 21v-1a7 6 0 0 1 7-6h2a7 6 0 0 1 7 6v1',
  help: 'M22 12A10 10 0 1 1 2 12a10 10 0 0 1 20 0M9 9a3 3 0 1 1 5 2.2c-1 .8-2 1.1-2 2.8M12 17h.01',
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  down: 'm6 9 6 6 6-6', close: 'M5 5l14 14M5 19 19 5', check: 'm4 13 5 5L20 6'
};
function icon(name, small) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  const path = document.createElementNS(ns, 'path');
  svg.setAttribute('viewBox','0 0 24 24');
  svg.setAttribute('aria-hidden','true');
  if (small) svg.classList.add('small');
  path.setAttribute('fill','none');
  path.setAttribute('stroke','currentColor');
  path.setAttribute('stroke-width','1.8');
  path.setAttribute('stroke-linecap','round');
  path.setAttribute('stroke-linejoin','round');
  path.setAttribute('d',paths[name]);
  svg.append(path);
  return svg;
}
function action(label, kind, href) {
  const el = element(href ? 'a' : 'button');
  if (href) { el.href = href; el.rel = 'noreferrer'; }
  else el.type = 'button';
  el.className = kind;
  el.setAttribute('aria-label', label);
  el.title = label;
  return el;
}

class SuiteElement extends HTMLElement {
  static get observedAttributes() { return ['site', 'help-only', 'account-only', 'lang']; }
  constructor() {
    super();
    this.attachShadow({mode:'open'});
  }
  connectedCallback() { this.render(); }
  attributeChangedCallback() { if (this.isConnected) this.render(); }
  render() {
    const site = this.getAttribute('site');
    if (!isSite(site)) return;
    const zh = (this.lang || document.documentElement.lang).toLowerCase().startsWith('zh');
    const sheet = element('link');
    sheet.rel = 'stylesheet';
    sheet.href = style.href;
    this.setAttribute('data-cv-pending','');
    sheet.onload = sheet.onerror = () => {
      if (sheet.isConnected) this.removeAttribute('data-cv-pending');
    };
    this.shadowRoot.replaceChildren(sheet);
    this.controls(this.shadowRoot, site, zh);
  }
}

function languages(zh,site) {
  const toggle = action('English / 中文 · ' + (zh ? '语言入口' : 'Language options'),'language-toggle');
  toggle.append(element('span','English / 中文'));
  toggle.setAttribute('aria-expanded','false');
  const links = element('section');
  links.id = 'languages';
  toggle.setAttribute('aria-controls',links.id);
  links.hidden = true;
  const route = languageTarget(site,new URL(location.href),document.body.dataset.key);
  const copy = {
    record: ['View the same record on the Chinese site. Details and language may differ.',
      '两站使用相同的公开条目编号。部分正文、示例和来源可能不同。'],
    page: ['Continue on the corresponding Chinese page. Some material may stay in English.',
      '转到英文站的对应页面。部分内容可能不同。'],
    guide: ['The Chinese manual covers this exercise. Your browser workspace stays here.',
      '中文手册提供此练习的步骤。当前工作区保留在此浏览器。'],
    search: route?.omitted ?
      ['Open the other catalogue without sharing this query. Use Back to return to your search.','只切换检索入口，不传递这次的检索词。可用浏览器后退回到本次结果。'] :
      ['Search the other catalogue. Additional filters stay here.','在英文站继续检索。其他筛选条件保留在本站。'],
    other: ['This page has no paired translation. Open a home page or the Chinese manual.',
      '当前页没有对应译文。可前往各站首页或查看中文手册。'],
    home: ['Choose a site or read the manual. Local files and saved work stay on this site.',
      '选择站点或查看手册。浏览器内的文件和已保存内容不会随语言切换。']
  };
  const summary = element('p',copy[route?.kind ?? (location.pathname==='/'?'home':'other')][zh?1:0]);
  summary.id = 'language-description';
  links.append(summary);
  if (route) {
    const labels = {
      record: ['中文站 · 同一条目','Open this record in English'],
      page: ['查看对应中文页面','Open this page in English'],
      guide: ['中文手册 · 环己烷练习','中文手册 · 环己烷练习'],
      search: route.query ? ['中文站检索「'+route.query+'」','Search for “'+route.query+'” in English'] :
        ['在中文站检索','Open English search']
    };
    const next = element('a',labels[route.kind][zh?1:0]);
    next.className = 'language-destination';
    next.lang = next.hreflang = route.site==='main'?'en':'zh-CN';
    next.href = productURL(route.site,route.path);
    next.rel = 'noreferrer';
    next.setAttribute('aria-describedby',summary.id);
    links.append(next);
  }
  for (const [key,lang,label] of [['main','en','English home'],['zh','zh-CN','中文首页'],['docs','zh-CN','中文文档']]) {
    const link = element('a',label);
    link.lang = link.hreflang = lang;
    link.href = key==='docs' ? productURL(key,helpTarget(site,new URL(location.href),products[site].help)) : productURL(key);
    link.rel = 'noreferrer';
    links.append(link);
  }
  toggle.addEventListener('click',()=>{
    links.hidden = !links.hidden;
    toggle.setAttribute('aria-expanded',String(!links.hidden));
    if (!links.hidden) links.querySelector('a')?.focus({preventScroll:true});
    links.parentElement.scrollTop = 0;
  });
  return {toggle,links};
}

function taskLinks(zh) {
  const section = element('section');
  section.className = 'molecular-tools';
  section.append(element('h3',zh ? '分子工具' : 'Molecular tools'));
  for (const [key,tool] of Object.entries(molecularTools)) {
    const link = element('a');
    link.dataset.tool = key;
    link.href = productURL(tool.site,tool.path);
    link.rel = 'noreferrer';
    const name = element('strong',tool.name);
    name.lang = 'en';
    link.append(name,element('span',zh ? tool.zh : tool.task));
    section.append(link);
  }
  return section;
}

class Products extends SuiteElement {
  controls(root, site, zh) {
    const label = key => products[key][zh ? 'zh' : 'label'];
    const home = action(zh ? 'ChemVault 主站' : 'ChemVault home', 'logo', productURL('main'));
    const logo = element('img');
    logo.src = new URL('mark.svg', assets);
    logo.alt = '';
    logo.width = 26;
    logo.height = 28;
    home.append(logo,element('span','ChemVault'));
    const sep = element('span');
    sep.className = 'divider';
    const title = zh ? '切换产品' : 'Switch products';
    const button = action(title + (zh ? '，当前为' : ', currently ') + label(site), 'switch');
    button.setAttribute('aria-haspopup','dialog');
    button.setAttribute('aria-expanded','false');
    if (site === 'main') button.append(icon('grid',true));
    button.append(element('span',site === 'main' ? (zh ? '产品' : 'Products') : label(site)),icon('down',true));
    root.append(home,sep,button);

    button.addEventListener('click', () => {
      const dialog = element('dialog');
      const header = element('header');
      const heading = element('h2',title);
      heading.id = 'switch-heading';
      dialog.setAttribute('aria-labelledby',heading.id);
      const close = action(zh ? '关闭' : 'Close', 'tool');
      close.append(icon('close'));
      close.autofocus = true;
      const {toggle,links} = languages(zh,site);
      header.append(heading,toggle,close);
      const nav = element('nav');
      nav.setAttribute('aria-label',title);
      for (const [en,cn,keys] of sections) {
        const group = element('div');
        group.append(element('h3',zh ? cn : en));
        for (const key of keys) {
          const a = element('a');
          const detail = element('span',productTasks[key][zh?1:0]);
          detail.className = 'task';
          if (key === 'zh') detail.lang = 'zh-CN';
          a.append(element('span',label(key)),detail);
          a.href = productURL(key);
          a.rel = 'noreferrer';
          if (key === site) {
            a.setAttribute('aria-current','true');
            a.append(icon('check',true));
          }
          group.append(a);
        }
        nav.append(group);
      }
      dialog.append(header,links,nav,taskLinks(zh));
      root.append(dialog);
      close.addEventListener('click', () => dialog.close());
      dialog.addEventListener('click', e => {
        if (e.target === dialog) dialog.close();
      });
      dialog.addEventListener('close', () => {
        dialog.remove();
        button.setAttribute('aria-expanded','false');
        button.focus({preventScroll:true});
      },{once:true});
      button.setAttribute('aria-expanded','true');
      dialog.showModal();
    });
  }
}
class Tools extends SuiteElement {
  controls(root, site, zh) {
    if (!this.hasAttribute('account-only')) {
      const getHelp = () => productURL('docs',helpTarget(site,new URL(location.href),products[site].help));
      const help = action(zh ? '帮助文档（新标签页）' : 'Help and documentation (Chinese, new tab)', 'tool', getHelp());
      help.target = '_blank';
      // Some apps change routes without remounting their header.
      const refresh = () => { help.href = getHelp(); };
      help.addEventListener('focus',refresh);
      help.addEventListener('pointerdown',refresh);
      help.addEventListener('click',refresh);
      help.append(icon('help'));
      root.append(help);
    }
    if (!this.hasAttribute('help-only')) {
      const account = action(zh ? '账户中心' : 'User Center', 'tool', productURL('user'));
      account.append(icon('account'));
      root.append(account);
    }
  }
}
if (!customElements.get('cv-products')) customElements.define('cv-products',Products);
if (!customElements.get('cv-tools')) customElements.define('cv-tools',Tools);
window.ChemVaultDesign = Object.freeze({version,url:productURL});

// Local previews form a suite without changing the sign-in or redirect code.
if (local) {
  const selector = 'a[data-cv-link]';
  const map = node => {
    let key = node.dataset.cvLink;
    let path = node.dataset.cvPath;
    if (key === '' && node.href) {
      const url = new URL(node.href);
      key = Object.keys(products).find(k => products[k].origin === url.origin);
      path = url.pathname + url.search + url.hash;
    }
    if (!isSite(key)) return;
    if (!node.dataset.cvOriginal) node.dataset.cvOriginal = node.getAttribute('href');
    node.href = productURL(key,path || '/');
  };
  const scan = node => {
    if (node.nodeType !== 1) return;
    if (node.matches(selector)) map(node);
    node.querySelectorAll(selector).forEach(map);
  };
  scan(document.documentElement);
  new MutationObserver(changes => {
    for (const change of changes) {
      if (change.type === 'attributes') scan(change.target);
      else change.addedNodes.forEach(scan);
    }
  }).observe(document.documentElement, {subtree:true,childList:true,attributeFilter:['data-cv-link','data-cv-path']});
}

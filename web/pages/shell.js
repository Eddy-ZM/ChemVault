import { esc, icon, button, tool } from '../ui/html.js';

const sections = [['/knowledge','Knowledge'],['/molecules','Molecules'],['/workbench','Workbench'],['/vault','My Vault']];
export const logo = `<a class="brand" href="/" aria-label="ChemVault home"><img src="/assets/chemvault-icon-192.png" alt="" width="40" height="40">ChemVault</a>`;

export function searchBox(action='/search', label='Search chemistry', value='') {
  return `<form role="search" class="search-box" action="${action}">
    ${icon('search',23)}<input type="search" name="q" maxlength="300" autocomplete="off" aria-label="${esc(label)}" value="${esc(value)}" placeholder="Name or formula">
    <button class="btn primary" aria-label="Search" type="submit"><span>Search</span>${icon('arrow-right',20)}</button>
  </form>`;
}

function header(path) {
  const current = sections.find(([url])=>path===url||path.startsWith(url+'/'))?.[0];
  return `<header class="masthead"><div class="wrap mast">
    ${logo}
    <nav aria-label="Main navigation">${sections.map(([url,title])=>`<a ${url===current?'aria-current="page"':''} href="${url}">${title}</a>`).join('')}</nav>
    <div class="mast-actions">
      <a class="nav-search" href="/search" data-action="global-search" aria-label="Search Ctrl /" aria-keyshortcuts="Control+/ Meta+/">${icon('search',19)}<span>Search</span> <kbd>Ctrl /</kbd></a>
      ${current==='/workbench'?'<a class="btn subtle" href="/help" aria-label="Workbench help">'+icon('circle-help')+'<span>Help</span></a>':'<a class="btn subtle" href="/workbench?open=file" aria-label="Import file">'+icon('upload',17)+'<span>Import file</span></a>'}
    </div></div></header>`;
}

const footer = `<footer class="wrap footer"><div>${logo}<span>chemvault.science</span></div><nav aria-label="More information">
  <a href="/help">Help</a><a href="/pages/about">About</a><a href="https://docs.chemvault.science/">Docs ${icon('arrow-up-right',14)}</a>
  <a href="/pages/contact">Contact</a><a href="/pages/sitemap">Directory</a><a href="/pages/privacy">Privacy</a><a href="/pages/terms">Terms</a></nav></footer>`;

export function page({path,title,description,content,kind,noindex=false,key='',script='/v1/app.js',scripts=[]}) {
  const privatePage=kind==='workbench'||kind==='vault';
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#f8fafc"><title>${esc(title)} · ChemVault</title>
<link rel="manifest" href="/site.webmanifest">
<meta name="description" content="${esc(description.slice(0,230))}">
${privatePage||noindex ? '<meta name="robots" content="noindex, nofollow">' : ''}
${privatePage ? '<meta name="referrer" content="no-referrer">' : noindex?'':`<link rel="canonical" href="https://chemvault.science${esc(path)}">`}
<link rel="icon" href="/favicon.ico?v=20260628a" sizes="any"><link rel="apple-touch-icon" href="/assets/chemvault-apple-touch-icon.png?v=20260628a">
<link rel="stylesheet" href="/v1/site.css">${kind==='workbench'?'<link rel="stylesheet" href="/v1/editor.css">':''}
${kind==='secondary'?'<link rel="stylesheet" href="/v1/secondary.css">':''}
<script type="module" src="${script}"></script>
${scripts.map(name=>`<script defer src="/scripts/${name}.js"></script>`).join('')}
</head><body data-page="${esc(kind)}" data-key="${esc(key)}">
<a class="skip" href="#main">Skip to content</a>${header(path)}
<main id="main" class="wrap ${esc(kind)}" tabindex="-1">${content}</main>
${kind==='workbench'?'':footer}
<div id="notice" role="status" hidden><span></span>${tool('dismiss','Dismiss message','x')}</div>
</body></html>`;
}

export function missing() {
  return page({path:'/404',kind:'missing',title:'Page not found',noindex:true,
    description:'Find a chemistry record or open your recent work.',
    content:`<div class="empty"><span class="kicker">404</span><h1>Page not found</h1><p>Check the address or search by name, topic or identifier.</p>${searchBox()}<a href="/">Return home</a></div>`});
}
export function editor() {
  return page({path:'/workbench',kind:'workbench',title:'Workbench',description:'Inspect and measure a structure, annotate atoms and keep notes locally.',
    content:`<div class="empty"><h1>Workbench</h1><p role="status" class="loading">Opening your structure…</p><noscript>JavaScript is required to interact with the structure. <a href="/molecules">Browse molecule records</a></noscript></div>`});
}

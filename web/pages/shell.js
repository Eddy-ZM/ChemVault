import { esc, icon, tool } from '../ui/html.js';
import { products } from '../../design/products.mjs';

const sections = [['/knowledge','Knowledge'],['/molecules','Molecules'],['/workbench','Workbench'],['/vault','My Vault']];

export const logo = `<a class="brand" href="/" aria-label="ChemVault home"><img src="/cv/mark.svg" alt="" width="25" height="27">ChemVault</a>`;
export function service(key,path='/',title=products[key].label) {
  const href=products[key].origin+path;
  return `<a href="${esc(href)}" data-cv-link="${key}" data-cv-path="${esc(path)}">${esc(title)} ${icon('arrow-up-right',15)}</a>`;
}
function markServiceLinks(content) {
  return content.replace(/<a\b([^>]*?)href="(https:\/\/[^"]+)"([^>]*)>/g,(tag,before,href,after)=>{
    if (tag.includes('data-cv-link')) return tag;
    const site=Object.keys(products).find(key=>key!=='main' && (href===products[key].origin || href.startsWith(products[key].origin+'/')));
    if (!site) return tag;
    const path=href.slice(products[site].origin.length)||'/';
    return `<a${before}href="${href}" data-cv-link="${site}" data-cv-path="${path}"${after}>`;
  });
}

export function searchBox(action='/search', label='Search chemistry', value='', home=false) {
  return `<form role="search" class="search-box" action="${action}">
    ${icon('search',23)}<input type="search" name="q"${home?' id="catalogue-query"':''} maxlength="300" autocomplete="off" aria-label="${esc(label)}" value="${esc(value)}" placeholder="Name or formula">
    <button class="btn${home?'':' primary'}" aria-label="Search" type="submit"><span>Search</span>${icon('arrow-right',20)}</button>
  </form>`;
}

function header(path) {
  const current = sections.find(([url])=>path===url||path.startsWith(url+'/'))?.[0];
  return `<header class="masthead"><div class="wrap mast">
    <cv-products site="main">${logo}</cv-products>
    <nav aria-label="Main navigation">${sections.map(([url,title])=>`<a ${url===current?'aria-current="page"':''} href="${url}">${title}</a>`).join('')}</nav>
    <div class="mast-actions">
      <a class="nav-search" href="/search" data-action="global-search" aria-label="Search knowledge and molecules" aria-keyshortcuts="Control+k Meta+k Control+/ Meta+/">${icon('search',19)}<span>Search</span> <kbd></kbd></a>
      ${current==='/workbench'?'<a class="btn subtle" href="/help#measure" target="_blank" rel="noopener" aria-label="Workbench help (new tab)">'+icon('circle-help')+'<span>Help</span></a>':'<a class="btn subtle" href="/workbench?open=file" aria-label="Import file">'+icon('upload',17)+'<span>Import file</span></a>'}
      <cv-tools site="main" ${current==='/workbench'?'account-only':''}></cv-tools>
    </div></div></header>`;
}


function footer(isHome) {
  const legal=`<a href="/pages/privacy">Privacy</a><a href="/pages/terms">Terms</a>`;
  if (!isHome) return `<footer class="wrap footer"><div>${logo}<span>© 2026 ChemVault</span></div><nav aria-label="More information">
    <a href="/help">Help</a><a href="/pages/about">About</a>${service('docs')}
    <a href="/pages/contact">Contact</a><a href="/pages/sitemap">Directory</a>${legal}</nav></footer>`;
  return `<footer class="suite-footer"><div class="wrap">
    <div>${logo}<p>Chemistry knowledge and a molecular workbench.</p><small>© 2026 ChemVault</small></div>
    <nav aria-label="Chemistry"><strong>Chemistry</strong><a href="/knowledge">Knowledge library</a><a href="/molecules">Molecule records</a><a href="/workbench?open=file">Import a structure</a><a href="/vault">Local workspaces</a></nav>
    <nav aria-label="Guides and support"><strong>Guides &amp; support</strong>${service('docs')}<a href="/help">Workbench help</a>${service('forms')}<a href="/pages/contact">Contact</a></nav>
    <nav aria-label="More information"><strong>About ChemVault</strong><a href="/pages/about">Project</a><a href="/pages/sitemap">Site directory</a>${legal}</nav>
    </div></footer>`;
}

export function page({path,title,description,content,kind,noindex=false,key='',script='/v1/app.js',scripts=[]}) {
  const privatePage=kind==='workbench'||kind==='vault'||path==='/pages/feedback';
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#f7f8fa"><title>${esc(title)} · ChemVault</title>
<link rel="manifest" href="/site.webmanifest">
<meta name="description" content="${esc(description.slice(0,230))}">
${privatePage||noindex ? '<meta name="robots" content="noindex, nofollow">' : ''}
${privatePage ? '<meta name="referrer" content="no-referrer">' : noindex?'':`<link rel="canonical" href="https://chemvault.science${esc(path)}">`}
${privatePage||noindex?'':`<meta property="og:type" content="website"><meta property="og:site_name" content="ChemVault">
<meta property="og:title" content="${esc(title)} · ChemVault"><meta property="og:description" content="${esc(description.slice(0,230))}">
<meta property="og:url" content="https://chemvault.science${esc(path)}">`}
<link rel="icon" href="/cv/mark.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="/assets/chemvault-apple-touch-icon.png?v=20260628a">

<link rel="preload" href="/cv/inter-400-v1.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/cv/inter-600-v1.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/cv/shell.css" as="style">
<link rel="stylesheet" href="/cv/design.css"><script defer src="/cv/suite.js"></script>
<link rel="stylesheet" href="/v1/site.css">${kind==='workbench'?'<link rel="stylesheet" href="/v1/editor.css">':''}
${kind==='secondary'?'<link rel="stylesheet" href="/v1/secondary.css">':''}
<script type="module" src="${script}"></script>
${scripts.map(name=>`<script defer src="/scripts/${name}.js"></script>`).join('')}
</head><body data-page="${esc(kind)}" data-key="${esc(key)}">
<a class="skip" href="#main">Skip to content</a>${header(path)}
<main id="main" class="wrap ${esc(kind)}" tabindex="-1">${kind==='secondary'||kind==='legal'?markServiceLinks(content):content}</main>
${kind==='workbench'?'':footer(kind==='home')}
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

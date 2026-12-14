import { readFileSync } from 'node:fs';
import { page } from './shell.js';
import { esc } from '../ui/html.js';
import { molecularTools } from '../../design/products.mjs';

// Only repository-owned pages are adapted here. This path never parses
// user content. Service integrations retain their own existing handlers.
const commercial=['commercial-config','commercial-ui'];
const info={
  about:['About ChemVault','About the project and its academic focus.'],
  contact:['Contact','Contact the ChemVault team about the project, research or support.'],
  team:['Team','Meet the people working on ChemVault.'],
  developer:['Developer','Background and contact information for the developer of ChemVault.'],
  projects:['Projects','ChemVault projects, their current scope and research directions.'],
  notes:['Publications and notes','The project’s research notes and publication plans.'],
  research:['Research directions','Original research interests and documentation from the ChemVault project.'],
  docs:['Documentation','Documentation for chemistry records and related ChemVault services.'],
  security:['Security','Private reporting channels for security issues and abuse.'],
  'public-data':['Public data','Download the public catalogue or explore its sources.'],
  sitemap:['Site directory','Find chemistry tools, research information and related ChemVault services.'],
  'file-library':['Files','Information and access to the separate ChemVault Files service.',commercial],
  mail:['Mail','Information and access to the separate ChemVault Mail service.',commercial],
  'molecular-modeling':['Molecular tools','Compare structure input, measurements, file exchange and local storage across the three molecular tools.',commercial],
  'ai-paper-search':['Paper search','Information about the paper search beta and its availability.',commercial],
  pricing:['Access and plans','Current service availability and access requests.',commercial],
  dashboard:['Service dashboard','Open connected ChemVault services.',commercial,true],
  feedback:['Feedback','Send feedback or check an existing ticket.',['forms-feedback'],true],
  'account-delete':['Request account deletion','Request deletion of an account.',['compliance-requests'],true],
  'account-export':['Request account export','Request an export of account data.',['compliance-requests'],true],
};
const address=slug=>slug==='research'?'/archive/research':'/pages/'+slug;
export const secondaryURLs=Object.entries(info).filter(([,v])=>!v[3]).map(([name])=>address(name));

function directory() {
  const groups=[
    ['Chemistry',['/','/knowledge','/molecules','/search','/workbench','/vault','/help']],
    ['Project',['about','projects','research','notes','team','developer','contact','public-data','docs']],
    ['Related services',['dashboard','file-library','molecular-modeling','mail','ai-paper-search','pricing']],
    ['Support and policies',['feedback','security','account-export','account-delete','/pages/privacy','/pages/terms']],
  ];
  const names={'/':'Home','/knowledge':'Knowledge','/molecules':'Molecules','/workbench':'Workbench',
    '/search':'Search','/vault':'My Vault','/help':'Help','/pages/privacy':'Privacy','/pages/terms':'Terms'};
  return `<h1>Site directory</h1><div class="feature-grid">${groups.map(([heading,items])=>
    `<section class="panel"><h2>${heading}</h2><ul>${items.map(k=>`<li><a href="${names[k]?k:address(k)}">${esc(names[k]||info[k][0])}</a></li>`).join('')}</ul></section>`).join('')}</div>`;
}

function publicData(count) {
  return `<article><h1>Public data</h1><p class="lead">The original ChemVault public catalogue contains ${count.toLocaleString('en-GB')} records. Download it for reference, or browse the current entries and their individual sources.</p>
    <p>The original catalogue includes generated families and material awaiting review. Its safety fields have not been independently assessed. Local notes, files and workspaces stay separate.</p>
    <div class="actions"><a class="btn primary" href="/data/public-record-index.json" download>Download original catalogue</a>
    <a class="btn" href="/knowledge">Browse knowledge</a><a class="btn" href="/molecules">Browse molecules</a></div>
    <h2>Using the catalogue</h2><p>Keep the record type and identifier together. A formula or a name can refer to more than one chemical identity. Check the cited database and the exact form of a substance before reuse.</p>
    <p><a href="/pages/terms">Terms of service</a> · <a href="/pages/contact">Contact the project</a></p></article>`;
}

function adapted(slug) {
  const source=readFileSync('pages/'+slug+'.html','utf8');
  const main=source.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1];
  if (!main || /<script\b|\bon\w+=|javascript:/i.test(main)) throw new Error('Review secondary page '+slug);
  const links={platform:'/knowledge',search:'/search',workbench:'/workbench',library:'/knowledge',methods:'/knowledge?type=method'};
  let html=main.replace(/href="([a-z-]+)\.html"/g,(_,name)=>'href="'+(links[name]||address(name))+'"')
    .replace(/class="(?:academic-button(?: [\w-]+)?|secondary-button|forms-button(?: forms-button--ghost)?)"/g,
      value=>value.includes('primary')||value.includes(' dark')?'class="btn primary"':'class="btn"')
    .replaceAll('class="section-kicker"','class="kicker"')
    .replace('A server-plan-aware launchpad for','A directory for')
    .replace('The request is submitted through the ChemVault lead API and does not grant paid access.','Your request goes to the ChemVault team for review.')
    .replace('A deployment note on keeping public scientific interfaces fast, static-friendly and ready for future API-backed capabilities.','A project note on keeping public scientific resources fast to browse.')
    .replace(/<form /g,'<form method="post" ');
  if (slug==='molecular-modeling') {
    const rows=Object.values(molecularTools).map(tool=>`<article>
      <div><h2>${esc(tool.name)}</h2><strong>${esc(tool.task)}</strong></div>
      <p>${esc(tool.input)}</p><p>${esc(tool.storage)}</p>
    </article>`).join('');
    html=html.replace('<!-- molecular-tool-comparison -->',`<div class="tool-comparison">${rows}</div>`);
  }
  if (['contact','projects','notes'].includes(slug)) html=html.replace(/<(\/?)h3\b/g,'<$1h2');
  if (slug==='about') html=html.replace('An independent academic technology initiative.','About ChemVault');
  if (slug==='research') html='<p class="kicker">Project archive</p>'+html;
  if (html.includes('<form ')) html='<noscript>Enable JavaScript to submit requests, or <a href="/pages/contact">contact the team</a>.</noscript>'+html;
  return html;
}

export function secondaryPages(originalCount) {
  return Object.entries(info).map(([slug,[title,description,scripts=[],noindex=false]])=>{
    const path=address(slug);
    const content=slug==='sitemap'?directory():slug==='public-data'?publicData(originalCount):adapted(slug);
    return [path.slice(1)+'.html',page({kind:'secondary',path,title,description,content,scripts,noindex})];
  });
}

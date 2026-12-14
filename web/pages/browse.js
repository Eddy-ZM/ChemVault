import { page, searchBox } from './shell.js';
import { esc, icon, button, formula } from '../ui/html.js';

export const size=12;
const glyphs={concept:'book-open',article:'book-marked',reaction:'git-branch',mechanism:'network',material:'layers',compound:'atom',
  reagent:'flask-conical',method:'notebook-pen',spectroscopy:'chart-no-axes-column',route:'git-branch',source:'external-link'};

function select(name,label,items) {
  return `<label><span>${label}</span><select name="${name}" form="catalog-form" disabled>${items.map(([id,text])=>`<option value="${esc(id)}">${esc(text)}</option>`).join('')}</select></label>`;
}

export function rowsMarkup(rows,scope) {
  return `<ul class="results ${scope==='molecules'?'model-results':''}">${rows.map(r=>{
    const tag=r.article?'Study guide':r.generated?'Generated series':r.typeLabel;
    const detail=[r.topic!==tag?r.topic:'',r.hasStructure?'3D model':''].filter(Boolean).join(' · ');
    const art=r.type==='compound'&&r.hasStructure?`<img class="diagram" alt="" loading="lazy" width="134" height="90" src="/v1/drawings/${esc(r.id)}.svg">`:icon(glyphs[r.type]||'file-text',25);
    return `<li><a class="result-card panel" href="${esc(r.url)}">
      <span class="record-art">${art}</span>
      <span class="result-description"><small>${esc(tag)}</small><strong>${esc(r.title)}</strong>
      <span>${r.formula?`<span class="formula">${formula(r.formula)}</span>`:''}${esc(detail)}</span></span>
      ${icon('arrow-right',20)}
    </a></li>`;
  }).join('')}</ul>`;
}

export function browse(kind,index) {
  const scope=kind==='search'?'all':kind;
  const all=index.filter(r=>scope==='all'||(scope==='molecules')===(r.type==='compound'));
  const types=Array.from(new Map(all.map(r=>[r.type,r.typeLabel]))).sort((a,b)=>a[1].localeCompare(b[1],'en'));
  const topics=[...new Set(all.map(r=>r.topic).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'en'));
  const title={knowledge:'Knowledge',molecules:'Molecules',search:'Search'}[kind];
  const description={
    knowledge:'Browse study guides, reactions, mechanisms and experimental methods.',
    molecules:'Find a molecule by name, formula or identifier. Open a linked structure to measure it.',
    search:'Search public knowledge and molecules. Private work stays in My Vault.',
  }[kind];
  const path='/'+kind;
  const content=`<header class="collection-heading"><div><h1>${title}</h1><p class="lead">${description}</p></div></header>
    <div class="browse-controls">
      ${searchBox(path,kind==='search'?'Search public knowledge and molecules':'Search '+title.toLowerCase()).replace('<form','<form id="catalog-form"')}
      <div class="filters">
        ${scope==='molecules'?select('availability','Structure',[['','All entries'],['model','With 3D model'],['record','Exclude generated series'],['family','Generated series']]):select('type','Type',[['','All types'],...types])}
        ${select('topic','Topic',[['','All topics'],...topics.map(t=>[t,t])])}
        <a class="btn quiet" href="${path}">Reset</a>
      </div>
    </div>
    ${scope==='molecules'?`<p class="catalog-note">${all.filter(r=>r.hasStructure).length} records have a 3D model. Generated series describe possible formulas without assigning a unique molecule.</p>`:''}
    <section id="catalog-results" aria-labelledby="result-count">
      <h2 id="result-count" tabindex="-1" aria-live="polite">${all.length.toLocaleString('en-GB')} records</h2>
      <div id="match-list">${rowsMarkup(all.slice(0,size),scope)}</div>
      <nav class="pager" aria-label="Result pages"></nav>
    </section>
    <div id="external"></div>`;
  return page({kind,title,path,description,content,noindex:kind==='search'});
}

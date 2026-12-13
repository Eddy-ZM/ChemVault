import { esc, button, formula, icon, workbenchURL, linkToSource } from '../ui/html.js';
import { chair } from '../content/guide.js';
import { diagram } from '../view/drawing.js';
import { page } from './shell.js';

export function bookmark() {
  return button('favorite','Save','bookmark','', 'disabled aria-pressed="false" aria-label="Save to favorites"');
}
function sourceList(record) {
  return `<section class="sources" id="sources"><h2>Sources</h2>
    ${record.provenance?`<p>${esc(record.provenance)} · ${esc(record.status)}</p>`:''}
    ${record.sources.length?`<ol>${record.sources.map(l=>`<li>${linkToSource(l)}</li>`).join('')}</ol>`:'<p>No traceable external reference is attached to this record.</p>'}
  </section>`;
}
const trail = (parent,label,type) => `<nav class="trail" aria-label="Breadcrumb"><a href="${parent}">${label}</a>${icon('chevron-right',15)}<span>${esc(type)}</span></nav>`;
const status = r=>`<span class="status">${esc(r.status)}</span>`;
const linkedModel = (model,guide=false)=>`<a class="btn primary" href="${esc(workbenchURL(model,guide))}">Open in Workbench ${icon('arrow-up-right')}</a>`;
const chemicalWarning = '<p class="review-note">Hazards have not been assessed here. Check the current safety data sheet for the exact form and supplier.</p>';
const paragraphs = section=>section.items.map(text=>`<p>${esc(text)}</p>`).join('');

export function preview(model, {guide=false,home=false,mode='3d'}={}) {
  const label=guide?'Chair conformer':model.title;
  return `<section class="preview ${home?'feature-model':''}" data-model="${esc(model.source.recordKey)}" data-mode="${mode}" aria-label="${esc(label)} interactive structure">
    <header>
      <div><a class="model-title" href="${esc(model.url)}">${esc(label)}</a><span class="model-formula">${formula(model.formula)}</span></div>
      <div class="segmented">${button('2d','2D',null,'','disabled aria-pressed="true"')}${button('3d','3D',null,'','disabled aria-pressed="false"')}</div>
    </header>
    <div class="model-scene">
      <div class="viewer" tabindex="0" role="group" aria-label="${esc(label)}. 2D connectivity.">${diagram(model.structure,model.title+' connectivity',false)}</div>
      <div class="preview-controls">
        <button disabled type="button" class="icon-btn" data-action="rotate" aria-label="Rotate structure">${icon('rotate-cw',18)}</button>
        <button disabled type="button" class="icon-btn" data-action="reset" aria-label="Reset view">${icon('maximize',18)}</button>
      </div>
    </div>
    <footer><span class="model-tip" role="status">2D connectivity</span>${home
      ?`<a class="text-link" href="${esc(model.url)}">View record ${icon('arrow-right',17)}</a>`
      :linkedModel(model,guide)}</footer>
    ${home?`<div class="model-source">${icon('box',16)} Generated conformer <span>·</span> ${linkToSource(model.source.links[0])}</div>`:''}
  </section>`;
}

function guideCard(model) {
  return `<figure class="guide-model">${preview(model,{guide:true})}
    <figcaption>PubChem CID 8078 · Generated conformer ${chair.conformer}. The workspace includes labels for H7 and H8.</figcaption></figure>`;
}

export function knowledge(r,model) {
  const related = r.article?model.url:(r.type==='reagent' && ['water','cyclohexane'].includes(r.id)?'/molecules/'+r.id:'');
  const hasBody=r.sections.length>0;
  const content=`${trail('/knowledge','Knowledge',r.typeLabel)}
  <div class="reader">
    <aside><details class="reader-group" open><summary>On this page</summary><nav aria-label="Contents">
      <a href="#overview">Overview</a>
      ${r.sections.map((section,i)=>`<a href="#section-${i}">${esc(section.title)}</a>`).join('')}
      <a href="#sources">Sources</a>
    </nav></details></aside>
    <article>
      <header id="overview">
        <div class="kicker">${esc(r.topic||r.typeLabel)}</div>
        <h1>${esc(r.title)}</h1>
        <div class="meta">${status(r)} ${bookmark()}</div>
        <p class="lead">${esc(r.summary)}</p>
      </header>
      ${r.article?guideCard(model):''}
      ${r.sections.map((section,i)=>`<section id="section-${i}"><h2>${esc(section.title)}</h2>${paragraphs(section)}</section>`).join('')}
      ${!hasBody?'<p class="review-note">Only a catalogue description is available. Detailed guidance is awaiting review.</p>':''}
      ${r.type==='reagent'||r.type==='material'?chemicalWarning:''}
      ${sourceList(r)}
    </article>
    <aside><details open class="reader-group"><summary>Related material</summary>
      ${related?`<a href="${related}">${icon('box',17)} ${r.article?'Cyclohexane':esc(r.title)} molecule</a>`:''}
      ${r.article?'<a href="/knowledge/reagent/cyclohexane">Cyclohexane reagent record</a>':''}
      <a href="/knowledge?type=${encodeURIComponent(r.type)}">Browse by record type ${icon('arrow-right',16)}</a>
      <a href="/search?q=${encodeURIComponent(r.topic || r.title)}">Search this topic ${icon('arrow-right',16)}</a>
    </details></aside>
  </div>`;
  return page({kind:'reading',title:r.title,path:r.url,description:r.summary,key:r.key,content});
}

const row=(label,value,code=false)=>value?`<div><dt>${esc(label)}</dt><dd${code?' class="mono"':''}>${esc(value)}</dd></div>`:'';
export function molecule(r,m) {
  const ident=r.identity;
  const aliases=r.aliases.filter(x=>x.toLowerCase()!==r.title.toLowerCase());
  const noStructure=r.generated?'This series entry has no assigned structure.':'No structure file is linked to this record.';
  const cas=r.identifiers.find(v=>/^\d{2,7}-\d\d-\d$/.test(v));
  const content=`${trail('/molecules','Molecules',r.topic||r.typeLabel)}
    <div class="identity">
      <div>
        <div class="kicker">${r.generated?'Series entry':'Molecule record'}</div>
        <h1>${esc(r.title)}</h1><div class="meta">${r.formula?`<strong class="formula">${formula(r.formula)}</strong>`:''} ${status(r)}</div>
        <p class="lead">${esc(r.summary)}</p>
        <div class="actions">${m?linkedModel(m):''}${bookmark()}${button('export-record','Export','download','','disabled')}</div>
        <dl class="facts">
          ${row('Also known as',aliases.join(' · '))}${row('CAS RN · catalogue',cas)}
          ${ident?row('PubChem CID',ident.CID)+row('InChIKey',ident.InChIKey,true)+row('SMILES',ident.SMILES,true):row('Other identifiers',r.identifiers.filter(x=>x!==cas).join(' · '))}
        </dl>
      </div>
      ${m?preview(m,{mode:'2d'}):`<div class="panel empty no-structure">${icon('box',32)}<h2>Structure unavailable</h2><p>${noStructure}</p><a href="/workbench?open=file">Open your own MOL or SDF file</a></div>`}
    </div>
    <div class="detail-columns"><div>
      <h2>Structure &amp; properties</h2>
      ${m?`<p>${esc(m.source.method)} · ${m.structure.atoms.length} atoms with coordinates in Å. This is a computed model.</p>
        <dl class="facts">${row('Conformer ID',ident.conformer,true)}${row('Molar mass',ident.MolecularWeight+' g/mol · PubChem, computed from molecular formula')+row('Formal charge',String(ident.Charge)+' e · PubChem')+row('IUPAC name',ident.IUPACName)}</dl>
        <a class="text-link" href="/v1/files/${r.id}.sdf" download>${icon('file-down',17)} Original PubChem SDF</a>`:'<p>No linked coordinates or sourced property measurements are available.</p>'}
      ${r.sections.map(section=>`<h2>${esc(section.title)}</h2>${paragraphs(section)}`).join('')}
      ${chemicalWarning}
    </div><div>
      <h2>Related knowledge</h2>
      ${r.key===chair.moleculeKey?`<a class="text-link" href="${chair.url}">${icon('book-open')} ${chair.title}</a>`:
      `<a class="text-link" href="/knowledge?q=${encodeURIComponent(r.title)}">Search knowledge for ${esc(r.title)} ${icon('arrow-right',17)}</a>`}
      ${sourceList(r)}
    </div></div>`;
  return page({kind:'molecule',title:r.title,path:r.url,key:r.key,description:r.summary,content,noindex:r.generated});
}

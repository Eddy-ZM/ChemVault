import { esc, button, formula, icon, workbenchURL, linkToSource } from '../ui/html.js';
import { measure } from '../chem/index.js';
import { chair } from '../content/guide.js';
import { diagram } from '../view/drawing.js';
import { page } from './shell.js';
import { studioEdit, compoundActions } from '../ui/compound.js';

export function bookmark() {
  return button('favorite','Save to favorites','bookmark','', 'disabled aria-pressed="false"');
}
function sourceList(record) {
  if (!record.sources.length) return `<p class="source-note" id="sources">${esc(record.provenance)} · No external reference supplied.</p>`;
  return `<section class="sources" id="sources" tabindex="-1" aria-labelledby="sources-title"><h2 id="sources-title">Sources</h2>
    ${record.provenance?`<p>${esc(record.provenance)}</p>`:''}
    <ol>${record.sources.map((source,i)=>`<li id="source-${i+1}" tabindex="-1">${linkToSource(source)}</li>`).join('')}</ol>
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

function cited(text) {
  return esc(text).replace(/\[(\d+(?:, \d+)*)\]/g,(_,refs)=>
    `<span class="citations">[${refs.split(', ').map(n=>`<a href="#source-${n}" aria-label="Source ${n}">${n}</a>`).join(', ')}]</span>`);
}

function evidence({conditions,table}) {
  // Reuse the native table and its headings when a narrow view stacks the cells.
  return `<p>${cited(conditions)}</p>
    <div class="case-table">
    <table class="observations">
      <caption>${cited(table.caption)}</caption>
      <thead><tr>${table.columns.map(cell=>`<th scope="col">${esc(cell)}</th>`).join('')}</tr></thead>
      <tbody>${table.rows.map(([method,...values])=>`<tr>
        <th scope="row" data-column="${esc(table.columns[0])}">${esc(method)}</th>
        ${values.map((value,i)=>`<td data-column="${esc(table.columns[i+1])}">${esc(value)}</td>`).join('')}</tr>`).join('')}</tbody>
    </table></div>`;
}

function outline(r) {
  return `<aside><details class="reader-group"><summary>On this page</summary><nav aria-label="Contents">
    <a href="#overview">Overview</a>
    ${r.sections.map((section,i)=>`<a href="#section-${i}">${esc(section.title)}</a>`).join('')}
    <a href="#sources">Sources</a>
  </nav></details></aside>`;
}

function caseStatus(example) {
  return `<aside class="case-checks" aria-label="Evidence and review">
    <dl><dt>Evidence</dt><dd>${esc(example.caseStudy.kind)} · <a href="#sources">${example.sources.length} sources</a></dd>
      <dt>Software check</dt><dd>${esc(example.buildCheck)}</dd>
      <dt>Scientific review</dt><dd>${esc(example.caseStudy.revision.scientificReview)}</dd></dl>
  </aside>`;
}

function chairExercise(model) {
  const angle=measure(model.structure,['a2','a1','a3']).toFixed(3);
  const length=measure(model.structure,['a1','a2']).toFixed(4);
  return `<a class="text-link" href="${esc(workbenchURL(model,true))}">Measure this chair in Workbench ${icon('arrow-right',17)}</a>
    <details class="geometry-check"><summary>Check your measurements</summary>
      <p>C2–C1–C3 is <strong>${angle}°</strong> and C1–C2 is <strong>${length} Å</strong>.
        These values are calculated from this conformer’s 3D coordinates and rounded as in Workbench.</p>
    </details>`;
}

function readingSections(r,example,model) {
  const last=r.sections.length-1;
  return r.sections.map((section,i)=>{
    const body=example || r.article ? section.items.map(text=>`<p>${cited(text)}</p>`).join('') : paragraphs(section);
    const next=example && i===last ? example.caseStudy.next : null;
    return `<section id="section-${i}">
      <h2>${esc(section.title)}</h2>${body}
      ${r.key===chair.key && section.exercise ? chairExercise(model) : ''}
      ${example && i===0 ? evidence(example.caseStudy) : ''}
      ${next?`<a class="text-link next-record" href="${esc(next.url)}">${esc(next.label)} ${icon('arrow-right',17)}</a>`:''}
    </section>`;
  }).join('');
}

export function knowledge(r,model,example) {
  // The chair tutorial and worked cases have a reading sequence. A catalogue
  // record is a lookup, even when it contains many individual property fields.
  const tutorial=!!(r.article || example);
  const revision=example?.caseStudy.revision || r.revision;
  const reagentLink=r.type==='reagent' && ['water','cyclohexane'].includes(r.id);
  const content=`<div class="${tutorial?'tutorial':'quick-record'}">
  ${trail('/knowledge','Knowledge',r.typeLabel)}
  <div class="reader">
    ${tutorial ? outline(r) : ''}
    <article>
      <header id="overview">
        <div class="kicker">${r.disposition==='reagent-template'?'Catalogue template · ':''}${esc(r.topic||r.typeLabel)}</div>
        <h1>${esc(r.title)}</h1>
        <div class="meta">${status(r)} ${bookmark()}</div>
        <p class="lead">${esc(r.summary)}</p>
        ${example?`<div class="case-input"><strong>${esc(example.caseStudy.clue)}</strong>
          <a class="text-link" href="/v1/cases/${esc(r.id)}.json" download>${icon('file-down',17)} Download case (JSON)</a></div>`:''}
      </header>
      ${r.article?guideCard(model):''}
      ${readingSections(r,example,model)}
      ${!r.sections.length?'<p class="review-note">Only a catalogue description is available. Detailed guidance is awaiting review.</p>':''}
      ${r.type==='reagent'||r.type==='material'?chemicalWarning:''}
      ${sourceList(r)}
      ${revision?`<p class="editorial-note">Edited by ${esc(revision.editor)} · <time datetime="${esc(revision.updated)}">${esc(revision.updated)}</time> · Scientific review ${esc(revision.scientificReview)}</p>`:''}
      ${tutorial?'':`<nav class="record-actions" aria-label="Continue browsing">
        ${reagentLink?`<a class="text-link" href="/molecules/${r.id}">${icon('box',17)} ${esc(r.title)} molecule</a>`:''}
        <a class="text-link" href="/knowledge?type=${encodeURIComponent(r.type)}">Browse ${esc(r.typeLabel.toLowerCase())} records ${icon('arrow-right',16)}</a>
      </nav>`}
    </article>
    ${example?caseStatus(example):''}
    ${r.article?`<aside><details open class="reader-group"><summary>Related material</summary>
      <a href="${esc(model.url)}">${icon('box',17)} Cyclohexane molecule</a>
      <a href="/knowledge/reagent/cyclohexane">Cyclohexane reagent record</a>
    </details></aside>`:''}
  </div></div>`;
  return page({kind:'reading',title:r.title,path:r.url,description:r.summary,key:r.key,content,
    noindex:r.disposition==='reagent-template'});
}

const row=(label,value,code=false)=>value?`<div><dt>${esc(label)}</dt><dd${code?' class="mono"':''}>${esc(value)}</dd></div>`:'';
export function molecule(r,m) {
  const ident=r.identity;
  const lookup=r.lookup;
  const needsReview=r.status==='Needs review';
  const structureActions=m?linkedModel(m)+studioEdit(ident.CID):
    lookup?compoundActions({...r,publicCid:lookup.cid,version:lookup.version,modelKey:lookup.record}):'';
  const aliases=r.aliases.filter(x=>x.toLowerCase()!==r.title.toLowerCase());
  const cas=r.identifiers.find(v=>/^\d{2,7}-\d\d-\d$/.test(v));
  const facts=row('Also known as',aliases.join(' · '))+row('CAS RN · catalogue',cas)+
    (ident ? row('PubChem CID',ident.CID)+row('InChIKey',ident.InChIKey,true)+row('SMILES',ident.SMILES,true)
      : row('Other identifiers',r.identifiers.filter(x=>x!==cas).join(' · ')));
  const related=r.key===chair.moleculeKey ? [chair] : r.relatedCases || [];
  const heading=`${trail('/molecules','Molecules',r.topic||r.typeLabel)}
    <div class="identity">
      <div>
        <div class="kicker">${r.generated?'Series entry':'Molecule record'}</div>
        <h1>${esc(r.title)}</h1>
        <div class="meta${needsReview?' review-meta':''}">
          ${r.formula?`<strong class="formula">${formula(r.formula)}</strong>`:''} ${status(r)}
          ${needsReview && r.sources.length?'<a href="#sources">Sources</a>':''}
        </div>
        ${needsReview?`<p class="record-review">No completed review is recorded for this catalogue entry.
          ${r.sources.length?'Check the sources before citing it.':'No external source is listed. Check the details independently before citing this entry.'}</p>`:''}
        <p class="lead">${esc(r.summary)}</p>
        <div class="actions">${structureActions}${bookmark()}${button('export-record',m?'Export':'Export text','download','','disabled')}</div>
        ${lookup?`<p class="compound-help">Edit structure opens Molecule Studio using PubChem CID ${lookup.cid}. Your notes and files stay here.</p>`:''}
        ${related.length?`<nav class="reading-links" aria-label="Related knowledge">
          ${related.map(item=>`<a class="text-link" href="${esc(item.url)}">${icon('book-open',17)} ${item.article?'Study guide':'Worked case'} · ${esc(item.title)}</a>`).join('')}
        </nav>`:''}
        ${facts?`<dl class="facts">${facts}</dl>`:''}
      </div>
      ${m?preview(m,{mode:'2d'}):''}
    </div>`;
  const notes=r.sections.map(section=>`<h2>${esc(section.title)}</h2>${paragraphs(section)}`).join('')+chemicalWarning;
  const content=m ? `${heading}<div class="detail-columns"><div>
      <h2>Structure &amp; properties</h2>
      <p>${esc(m.source.method)} · ${m.structure.atoms.length} atoms with coordinates in Å. This is a computed model.</p>
        <dl class="facts">${row('Conformer ID',ident.conformer,true)}${row('Molar mass',ident.MolecularWeight+' g/mol · PubChem, computed from molecular formula')+row('Formal charge',String(ident.Charge)+' e · PubChem')+row('IUPAC name',ident.IUPACName)}</dl>
        <a class="text-link" href="/v1/files/${r.id}.sdf" download>${icon('file-down',17)} Original PubChem SDF</a>
      ${notes}
    </div><div>
      ${!related.length?`<h2>Related knowledge</h2>
        <a class="text-link" href="/knowledge?q=${encodeURIComponent(r.title)}">Search knowledge for ${esc(r.title)} ${icon('arrow-right',17)}</a>`:''}
      ${sourceList(r)}
    </div></div>` : `<article class="catalogue-entry">${heading}
      <section class="no-structure" aria-label="Structure options">
        <p>${r.generated?'To measure a molecule, choose a model or open a file with 3D coordinates.':lookup?.version?'Open the matching 3D model in Workbench or use a local file.':lookup?'Open from PubChem loads CID '+lookup.cid+' into Workbench. If only a 2D drawing is available, you can annotate it without measuring distances.':'No structure file is linked to this record. You can open your own file in Workbench.'}</p>
        <nav class="record-actions" aria-label="Find a structure">
          <a class="text-link" href="/molecules?availability=model">${icon('box',17)} Browse 3D models</a>
          <a class="text-link" href="/workbench?open=file">${icon('file-up',17)} Open a MOL or SDF file</a>
          ${r.generated?`<a class="text-link" href="/molecules?availability=family">Browse series entries ${icon('arrow-right',17)}</a>`:''}
        </nav>
      </section>
      ${notes}${sourceList(r)}
    </article>`;
  return page({kind:'molecule',title:r.title,path:r.url,key:r.key,description:r.summary,content,noindex:r.generated});
}

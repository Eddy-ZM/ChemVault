
import { esc, icon, formula, linkToSource, workbenchURL } from '../ui/html.js';
import { diagram } from '../view/drawing.js';
import { chair } from '../content/guide.js';
import { molecularTools, products } from '../../design/products.mjs';
import { preview } from './detail.js';
import { page, searchBox, service } from './shell.js';

// An orthographic projection of the deposited coordinates. Keep the same labels and
// atom order as the guide, omitting all hydrogens except the pair attached to C1.
function chairFigure(model) {
  const {atoms,bonds}=model.structure;
  const points=new Map();
  const yaw=.142, pitch=.263;
  for (const atom of atoms.slice(0,8)) {
    const u=atom.y*Math.cos(yaw)+atom.x*Math.sin(yaw);
    const v=atom.x*Math.cos(yaw)-atom.y*Math.sin(yaw);
    points.set(atom.id,[+(264+70*u).toFixed(2),+(120+70*(v*Math.sin(pitch)-atom.z*Math.cos(pitch))).toFixed(2)]);
  }
  const [a,b]=atoms;
  const distance=Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z).toFixed(4);
  const edges=bonds.filter(edge=>points.has(edge.a)&&points.has(edge.b)).map(edge=>{
    const [x1,y1]=points.get(edge.a),[x2,y2]=points.get(edge.b);
    const mode=edge.a==='a1' && edge.b==='a2'?'measure':edge.b==='a7'||edge.b==='a8'?'hydrogen':'ring';
    return `<line class="${mode}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
  }).join('');
  const labels={a1:'C1',a2:'C2',a7:'H7',a8:'H8'};
  const nodes=Array.from(points,([id,[x,y]])=>`<g transform="translate(${x} ${y})">
    <circle r="${labels[id]?16:8}" class="${id==='a7'||id==='a8'?'h-atom':'c-atom'}"/>
    ${labels[id]?`<text class="${id==='a7'||id==='a8'?'h-label':'c-label'}" y="5" text-anchor="middle">${labels[id]}</text>`:''}
    </g>`).join('');
  return `<figure class="chair">
    <svg viewBox="-34 0 444 252" role="img" aria-label="Cyclohexane chair with H7 axial and H8 equatorial at C1. The C1 to C2 bond is highlighted.">
      ${edges}${nodes}
      <text x="68" y="119" text-anchor="end">Equatorial</text>
      <text x="133" y="218" text-anchor="end">Axial</text>
      <path d="M193 142v56h51"/><text x="253" y="204" class="value">${distance} Å</text>
    </svg>
    <figcaption>C1–C2 distance from the 3D model · ${linkToSource(model.source.links[0])}</figcaption>
  </figure>`;
}

function exampleGuide(model) {
  return `<section class="study home-section" aria-labelledby="study-title">
    <div>
      <p class="eyeline">Guided example <span>·</span> Stereochemistry</p>
      <h2 id="study-title">${esc(chair.title)}</h2>
      <p>Which hydrogen points along the ring axis? Use the labelled model to compare the two C–H bonds at C1.</p>
      <ol>
        <li><a href="${chair.url}">Read the guide</a> to find axial H7 and equatorial H8.</li>
        <li><a href="${esc(workbenchURL(model,true))}">Open the labelled chair</a>, select C1 and C2 and choose <strong>Measure</strong>. Check the distance against the figure.</li>
        <li>Add a note and save in <a href="/vault">My Vault</a>. Export a <code>.cvault</code> file to reopen your work in another browser.</li>
      </ol>
    </div>
    ${chairFigure(model)}
  </section>`;
}

function molecules(models) {
  const picks=[
    ['aspirin','Compare the ester and carboxylic acid groups.'],
    ['benzene','Inspect the six-carbon ring in 2D and 3D.'],
    ['dopamine','Locate the two adjacent hydroxyl groups and the amine.']
  ];
  return `<section class="records home-section" aria-labelledby="records-title">
    <div class="section-head"><h2 id="records-title">Molecules to explore</h2><a href="/molecules">All molecules ${icon('arrow-right',17)}</a></div>
    <div class="specimens">${picks.map(([id,summary])=>{
      const model=models.get('compound:'+id);
      return `<article>
        <a href="${model.url}" class="specimen">
          <span aria-hidden="true">${diagram(model.structure,model.title+' skeletal formula')}</span>
          <h3>${esc(model.title)} ${icon('arrow-right',18)}</h3>
        </a>
        <div>${formula(model.formula)} <span>·</span> ${linkToSource(model.source.links[0])}</div>
        <p>${esc(summary)}</p>
      </article>`;
    }).join('')}</div>
  </section>`;
}

function caseStudies(records) {
  const cases=records.filter(record=>record.caseStudy);
  if (!cases.length) return '';
  return `<section class="case-list home-section" aria-labelledby="cases-title">
    <div class="section-head"><h2 id="cases-title">Spectroscopy cases</h2>
      <a href="/knowledge?type=spectroscopy">All spectroscopy ${icon('arrow-right',17)}</a></div>
    ${cases.map(({url,title,caseStudy})=>`<article>
      <div><span>${esc(caseStudy.kind)}</span><h3><a href="${esc(url)}">${esc(title)} ${icon('arrow-right',17)}</a></h3></div>
      <strong>${esc(caseStudy.clue)}</strong>
      <p>${esc(caseStudy.question)} <a href="${esc(url)}#section-0" aria-label="${esc(title)} Work through the evidence">Work through the evidence</a></p>
    </article>`).join('')}
  </section>`;
}

function directory(records) {
  const {workbench,studio,windows}=molecularTools;
  const tasks=[
    [workbench,`<a href="${workbench.path}">${workbench.name}</a>`,'Measure a 3D structure, label atoms and save your notes locally in My Vault.'],
    [studio,service(studio.site,studio.path,studio.name),'Draw a molecule or open a structure file. Download the result to use it in another tool.'],
    [windows,service(windows.site,windows.path,windows.name),'Keep projects on your PC and run calculations with engines you install and configure.']
  ];
  const topics=[['Reagents','reagent'],['Reactions','reaction'],['Mechanisms','mechanism'],['Materials','material'],['Methods','method'],['Spectroscopy','spectroscopy']];
  return `<section class="directory home-section" aria-labelledby="services-title">
    <div class="section-head"><h2 id="services-title">Choose a molecular tool</h2>
      <a class="compare-tools" href="/pages/molecular-modeling">Compare formats and storage ${icon('arrow-right',16)}</a>
    </div>
    <div class="directory-columns">
      ${tasks.map(([tool,link,copy])=>`<div class="task">
        <h3>${esc(tool.task)}</h3> <p>${copy}</p><div>${link}</div></div>`).join('')}
    </div>
    <nav class="topic-list" aria-label="Browse knowledge by topic"><strong>Browse by topic</strong>
      ${topics.map(([label,type])=>`<a href="/knowledge?type=${type}">${label} <span>${records.filter(r=>r.type===type).length}</span></a>`).join('')}
    </nav>
  </section>`;
}

function services() {
  return `<nav aria-label="Account and services" class="other-services task">
    <strong>Account and services</strong>
    ${['docs','user','files','lab','mail','notify','download','forms','zh'].map(key=>
      service(key,'/',products[key].label)).join('')}
  </nav>`;
}

function guidance() {
  return `<section class="guidance home-section">
    <div><h2>Working with your data</h2><p><a href="/help">Workbench guide ${icon('arrow-right',16)}</a></p></div>
    <dl>
      <div><dt>Public records</dt><dd>Open the sources on each record. Some entries await review. PubChem3D conformers show computed coordinates. <a href="/pages/public-data">About the catalogue</a></dd></div>
        <div><dt>Local workspaces</dt><dd>My Vault stays in this browser profile. Signing in does not sync workspaces or send notes to Files. Export a backup before switching devices or clearing site data. ${service('docs','/manual/data-lifecycle/','Data lifecycle')}</dd></div>
      <div><dt>File formats</dt><dd>Import V2000 MOL or SDF files up to 2 MiB. Export the structure in MOL or SDF, or keep notes and attachments together in a <code>.cvault</code> workspace. <a href="/workbench?open=file">Import file</a></dd></div>
    </dl>
  </section>`;
}

export function home(records,models) {
  const example=models.get('compound:caffeine');
  return page({path:'/',kind:'home',title:'Chemistry knowledge and molecular workbench',
    description:'Search chemistry records, explore molecular structures in 2D and 3D, take measurements and save notes in your browser.',
    content:`<section class="intro">
      <div class="welcome">
        <h1>Chemistry knowledge.<br>A molecular workbench.</h1>
        <p class="lead">Look up a molecule or <a href="/workbench?create=1">create your own</a>. Measure bonds in 3D and save notes in this browser. No sign-in needed.</p>
        <label class="search-scope" for="catalogue-query">Search public knowledge and molecules</label>
        ${searchBox('/search','Search public knowledge and molecules','',true)}
        <div class="try"><span>Try</span><a href="/search?q=cyclohexane">Cyclohexane</a><a href="/search?q=C8H8O">C<sub>8</sub>H<sub>8</sub>O</a><a href="/search?q=aromaticity">Aromaticity</a></div>
        <div class="actions">
          <a class="btn primary" href="${esc(workbenchURL(example))}">Open caffeine in Workbench ${icon('arrow-right',18)}</a>
          <a class="text-link" href="/workbench?open=file">${icon('upload',17)} Import MOL, SDF or .cvault</a>
        </div>
      </div>
      ${preview(example,{home:true})}
    </section>
    <section id="recent" hidden></section>
    ${exampleGuide(models.get(chair.moleculeKey))}
    ${caseStudies(records)}
    ${directory(records)}
    ${molecules(models)}
    ${guidance()}
    ${services()}`});
}

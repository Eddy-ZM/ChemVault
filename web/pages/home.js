import { esc, icon, formula } from '../ui/html.js';
import { diagram } from '../view/drawing.js';
import { chair } from '../content/guide.js';
import { preview } from './detail.js';
import { page, searchBox } from './shell.js';

function readingLinks(records) {
  const picks = [
    [chair.key,'Study guide','book-open'],
    ['concept:aromaticity','Structure and bonding','hexagon'],
    ['concept:beer-lambert','Quantitative analysis','chart-no-axes-column'],
  ];
  return picks.map(([key,name,glyph])=>{
    const item=records.find(r=>r.key===key);
    return `<a class="reading-link" href="${item.url}">
      <span class="symbol">${icon(glyph,24)}</span>
      <span><small>${esc(name)}</small><strong>${esc(item.title)}</strong></span>${icon('arrow-right',21)}
    </a>`;
  }).join('');
}
export function home(records,models) {
  const example=models.get('compound:caffeine');
  const cards=['aspirin','benzene','dopamine'].map(id=>{
    const model=models.get('compound:'+id);
    return `<a class="molecule-tile panel" href="${model.url}">
      ${diagram(model.structure,model.title+' skeletal formula')}
      <span><strong>${esc(model.title)}</strong><small>${formula(model.formula)}</small></span>${icon('arrow-up-right',18)}
    </a>`;
  }).join('');
  const topics=[['Reagents','reagent','flask-conical'],['Reactions','reaction','git-branch'],['Mechanisms','mechanism','network'],
    ['Materials','material','layers'],['Methods','method','notebook-pen'],['Spectroscopy','spectroscopy','chart-no-axes-column']];
  return page({path:'/',kind:'home',title:'Explore chemistry. Work with molecules',
    description:'Look up a molecule, read a chemistry guide and take measurements in a local workspace. No account required.',
    content:`<section class="intro">
      <div class="welcome">
        <h1>Explore chemistry.<br><span>Work with molecules.</span></h1>
        <p class="lead">Find a chemical record, explore its structure and keep your observations in a private notebook.</p>
        ${searchBox()}
        <div class="try"><span>Try</span> <a href="/search?q=cyclohexane">Cyclohexane</a><a href="/search?q=C8H8O">C<sub>8</sub>H<sub>8</sub>O</a><a href="/search?q=aromaticity">Aromaticity</a></div>
      </div>
      ${preview(example,{home:true})}
    </section>
    <section id="recent" hidden></section>
    <div class="home-shelves">
      <section>
        <div class="section-head"><h2>Featured reading</h2><a href="/knowledge">All knowledge ${icon('arrow-right',17)}</a></div>
        <div class="reading-links panel">${readingLinks(records)}</div>
      </section>
      <section>
        <div class="section-head"><h2>Explore molecules</h2><a href="/molecules">All molecules ${icon('arrow-right',17)}</a></div>
        <div class="molecule-tiles">${cards}</div>
      </section>
    </div>
    <section class="topics"><h2>Browse by topic</h2>
      <div>${topics.map(([name,type,glyph])=>`<a href="/knowledge?type=${type}">${icon(glyph,19)} ${name}<span>${records.filter(r=>r.type===type).length}</span></a>`).join('')}</div>
    </section>`});
}

import { atomDetail, esc, icon, button, tool, linkToSource } from '../ui/html.js';
import { studioEdit } from '../ui/compound.js';
import { publicCID } from './pubchem.js';
import { suppliedSmiles, displayMethod } from '../chem/generated-record.js';

export function editorLayout(w) {
  const {structure:s,source}=w;
  const is3D=s.dimension===3;
  const cid=publicCID(w);
  const custom=!cid && suppliedSmiles(s);
  const method=displayMethod(w);
  return `<h1 class="sr-only">Molecular workbench</h1>
    <div class="work-head">
      <div class="work-name">
        <div class="name-input">${icon('pencil-line',17)}<input id="work-title" aria-label="Workspace name" maxlength="200" value="${esc(w.title)}"></div>
        <span class="small" id="save-state" role="status">${w.revision?'Saved in this browser':'New workspace · save in this browser'}</span>
      </div>
      <div class="actions toolbar">
        ${button('open','Open','folder-open')}
        ${button('select','Select','mouse-pointer-2','', 'aria-pressed="true"')}
        ${button('measure','Measure','ruler','','aria-describedby="measure-help" '+(is3D?'':'disabled'))}
        ${button('annotate','Annotate','tag')}
        ${button('export','Export','download')}
        ${button('save','Save','save','primary','aria-keyshortcuts="Control+s Meta+s" aria-describedby="save-state"')}
      </div>
    </div>
    <div class="work-context small">
      ${button('find','Find molecule','search','','aria-haspopup="dialog"')}
      ${button('new-molecule','Create molecule','plus','quiet','aria-haspopup="dialog"')}
      ${button('edit-copy',cid?'Edit local copy':'Edit structure','pencil-line','quiet','aria-haspopup="dialog"')}
      ${!is3D && custom?button('generate-3d','Generate 3D copy','box','quiet','hidden aria-describedby="measure-help"'):''}
      ${cid?studioEdit(cid):''}
      ${source.kind==='library'?'<a class="context-link" href="'+esc(source.links[0].url)+'">'+icon('arrow-left',16)+' '+(source.entryKey?'Back to guide':'Molecule record')+'</a>':''}
      ${cid && source.kind==='import'?linkToSource({label:'PubChem CID '+cid,url:'https://pubchem.ncbi.nlm.nih.gov/compound/'+cid}):''}
      <span id="measure-help" role="status"></span>
    </div>
    <div class="work-feedback small" hidden><span role="status"></span>${button('undo','Undo removal','undo-2','quiet','hidden')}${tool('hide-feedback','Dismiss update','x')}</div>
    <div class="mobile-panels">
      ${button('objects','Atoms','list','', 'aria-controls="object-panel" aria-expanded="false"')}
      ${button('canvas','Structure','box','', 'aria-pressed="true"')}
      ${button('inspect','Notes','notebook-pen','', 'aria-controls="inspector" aria-expanded="false"')}
    </div>
    <div class="work-grid">
      <aside id="object-panel" aria-label="Structure and atoms">
        <div class="panel-title"><h2>Structure</h2>${tool('objects','Collapse atom list','panel-left-close')}</div>
        <div class="object-name${custom?' generated-object':''}">${icon('box',20)}<div><strong>${esc(source.kind==='library'?source.recordKey.slice(9):cid?'PubChem CID '+cid:s.title)}</strong>
          <small>${s.atoms.length} atoms · ${s.bonds.length} bonds</small></div></div>
        <p class="small">${esc(method)}</p>
        <div class="panel-title"><h3>Atoms</h3><span id="selection-size"></span></div>
        <div class="atom-list" aria-label="Select atoms in source order">${s.atoms.map(a=>`<button type="button" data-atom="${a.id}" aria-pressed="false" aria-label="Select ${esc(atomDetail(a))}"><i data-el="${esc(a.element)}"></i>${esc(atomDetail(a))}<span></span></button>`).join('')}</div>
      </aside>
      <section class="stage" aria-label="Molecular viewer">
        <div class="stage-actions">
          ${tool('objects','Toggle atom list','panel-left','aria-expanded="true" aria-controls="object-panel"')}
          <div class="segmented">
            ${button('2d','2D',null,'',s.layout?'':'disabled')}
            ${button('3d','3D',null,'',is3D?'':'disabled aria-describedby="measure-help"')}
          </div>
          <label class="style-choice"><span class="sr-only">Display style</span><select id="display-style">
            <option value="ball">Ball and stick</option><option value="stick">Sticks</option><option value="space">Large spheres</option>
          </select></label>
          ${tool('labels','Atom labels','tags','aria-pressed="false"')}
          ${tool('inspect','Toggle notes panel','panel-right','aria-expanded="true" aria-controls="inspector"')}
        </div>
        <div class="viewer" tabindex="0" role="group" aria-label="Structure with ${s.atoms.length} atoms. Use the atom list for keyboard selection. Use plus or minus to zoom.${is3D?' In 3D, use arrow keys to rotate.':''}"></div>
        <div class="view-actions">
          ${tool('left','Rotate left','rotate-ccw')+tool('right','Rotate right','rotate-cw')+tool('up','Tilt up','arrow-up')+tool('down','Tilt down','arrow-down')}
          ${tool('out','Zoom out','minus')+tool('in','Zoom in','plus')+tool('reset','Reset view','maximize')}
        </div>
        <div class="view-info">
          <p class="small" id="view-help"></p><p class="small" id="view-warning" role="status"></p>
          <div class="selection-bar"><span id="selection" role="status"></span>${button('clear','Clear','x','quiet')}</div>
        </div>
      </section>
      <aside id="inspector" aria-label="Notes and observations">
        <div class="panel-title"><h2>Notebook</h2>${tool('inspect','Collapse notes panel','panel-right-close')}</div>
        <label for="notes">Notes</label>
        <textarea id="notes" maxlength="100000" rows="5" placeholder="Record what you notice…"></textarea>
        <div class="editor-section"><h3>Measurements</h3><div id="measurements"></div></div>
        <div class="editor-section"><div class="panel-title"><h3>Annotations</h3>${tool('annotate','Add annotation','plus')}</div><div id="annotations"></div></div>
        <div class="editor-section">
          <div class="panel-title"><h3>Files</h3>${button('attach','Attach file','paperclip','quiet')}</div>
          <input type="file" id="attachment" hidden>
          <div id="attachments"></div>
          <small>Up to 5 MiB per attachment, 8 MiB total. Download only files you trust.</small>
        </div>
        <details class="editor-section"><summary>Source &amp; version</summary>
          <p>${esc(method)}</p><p class="mono">${esc(source.version)}</p>
          ${custom?'<p>SMILES</p><p class="mono">'+esc(custom)+'</p>':''}
          <p>Record ${s.recordIndex+1} · ${esc(w.attachments[0].name)}</p>
          ${source.links.map(l=>`<p>${linkToSource(l)}</p>`).join('')}
        </details>
        <details class="editor-section"><summary>Atom data &amp; bonds</summary>
          <p class="small">${is3D?'Source coordinates in Å':'2D drawing coordinates only'} · atom numbers follow the source file.</p>
          <div class="table-wrap" tabindex="0" role="region" aria-label="Atom table"><table>
            <thead><tr><th>Atom</th><th>x</th><th>y</th>${is3D?'<th>z</th>':''}</tr></thead>
            <tbody>${s.atoms.map(a=>`<tr><th>${esc(atomDetail(a))}</th><td>${a.x}</td><td>${a.y}</td>${is3D?'<td>'+a.z+'</td>':''}</tr>`).join('')}</tbody>
          </table></div>
          <ul>${s.bonds.map(b=>`<li>${esc(b.a.slice(1))}–${esc(b.b.slice(1))} · ${['','single','double','triple','aromatic'][b.order]}</li>`).join('')}</ul>
        </details>
      </aside>
    </div>`;
}

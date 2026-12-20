import { products, molecularTools } from '../../design/products.mjs';
import { esc, icon, formula } from './html.js';

export function studioEdit(cid) {
  const path = molecularTools.studio.path + '?mode=search&cid=' + cid;
  return `<a class="text-link edit-structure" data-cv-link="model" data-cv-path="${esc(path)}"
    href="${esc(products.model.origin+path)}" target="_blank" rel="noopener noreferrer">
    ${icon('pencil-line',16)} Edit structure ${icon('arrow-up-right',15)}<span class="sr-only"> in Molecule Studio using PubChem CID ${cid} (new tab)</span></a>`;
}

export function compoundActions(row,{inside=false}={}) {
  const cid=row.cid||row.publicCid;
  if (!Number.isSafeInteger(cid) || cid<1 || row.type!=='compound' || row.generated) return '';
  const local=!!row.version;
  const params=local?{record:row.modelKey||row.key,version:row.version}:{pubchem:cid};
  const href=esc('/workbench?'+new URLSearchParams(params));
  const action=local?'Open in Workbench':'Open from PubChem';
  const attributes=`class="btn" data-cid="${cid}" data-compound="${esc(row.title)}"`;
  const content=icon(local?'box':'download',17)+action;
  const open=inside?`<button type="button" ${attributes} data-action="choose">${content}</button>`:
    `<a ${attributes} href="${href}"${local?'':' data-load-public'}>${content}</a>`;
  return `<div class="compound-actions">${open}${studioEdit(cid)}</div>`;
}

export const compoundHelp = `<p class="compound-help">Use Workbench for measurements and notes. Open from PubChem uses the selected CID. Edit structure opens Molecule Studio in a new tab with that CID.</p>`;

export function compoundChoices(rows, inside=false) {
  if (!rows.length) return '';
  return `<ul class="compound-choices">${rows.map(row=>{
    const cid=row.cid||row.publicCid;
    const alias=row.aliases?.find(a=>/\p{Script=Han}/u.test(a));
    const label=alias?esc(alias)+' · ':'';
    const structure=row.version?' · 3D model':'';
    return `<li><div><strong>${esc(row.title)}</strong>
      <span>${label}${row.formula?formula(row.formula)+' · ':''}CID ${cid}${structure}</span></div>
      ${compoundActions(row,{inside})}</li>`;
  }).join('')}</ul>`;
}

// Carry only a deliberate click and its public CID across one same-tab
// navigation. A pasted URL or an inaccessible session store requires a click
// on the destination before the browser can contact the external service.
const grantKey='chemvault:open-public-compound';
export function rememberPublicChoice(event) {
  const link=event.target.closest?.('a[data-load-public]');
  if (!link || !event.isTrusted || event.defaultPrevented || event.button!==0 ||
      event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  try {
    sessionStorage.setItem(grantKey,JSON.stringify({cid:link.dataset.cid, title:link.dataset.compound, at:Date.now()}));
  } catch { /* The destination still offers explicit loading. */ }
}
export function takePublicChoice(cid) {
  try {
    const data=sessionStorage.getItem(grantKey);
    sessionStorage.removeItem(grantKey);
    const saved=JSON.parse(data);
    if (saved?.cid===String(cid) && Date.now()>=saved.at && Date.now()-saved.at<30000) return saved.title;
  } catch { /* No valid hand-off. */ }
}

import { listWorkspaceSummaries } from '../vault/index.js';
import { icon, esc, button } from './html.js';
import { $, dateLabel, savedURL } from './common.js';

export async function recent() {
  const node=$('#recent');
  try {
    const entries=(await listWorkspaceSummaries()).filter(w=>!w.deletedAt).slice(0,3);
    node.hidden=!entries.length;
    if (!entries.length) return;
    node.innerHTML=`<div class="section-head"><h2>Continue working</h2><a href="/vault">My Vault ${icon('arrow-right',17)}</a></div>
      <div class="recent-list">${entries.map(row=>`<a class="panel" href="${savedURL(row.id)}">${icon('notebook-pen',22)}
      <span><strong>${esc(row.title)}</strong><small>${dateLabel(row.updatedAt)} · Saved in this browser</small></span>${icon('arrow-right')}</a>`).join('')}</div>`;
  } catch {
    node.hidden=false;
    node.innerHTML=`<p class="small" role="status">Recent work is unavailable. Check local storage permissions. ${button('retry-recent','Retry','refresh-cw')}</p>`;
    $('button',node).onclick=recent;
  }
}

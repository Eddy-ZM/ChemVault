import { listWorkspaceSummaries } from '../vault/index.js';
import { icon, esc, button } from './html.js';
import { $, dateLabel, savedURL } from './common.js';

export async function recent() {
  const node=$('#recent');
  try {
    const entries=(await listWorkspaceSummaries()).filter(w=>!w.deletedAt).slice(0,3);
    node.hidden=!entries.length;
    if (!entries.length) { node.replaceChildren(); return; }
    node.innerHTML=`<div class="recent-heading">
        <h2>Continue working</h2><small>Saved in this browser</small>
      </div>
      <ul class="recent-list">${entries.map(row=>`<li><a href="${savedURL(row.id)}">
        ${icon('notebook-pen',20)}<strong title="${esc(row.title)}">${esc(row.title)}</strong>
        ${row.openedAt > row.updatedAt ?
          `<time datetime="${esc(row.openedAt)}">Opened ${dateLabel(row.openedAt)}</time>` :
          `<time datetime="${esc(row.updatedAt)}">Updated ${dateLabel(row.updatedAt)}</time>`}
        <span>Open ${icon('arrow-right',16)}</span>
      </a></li>`).join('')}</ul>
      <a class="recent-all" href="/vault">View all in My Vault ${icon('arrow-right',16)}</a>`;
  } catch {
    node.hidden=false;
    node.innerHTML=`<p class="small" role="status">Recent work is unavailable. Check local storage permissions. ${button('retry-recent','Retry','refresh-cw')}</p>`;
    $('button',node).onclick=recent;
  }
}

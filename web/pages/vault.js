import { button, icon } from '../ui/html.js';
import { page } from './shell.js';

export function vault() {
  const content=`<header class="collection-heading">
    <div><h1>My Vault</h1><p class="lead">Your saved workspaces, notes and favorite records.</p></div>
    <div class="actions"><a class="btn" href="/workbench?create=1">${icon('plus')} Create molecule</a>${button('restore-backup','Import backup','upload','','disabled')}${button('backup','Export full backup','download','primary','disabled aria-describedby="backup-help"')}</div>
  </header>
  <div class="storage-hint">${icon('hard-drive',21)}
    <div><strong>Saved in this browser</strong><p>Signing in does not sync this vault. Export a backup before clearing site data or changing devices.</p>
      <p id="backup-help" class="small">Checking for items to back up…</p></div>
  </div>
  <div id="vault-status" role="status" class="small"></div>
  <div id="vault-content"><div class="empty"><p class="loading">Reading saved work…</p></div></div>`;
  return page({kind:'vault',title:'My Vault',path:'/vault',description:'Your private, browser-local workspaces, files and favorites.',content});
}

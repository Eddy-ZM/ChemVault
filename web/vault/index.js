import { getRow, getRows, update } from './database.js';
import { check, checkFavorite, checkWorkspace } from './schema.js';

export { exportVault, exportWorkspace, importBackup } from './backup.js';
export { decodeAttachment, encodeAttachment } from './attachments.js';
export { hasLegacyData, listLegacy, migrateLegacy } from './legacy.js';
export { limits } from './schema.js';
export { rememberOpened } from './database.js';

export async function getWorkspace(id) {
  const row = await getRow('workspaces', id);
  if (row) checkWorkspace(row);
  return row ?? null;
}

export async function listWorkspaces() {
  const { workspaces } = await getRows(['workspaces']);
  workspaces.forEach(checkWorkspace);
  return workspaces.sort(mostRecent);
}

function mostRecent(a, b) {
  return b.updatedAt.localeCompare(a.updatedAt);
}

export async function listWorkspaceSummaries() {
  const { summaries } = await getRows(['summaries']);
  const activity = item => item.openedAt > item.updatedAt ? item.openedAt : item.updatedAt;
  return summaries.sort((a,b) => activity(b).localeCompare(activity(a)));
}

export async function saveWorkspace(workspace) {
  // Take a point-in-time snapshot. The editor may change while storage opens.
  const row = structuredClone(workspace);
  checkWorkspace(row);
  return update(['workspaces'], t => [t.workspaces.get(row.id), t.summaries.get(row.id)], (write, previous, item) => {
    check(previous ? previous.revision === row.revision && previous.createdAt === row.createdAt : row.revision === 0,
      'This workspace changed in another tab or is no longer available. Export your edits before reopening it.');
    check(row.revision < Number.MAX_SAFE_INTEGER - 1, 'Export a copy to continue editing this workspace.');
    row.updatedAt = new Date().toISOString();
    row.revision++;
    write('workspaces', row, previous, item?.openedAt);
    return row;
  });
}

/** Invoke only after the user confirms permanent removal from the trash. */
export async function purgeWorkspace(id, revision) {
  return update(['workspaces'], t => [t.workspaces.get(id)], (write, previous) => {
    check(previous && previous.deletedAt && previous.revision === revision,
      'This item changed or is no longer in the trash. Refresh My Vault before trying again.');
    checkWorkspace(previous);
    write('workspaces', undefined, previous);
    return true;
  });
}

export async function listFavorites() {
  const { favorites } = await getRows(['favorites']);
  favorites.forEach(checkFavorite);
  return favorites;
}

export async function setFavorite({ key, title, url }, active) {
  const item = { key, title, url };
  checkFavorite(item);
  check(typeof active === 'boolean');
  return update(['favorites'], t => [t.favorites.get(key)], (write, previous) => {
    if (active) write('favorites', item, previous);
    else if (previous) write('favorites', undefined, previous);
    return active;
  });
}

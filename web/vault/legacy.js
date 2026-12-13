import { getRows, update } from './database.js';
import { checkFavorite, checkLegacy, legacyKeys, VaultError } from './schema.js';

export function hasLegacyData() {
  try {
    return legacyKeys.some(key => Boolean(localStorage.getItem(key)));
  } catch {
    return false;
  }
}

export async function snapshotId(key, raw) {
  const bytes = new TextEncoder().encode(JSON.stringify([key, raw]));
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('');
}

function readSnapshot(raw) {
  try { return JSON.parse(raw); } catch { return null; }
}

function readLegacy() {
  try {
    return legacyKeys.map(key => ({ key, raw: localStorage.getItem(key) })).filter(row => row.raw !== null);
  } catch {
    throw new VaultError('Older local records could not be read. Allow storage for this site and retry.');
  }
}

export async function migrateLegacy(index = []) {
  const snapshots = await Promise.all(readLegacy().map(async ({ key, raw }) => {
    const row = { id: await snapshotId(key, raw), key, raw };
    checkLegacy(row);
    return row;
  }));
  if (!snapshots.length) return { imported: 0, favorites: 0 };
  // Old "saved" IDs belong only to reagents. Do not infer a match from a
  // display name, or from an identically named compound.
  const saved = snapshots.find(row => row.key === 'chemvault-saved');
  const ids = saved && readSnapshot(saved.raw);
  const wanted = new Set(Array.isArray(ids) && ids.length <= 10000 ? ids.filter(id => typeof id === 'string') : []);
  const favorites = index.filter(item => item.type === 'reagent' && wanted.has(item.key.slice(8)))
    .map(({ key, title, url }) => ({ key, title, url }));
  favorites.forEach(checkFavorite);
  // If the index is unavailable, preserve the snapshot now and resolve its
  // IDs on the next online visit. Never resurrect a removed V1 favorite.
  const marker = 'pending-reagent-snapshot';
  let metadata;
  return update(['legacy', 'favorites'], t => {
    metadata = t.budget;
    return [t.legacy.getAllKeys(), t.favorites.getAllKeys(), metadata.get(marker)];
  }, (write, existing, current, pending) => {
    const result = { imported: 0, favorites: 0 };
    const known = new Set(current);
    for (const row of snapshots) {
      if (existing.includes(row.id)) {
        if (pending !== row.id) continue;
      } else {
        write('legacy', row);
        result.imported++;
      }
      if (row !== saved) continue;
      if (!index.length && wanted.size) {
        metadata.put(row.id, marker);
        continue;
      }
      metadata.delete(marker);
      for (const item of favorites) {
        if (known.has(item.key)) continue;
        write('favorites', item);
        known.add(item.key);
        result.favorites++;
      }
    }
    return result;
  });
}

// Show plain text only. Old markup, external images, links, safety text and
// provider-specific fields remain inert inside the recoverable snapshot.
function readableRows(row) {
  const value = readSnapshot(row.raw);
  const invalid = {
    kind: 'unreadable', title: 'Older data needs review',
    body: 'An older entry could not be displayed. Its original data is included in your vault backup.'
  };
  if (row.key === 'chemvault-score') {
    return Number.isSafeInteger(value?.correct) && Number.isSafeInteger(value?.attempted)
      ? [{ kind: 'score', title: 'Quiz score', body: value.correct + ' of ' + value.attempted + ' correct' }]
      : [invalid];
  }
  if (!Array.isArray(value) || value.length > 10000) return [invalid];
  return value.map(item => {
    if (row.key === 'chemvault-saved') {
      return typeof item === 'string' ? { kind: 'saved', title: 'Saved reagent', body: item } : invalid;
    }
    if (typeof item?.title !== 'string') return invalid;
    if (row.key === 'chemvault-calc-history') {
      const body = [item.result, item.detail].filter(field => typeof field === 'string').join('\n');
      return { kind: 'history', title: item.title, body };
    }
    if (typeof item.body !== 'string') return invalid;
    const kind = row.key === 'chemvault-notes' ? 'note' : 'import';
    return { kind, title: item.title, body: item.body };
  });
}

export async function listLegacy() {
  const { legacy } = await getRows(['legacy']);
  const rows = new Map();
  for (const snapshot of legacy) {
    checkLegacy(snapshot);
    for (const [i, item] of readableRows(snapshot).entries()) {
      rows.set(JSON.stringify(item), { id: snapshot.id + '-' + i, ...item });
    }
  }
  return [...rows.values()];
}

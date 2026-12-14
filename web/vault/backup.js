import { workerURL } from '../worker-url.js';
import { cancelled, getRows, stores, update } from './database.js';
import { crc32 } from './checksum.js';
import { check, checkEnvelope, limits, VaultError } from './schema.js';

function pack(kind, rows) {
  const data = { kind, schemaVersion: 1, ...rows };
  checkEnvelope(data);
  const text = JSON.stringify(data);
  const bytes = new TextEncoder().encode(text);
  check(bytes.length + 19 <= limits.backup, 'This backup exceeds the 64 MiB size limit.');
  // Append the fixed-width checksum without serializing the whole vault twice.
  return text.slice(0, -1) + ',"crc32":"' + crc32(bytes) + '"}';
}

// This path needs neither IndexedDB nor a network connection, including
// after a failed save or before the workspace has been saved for the first time.
export function exportWorkspace(workspace) {
  return pack('ChemVaultWorkspace', { workspaces: [workspace], favorites: [], legacy: [] });
}

class WorkerUnavailable extends VaultError {}

export async function exportVault({ signal } = {}) {
  if (signal?.aborted) throw cancelled();
  if (typeof window !== 'undefined') {
    try {
      return await runWorker({ action: 'export' }, signal);
    } catch (error) {
      // Even offline or with workers disabled, reading the existing vault
      // directly can still produce a complete, validated recovery copy.
      if (!(error instanceof WorkerUnavailable)) throw error;
    }
  }
  return pack('ChemVaultBackup', await getRows(stores));
}

function validate(file, signal) {
  check(file instanceof Blob && file.size > 0, 'Choose a non-empty ChemVault backup.');
  check(file.size <= limits.backup, 'Choose a backup no larger than 64 MiB.');
  if (signal?.aborted) throw cancelled();
  if (typeof window === 'undefined') return import('./decode.js').then(module => module.decodeBackup(file));
  return runWorker({ action: 'import', file }, signal);
}

function runWorker(message, signal) {
  return new Promise((resolve, reject) => {
    let worker;
    let timer;
    function finish(error, value) {
      clearTimeout(timer);
      signal?.removeEventListener('abort', cancel);
      worker?.terminate();
      if (error) reject(error);
      else resolve(value);
    }
    const cancel = () => finish(cancelled());
    const unavailable = () => finish(new WorkerUnavailable('The backup reader could not start. Reload and retry.'));
    try {
      worker = new Worker(workerURL('vault'), { type: 'module' });
      signal?.addEventListener('abort', cancel, { once: true });
      timer = setTimeout(() => finish(new VaultError('Processing the backup took over 60 seconds. No records changed.')), 60000);
      worker.onerror = event => {
        event.preventDefault();
        unavailable();
      };
      worker.onmessageerror = unavailable;
      worker.onmessage = ({ data }) => {
        if (data?.error) finish(new VaultError(data.error));
        else if (data?.backup) finish(null, data.backup);
        else unavailable();
      };
      worker.postMessage(message);
    } catch {
      unavailable();
    }
  });
}

/** Validate every record first. Existing workspaces always win ID conflicts. */
export async function importBackup(file, { signal } = {}) {
  const data = await validate(file, signal);
  if (signal?.aborted) throw cancelled();
  return update(stores, t => stores.map(name => t[name].getAllKeys()),
    (write, ids, favorites, legacy) => {
      const known = new Set(ids);
      for (const item of data.workspaces) {
        if (known.has(item.id)) {
          item.id = crypto.randomUUID();
          item.revision = 1;
        }
        known.add(item.id);
        // The revision is a local concurrency token. Leave enough room to
        // edit, trash and recover even a file with a near-overflow counter.
        item.revision = item.revision > Number.MAX_SAFE_INTEGER / 2 ? 1 : Math.max(1, item.revision);
        write('workspaces', item);
      }
      const bookmarked = new Set(favorites);
      const recovered = new Set(legacy);
      data.favorites = data.favorites.filter(item => !bookmarked.has(item.key));
      data.legacy = data.legacy.filter(item => !recovered.has(item.id));
      for (const item of data.favorites) write('favorites', item);
      for (const item of data.legacy) write('legacy', item);
      return data;
    }, signal);
}

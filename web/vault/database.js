import { check, checkWorkspace, limits, VaultError } from './schema.js';
import { displayMethod } from '../chem/generated-record.js';

export const DATABASE = 'chemvault-local';
const version = 3;
export const stores = ['workspaces', 'favorites', 'legacy'];

function summary(row) {
  const { id, title, updatedAt, deletedAt, revision, source, structure } = row;
  return { id, title, updatedAt, deletedAt, revision, method: displayMethod(row),
    recordKey: source.recordKey, atomCount: structure.atoms.length };
}

// Local display metadata belongs to the existing list projection. Opening a
// workspace must not touch its revision, update time, export or budget.
export function rememberOpened(id) {
  return transaction(['summaries'], true, t => [t.summaries.get(id)], (tables, item) => {
    if (item && !item.deletedAt) tables.summaries.put({ ...item, openedAt: new Date().toISOString() });
  });
}

function readableError(error) {
  if (error instanceof VaultError || error?.name === 'AbortError' && error?.message === 'Import cancelled.') return error;
  const messages = {
    VersionError: 'This vault needs a newer version of ChemVault. Its data has not been changed.',
    QuotaExceededError: 'Browser storage is full. Export your work now, then free space and retry.',
    SecurityError: 'Browser storage is blocked. Export your work now or allow storage for this site.'
  };
  return new VaultError(messages[error?.name] || 'Browser storage is unavailable. Export your current work and retry.');
}

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = globalThis.indexedDB.open(DATABASE, version);
    let blocked = false;
    request.onblocked = () => {
      blocked = true;
      reject(new VaultError('Close other ChemVault tabs, then retry. Your previous vault is unchanged.'));
    };
    request.onupgradeneeded = event => {
      if (blocked) return request.transaction.abort();
      const db = request.result;
      if (event.oldVersion === 0) {
        db.createObjectStore('workspaces', { keyPath: 'id' });
        db.createObjectStore('favorites', { keyPath: 'key' });
        db.createObjectStore('legacy', { keyPath: 'id' });
        db.createObjectStore('budget').add({ bytes: 0, workspaces: 0, favorites: 0, legacy: 0 }, 'usage');
      }
      const summaries = event.oldVersion < 2 ? db.createObjectStore('summaries', { keyPath: 'id' }) : null;
      if (event.oldVersion > 0 && event.oldVersion < 3) {
        // Upgrade the budget in the same transaction as the derived index.
        // Earlier versions counted only the bytes already in the file.
        const budget=request.transaction.objectStore('budget');
        const usage=budget.get('usage');
        let extra=0;
        const rows = request.transaction.objectStore('workspaces').openCursor();
        rows.onsuccess = () => {
          const cursor = rows.result;
          try {
            if (!cursor) {
              const count=usage.result;
              count.bytes+=extra;
              budget.put(count,'usage');
              return;
            }
            const row = cursor.value;
            checkWorkspace(row);
            extra+=reserve(row);
            summaries?.add(summary(row));
            cursor.continue();
          } catch {
            request.transaction.abort();
          }
        };
      }
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      if (blocked) return db.close();
      db.onversionchange = () => db.close();
      resolve(db);
    };
  });
}

export function cancelled() {
  return new DOMException('Import cancelled.', 'AbortError');
}

// All reads are queued immediately. The last success handler synchronously
// schedules every write before the browser can auto-commit the transaction.
// No parsing, promises or network work is allowed in apply().
async function transaction(names, write, reads, apply, signal) {
  let db;
  try {
    db = await openDatabase();
    if (signal?.aborted) throw cancelled();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(names, write ? 'readwrite' : 'readonly');
      const tables = Object.fromEntries(names.map(name => [name, tx.objectStore(name)]));
      let result;
      let failure;
      function abort(error) {
        try {
          tx.abort();
          failure = error;
        } catch {
          // Once committed, only oncomplete may announce the result.
        }
      }
      const cancel = () => abort(cancelled());
      signal?.addEventListener('abort', cancel, { once: true });
      tx.onerror = event => { failure ??= event.target.error; };
      tx.onabort = () => {
        signal?.removeEventListener('abort', cancel);
        reject(failure || tx.error);
      };
      tx.oncomplete = () => {
        signal?.removeEventListener('abort', cancel);
        resolve(result);
      };
      try {
        const requests = reads(tables);
        let pending = requests.length;
        for (const request of requests) {
          request.onsuccess = () => {
            if (--pending) return;
            try {
              result = apply(tables, ...requests.map(item => item.result));
            } catch (error) {
              abort(error);
            }
          };
        }
      } catch (error) {
        abort(error);
      }
    });
  } catch (error) {
    throw readableError(error);
  } finally {
    db?.close();
  }
}

export function getRow(name, id) {
  return transaction([name], false, t => [t[name].get(id)], (_, row) => row);
}

export function getRows(names) {
  return transaction(names, false, t => names.map(name => t[name].getAll()),
    (_, ...sets) => Object.fromEntries(names.map((name, i) => [name, sets[i]])));
}

// Reserve room for the envelope and separators. Count bytes of each stored
// row in the same transaction so every successful write remains exportable.
function reserve(row) {
  // null -> quoted ISO timestamp adds 22 bytes. Reserve revision digits too.
  return row.structure ? (row.deletedAt ? 0 : 22) + 16 - String(row.revision).length : 0;
}
function cost(row) {
  return row === undefined ? 0 : new TextEncoder().encode(JSON.stringify(row)).byteLength + 1 + reserve(row);
}

export function update(names, reads, apply, signal) {
  const tablesNeeded = [...names, 'budget'];
  if (names.includes('workspaces')) tablesNeeded.push('summaries');
  return transaction(tablesNeeded, true,
    tables => [tables.budget.get('usage'), ...reads(tables)],
    (tables, usage, ...results) => {
      check(usage && Number.isSafeInteger(usage.bytes), 'Storage information is damaged. Back up the vault before retrying.');
      const previous = usage.bytes;
      function write(name, value, oldValue, openedAt) {
        usage.bytes += cost(value) - cost(oldValue);
        usage[name] += Number(value !== undefined) - Number(oldValue !== undefined);
        check(usage[name] <= limits[name], 'This vault has reached its record limit. Export your work before continuing.');
        if (value === undefined) tables[name].delete(oldValue[tables[name].keyPath]);
        else if (oldValue === undefined) tables[name].add(value);
        else tables[name].put(value);
        if (name === 'workspaces') {
          if (value === undefined) tables.summaries.delete(oldValue.id);
          else {
            const item = summary(value);
            if (openedAt) item.openedAt = openedAt;
            tables.summaries.put(item);
          }
        }
      }
      const result = apply(write, ...results);
      check(usage.bytes <= limits.backup - 512 || usage.bytes <= previous,
        'This change would exceed the 64 MiB vault limit. Export this workspace or remove attachments and retry.');
      tables.budget.put(usage, 'usage');
      return result;
    }, signal);
}

// Workspace v1 is also the interchange schema. Validate untrusted files before
// opening a write transaction. Never spread unknown input into stored objects.
import { LIMITS } from '../chem/limits.js';
import sources from '../content/structure-sources.json' with { type: 'json' };
const MiB = 1024 * 1024;
export const limits = Object.freeze({
  backup: 64 * MiB,
  original: LIMITS.bytes,
  attachment: 5 * MiB,
  attachmentBytes: 8 * MiB,
  attachments: 16,
  workspaces: 256,
  favorites: 12000,
  legacy: 256,
  notes: 100000,
  annotations: 500,
  measurements: 500
});

export const legacyKeys = Object.freeze([
  'chemvault-saved', 'chemvault-notes', 'chemvault-imported-records',
  'chemvault-calc-history', 'chemvault-score'
]);

export class VaultError extends Error {}

export function check(condition, message = 'This file contains invalid or incomplete workspace data.') {
  if (!condition) throw new VaultError(message);
}

function fields(value, keys) {
  check(value && Object.getPrototypeOf(value) === Object.prototype);
  const names = keys.split(' ');
  check(Object.keys(value).length === names.length && names.every(key => Object.hasOwn(value, key)));
}

function text(value, max, allowBlank = false) {
  check(typeof value === 'string' && value.length <= max && (allowBlank || value.trim().length > 0));
}

function integer(value, min, max) {
  check(Number.isSafeInteger(value) && value >= min && value <= max);
}

function decimal(value, min = -1e10, max = 1e10) {
  check(Number.isFinite(value) && value >= min && value <= max);
}

function array(value, max, min = 0) {
  check(Array.isArray(value) && value.length >= min && value.length <= max);
}

function unique(items, key = x => x) {
  check(new Set(items.map(key)).size === items.length, 'This file contains duplicate identifiers.');
}

function date(value) {
  text(value, 32);
  check(Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value);
}

const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const internalPath = /^\/(?:molecules\/[a-z0-9-]+|knowledge\/[a-z0-9-]+(?:\/[a-z0-9-]+)?)$/;

export function checkFavorite(item) {
  fields(item, 'key title url');
  text(item.key, 320);
  text(item.title, 300);
  text(item.url, 400);
  const [type, id, extra] = item.key.split(':');
  check(!extra && id && slug.test(type) && slug.test(id) && item.key === type + ':' + id);
  const path = type === 'compound' ? '/molecules/' + id :
    type === 'article' ? '/knowledge/' + id : '/knowledge/' + type + '/' + id;
  check(item.url === path, 'A favorite points to the wrong public record.');
}

function checkSource(source, structure) {
  fields(source, 'kind recordKey entryKey version method links');
  check(source.kind === 'library' || source.kind === 'import');
  for (const key of [source.recordKey, source.entryKey]) {
    text(key, 320, true);
    check(/^[a-zA-Z0-9:._-]*$/.test(key));
  }
  text(source.version, 300);
  text(source.method, 1000);
  array(source.links, 64);
  for (const link of source.links) {
    fields(link, 'label url');
    text(link.label, 400);
    text(link.url, 2048);
    if (internalPath.test(link.url)) continue;
    const message = 'A source link is invalid. Only public records and secure web links are supported.';
    check(/^https:\/\/[^/]/i.test(link.url) && !/[\\\x00-\x20\x7f]/.test(link.url), message);
    let url;
    try { url = new URL(link.url); } catch { throw new VaultError(message); }
    check(url.protocol === 'https:' && !url.username && !url.password, message);
  }
  const message='The source does not match this structure version. Choose the original backup.';
  if (source.kind==='import') {
    check(!source.recordKey && !source.entryKey && source.version===structure.id &&
      !source.links.length && source.method===importMethod(structure), message);
    return;
  }
  check(Object.hasOwn(sources,source.version), 'Unknown library version. Open this backup with an up-to-date copy of ChemVault.');
  const pin=sources[source.version];
  check(structure.recordIndex===0 && pin.mol===structure.id && pin.references.some(ref=>
    ref.recordKey===source.recordKey && ref.entryKey===source.entryKey &&
    ref.method===source.method && ref.links.length===source.links.length &&
    ref.links.every((link,i)=>link.url===source.links[i].url && link.label===source.links[i].label)
  ), message);
}

export const importMethod=structure=>structure.dimension===3?'Imported coordinates · V2000 (Å)':'Imported drawing · V2000';

export async function checkLibraryFile(source, bytes) {
  if (source.kind!=='library') return;
  const digest=await crypto.subtle.digest('SHA-256',bytes);
  const hash=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
  check(sources[source.version]?.file===hash,'The original file does not match the published conformer. No records were imported.');
}

export function checkAttachment(attachment, original = false) {
  fields(attachment, 'name mime base64');
  const { name, mime, base64 } = attachment;
  text(name, 255);
  check(!/[\\/\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(name) && name !== '.' && name !== '..',
    'Rename the file to remove paths, control characters or hidden direction marks.');
  text(mime, 255, true);
  check(/^[\x20-\x7e]*$/.test(mime));
  const max = original ? limits.original : limits.attachment;
  const error = 'The attachment data is missing, too large or damaged.';
  check(typeof base64 === 'string' && base64.length <= 4 * Math.ceil(max / 3)
    && base64.length % 4 === 0 && !/[^A-Za-z0-9+/=]/.test(base64), error);
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  check(!base64.slice(0, base64.length - padding).includes('='), error);
  // Verify unused bits too, so every valid string has exactly one encoding.
  if (padding) {
    const last = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
      .indexOf(base64[base64.length - padding - 1]);
    check((last & (padding === 2 ? 15 : 3)) === 0, error);
  }
  const bytes = base64.length * 3 / 4 - padding;
  check(bytes <= max, error);
  if (original) check(bytes > 0 && /\.(mol|sdf)$/i.test(name), 'The original MOL or SDF file is missing.');
  return bytes;
}

function checkStructure(s) {
  fields(s, 'id title dimension unit atoms bonds layout mol sdf recordIndex');
  text(s.id, 68);
  check(/^mol-[0-9a-f]{64}$/.test(s.id));
  text(s.title, 160, true);
  check((s.dimension === 3 && s.unit === 'Å') || (s.dimension === 2 && s.unit === null),
    'The structure has missing or inconsistent coordinate units.');
  text(s.mol, limits.original + 1);
  text(s.sdf, limits.original + 10);
  integer(s.recordIndex, 0, LIMITS.records - 1);
  array(s.atoms, LIMITS.atoms, 1);
  unique(s.atoms, a => a?.id);
  const ids = new Set();
  for (const atom of s.atoms) {
    fields(atom, 'id element x y z charge isotope');
    text(atom.id, 8);
    check(/^a[1-9]\d*$/.test(atom.id));
    ids.add(atom.id);
    text(atom.element, 3);
    check(/^[A-Z][a-z]?$/.test(atom.element));
    for (const n of [atom.x, atom.y, atom.z]) decimal(n);
    integer(atom.charge, -15, 15);
    integer(atom.isotope, 0, 999);
  }
  array(s.bonds, LIMITS.bonds);
  for (const bond of s.bonds) {
    fields(bond, 'a b order stereo');
    check(ids.has(bond.a) && ids.has(bond.b) && bond.a !== bond.b);
    integer(bond.order, 1, 4);
    integer(bond.stereo, 0, 6);
  }
  if (s.layout !== null) {
    array(s.layout, ids.size, ids.size);
    unique(s.layout, p => p?.id);
    for (const point of s.layout) {
      fields(point, 'id x y');
      check(ids.has(point.id));
      decimal(point.x);
      decimal(point.y);
    }
  }
  return ids;
}

function checkView(view, structure) {
  fields(view, 'mode style rotation zoom labels');
  check((view.mode === '2d' && structure.layout !== null) || (view.mode === '3d' && structure.dimension === 3),
    'The saved view does not match the structure.');
  check(['ball', 'stick', 'space'].includes(view.style) && typeof view.labels === 'boolean');
  array(view.rotation, 4, 4);
  for (const n of view.rotation) decimal(n);
  check(Math.abs(Math.hypot(...view.rotation) - 1) < 0.001, 'The saved viewing angle is invalid.');
  decimal(view.zoom, 0.01, 100);
}

export function checkWorkspace(w) {
  check(w?.schemaVersion === 1, 'This workspace version is unsupported. Use a version 1 backup.');
  fields(w, 'schemaVersion id revision title createdAt updatedAt deletedAt structure source view selection measurements annotations notes attachments');
  text(w.id, 36);
  check(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(w.id));
  integer(w.revision, 0, Number.MAX_SAFE_INTEGER - 1);
  check(typeof w.title === 'string' && w.title.trim() && w.title.length <= 200,
    'Give the workspace a name of 1 to 200 characters.');
  date(w.createdAt);
  date(w.updatedAt);
  if (w.deletedAt !== null) date(w.deletedAt);
  const ids = checkStructure(w.structure);
  checkSource(w.source,w.structure);
  checkView(w.view, w.structure);
  const checkAtoms = (values, min, max = ids.size) => {
    array(values, max, min);
    unique(values);
    check(values.every(id => ids.has(id)), 'A selection, measurement or annotation references an unknown atom.');
  };
  checkAtoms(w.selection, 0);
  for (const kind of ['measurements', 'annotations']) {
    const isNote = kind === 'annotations';
    array(w[kind], limits[kind]);
    unique(w[kind], row => row?.id);
    for (const row of w[kind]) {
      fields(row, isNote ? 'id structureId atomIds text' : 'id structureId atomIds');
      text(row.id, 128);
      check(/^[A-Za-z0-9:._-]+$/.test(row.id));
      check(row.structureId === w.structure.id, 'A measurement or annotation belongs to another structure version.');
      if (isNote) {
        checkAtoms(row.atomIds, 1);
        text(row.text, 2000);
      } else {
        checkAtoms(row.atomIds, 2, 3);
        check(w.structure.dimension === 3, 'Physical measurements require a 3D structure with known units.');
      }
    }
  }
  check(typeof w.notes === 'string' && w.notes.length <= limits.notes, 'Keep workspace notes within 100,000 characters.');
  check(Array.isArray(w.attachments) && w.attachments.length > 0, 'The original MOL or SDF file is missing.');
  check(w.attachments.length <= limits.attachments, 'Keep up to 16 files including the original in a workspace.');
  const total = w.attachments.reduce((size, file, i) => size + checkAttachment(file, i === 0), 0);
  check(total <= limits.attachmentBytes, 'Keep all attachments including the original under 8 MiB per workspace.');
}

export function checkLegacy(snapshot) {
  fields(snapshot, 'id key raw');
  text(snapshot.id, 64);
  check(/^[a-f0-9]{64}$/.test(snapshot.id) && legacyKeys.includes(snapshot.key));
  text(snapshot.raw, 8 * MiB, true);
}

export function checkEnvelope(data) {
  check(data?.schemaVersion === 1, 'This backup version is unsupported. Choose a version 1 backup.');
  fields(data, 'kind schemaVersion workspaces favorites legacy');
  check(data.kind === 'ChemVaultWorkspace' || data.kind === 'ChemVaultBackup', 'Choose a ChemVault backup.');
  array(data.workspaces, limits.workspaces);
  array(data.favorites, limits.favorites);
  array(data.legacy, limits.legacy);
  if (data.kind === 'ChemVaultWorkspace') {
    check(data.workspaces.length === 1 && !data.favorites.length && !data.legacy.length);
  }
  for (const item of data.workspaces) checkWorkspace(item);
  for (const item of data.favorites) checkFavorite(item);
  for (const item of data.legacy) checkLegacy(item);
  unique(data.workspaces, row => row.id);
  unique(data.favorites, row => row.key);
  unique(data.legacy, row => row.id);
}

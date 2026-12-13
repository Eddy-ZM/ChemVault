export const LIMITS = Object.freeze({
  bytes: 2 * 1024 * 1024,
  records: 100,
  atoms: 500,
  bonds: 999,
  timeoutMs: 15_000,
});

// Only these messages may cross the worker boundary. Toolkit exceptions can
// include the input molecule or private file metadata.
export class StructureError extends Error {}

export function fileFormat(file) {
  if (!(file instanceof Blob) || typeof file.name !== 'string') {
    throw new StructureError('Choose a MOL or SDF file.');
  }
  const format = /\.(mol|sdf)$/i.exec(file.name)?.[1].toLowerCase();
  if (!format) throw new StructureError('Use a .mol or .sdf file in V2000 format.');
  if (!file.size) throw new StructureError('The structure file is empty.');
  if (file.size > LIMITS.bytes) throw new StructureError('Choose a structure file up to 2 MiB.');
  return format;
}

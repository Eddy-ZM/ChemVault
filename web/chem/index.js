import { workerURL } from '../worker-url.js';
import { LIMITS, StructureError, fileFormat } from './limits.js';

export { LIMITS };

/** @returns {Promise<{records: {title: string, index: number}[]}>} */
export async function parseFile(file, { signal } = {}) {
  return runWorker(file, null, signal);
}

/** @returns {Promise<import('./parse.js').Structure>} */
export async function readStructure(file, index = 0, { signal } = {}) {
  if (!Number.isInteger(index) || index < 0 || index >= LIMITS.records) {
    throw new StructureError('Select an available record in this file.');
  }
  return runWorker(file, index, signal);
}

function runWorker(file, index, signal) {
  signal?.throwIfAborted();
  fileFormat(file);
  return new Promise((resolve, reject) => {
    let worker;
    let timer;
    const finish = (error, result) => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', cancel);
      worker?.terminate();
      if (error) reject(error);
      else resolve(result);
    };
    const cancel = () => finish(new DOMException('Structure import cancelled.', 'AbortError'));
    const unavailable = () => finish(new StructureError('The structure reader could not start. Check the connection and retry.'));
    try {
      worker = new Worker(workerURL('chem'), { type: 'module' });
      signal?.addEventListener('abort', cancel, { once: true });
      timer = setTimeout(() => finish(new StructureError(
        'Structure reading took over 15 seconds. Try a smaller file or retry.',
      )), LIMITS.timeoutMs);
      worker.onerror = (event) => {
        event.preventDefault();
        unavailable();
      };
      worker.onmessageerror = unavailable;
      worker.onmessage = ({ data }) => {
        if (data?.error) finish(new StructureError(data.error));
        else if (data?.result) finish(null, data.result);
        else unavailable();
      };
      worker.postMessage({ file, index });
    } catch {
      unavailable();
    }
  });
}

// V1 is a viewer. Export the source CTAB, never the layout or a re-encoded
// toolkit structure, preserving charges, atom maps, isotopes and stereo flags.
export function exportStructure(structure, format) {
  if (format !== 'mol' && format !== 'sdf') {
    throw new StructureError('Choose MOL or SDF for the structure export.');
  }
  const text = structure?.[format];
  if (typeof text !== 'string' || !text) throw new StructureError('The original structure is unavailable.');
  return text;
}

/** Distance in ångströms for [A,B], or angle ABC in degrees for [A,B,C]. */
export function measure(structure, atomIds) {
  if (structure?.dimension !== 3 || structure.unit !== 'Å') {
    throw new StructureError('Measurements require 3D coordinates in ångströms.');
  }
  if (!Array.isArray(atomIds) || ![2, 3].includes(atomIds.length) || new Set(atomIds).size !== atomIds.length) {
    throw new StructureError('Select two different atoms for a distance or three for an angle.');
  }
  const [a, b, c] = atomIds.map((id) => {
    const atom = structure.atoms.find((candidate) => candidate.id === id);
    if (!atom || ![atom.x, atom.y, atom.z].every(Number.isFinite)) {
      throw new StructureError('An atom is missing from this structure. Select the atoms again.');
    }
    return atom;
  });
  const delta = (p) => [p.x - b.x, p.y - b.y, p.z - b.z];
  const u = delta(a);
  const length = Math.hypot(...u);
  if (!c) return length;
  const v = delta(c);
  if (!length || !Math.hypot(...v)) throw new StructureError('Overlapping atoms do not define an angle.');
  const dot = u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  const cross = Math.hypot(
    u[1] * v[2] - u[2] * v[1],
    u[2] * v[0] - u[0] * v[2],
    u[0] * v[1] - u[1] * v[0],
  );
  return Math.atan2(cross, dot) * 180 / Math.PI;
}

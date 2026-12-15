// Imported by the dedicated worker and static site generator only.
import { Molecule } from 'openchemlib';
import { LIMITS, StructureError } from './limits.js';

/**
 * @typedef {{id:string, element:string, x:number, y:number, z:number, charge:number, isotope:number}} Atom
 * @typedef {{a:string, b:string, order:number, stereo:number}} Bond
 * @typedef {{id:string, x:number, y:number}} LayoutPoint
 * @typedef {{
 *   id:string, title:string, dimension:2|3, unit:'Å'|null,
 *   atoms:Atom[], bonds:Bond[], layout:LayoutPoint[]|null,
 *   mol:string, sdf:string, recordIndex:number
 * }} Structure
 */

function check(condition, message) {
  if (!condition) throw new StructureError(message);
}

const encoder = new TextEncoder();

function splitRecords(text, format) {
  check(format === 'mol' || format === 'sdf', 'Choose a V2000 MOL or SDF file.');
  check(typeof text === 'string' && text.trim(), 'The structure file is empty.');
  check(text.length <= LIMITS.bytes && encoder.encode(text).byteLength <= LIMITS.bytes,
    'Choose a structure file up to 2 MiB.');
  check(!/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(text), 'The file contains unsupported control characters.');
  // Keep the first blank line: an empty title is a valid MOL header.
  const normalized = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const rows = [];
  let start = 0;
  for (const separator of normalized.matchAll(/^\$\$\$\$[ \t]*(?:\n|$)/gm)) {
    check(format === 'sdf', 'Save multiple records or property fields in an SDF file.');
    check(rows.length < LIMITS.records, 'Split this file into groups of at most 100 records.');
    const record = normalized.slice(start, separator.index);
    check(record.trim(), 'The SDF contains an empty record.');
    rows.push(record);
    start = separator.index + separator[0].length;
  }
  if (format === 'mol') return [normalized];
  check(rows.length && !normalized.slice(start).trim(), 'Each SDF record must end with a separate $$$$ line.');
  return rows;
}

function integer(field, message, emptyIsZero = false) {
  if (!field.trim() && emptyIsZero) return 0;
  check(/^\d+$/.test(field.trim()), message);
  return Number(field);
}

function coordinate(field) {
  const s = field.trim();
  check(/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(s), 'Missing or invalid atom coordinates.');
  return Number(s) || 0;
}

function readAtom(line, index) {
  const element = line.slice(31, 34).trim();
  check(line[30] === ' ' && /^[A-Z][a-z]?$/.test(element), 'Use fixed-width V2000 atom lines with element symbols.');
  const n = Molecule.getAtomicNoFromLabel(element);
  check(n > 0 && n <= 118 && Molecule.cAtomLabel[n] === element, 'Query atoms and unknown elements are unsupported.');
  const massDelta = line.slice(34, 36).trim();
  check(!massDelta || /^-?[0-4]$/.test(massDelta) && Number(massDelta) >= -3, 'Invalid atom mass difference.');
  const code = integer(line.slice(36, 39), 'Invalid charge code.', true);
  const parity = integer(line.slice(39, 42), 'Invalid atom parity.', true);
  check(code <= 7 && parity <= 3, 'Invalid charge or atom parity code.');
  return {
    id: 'a' + (index + 1), element,
    x: coordinate(line.slice(0, 10)), y: coordinate(line.slice(10, 20)), z: coordinate(line.slice(20, 30)),
    charge: code ? 4 - code : 0, isotope: 0,
  };
}

function readBond(line, atoms, edges) {
  const a = integer(line.slice(0, 3), 'Invalid bond endpoint.');
  const b = integer(line.slice(3, 6), 'Invalid bond endpoint.');
  check(a && a <= atoms.length && b && b <= atoms.length && a !== b, 'A bond has an invalid atom reference.');
  const edge = edgeKey(a, b);
  check(!edges.has(edge), 'A pair of atoms has more than one bond record.');
  edges.add(edge);
  const order = integer(line.slice(6, 9), 'Missing bond order.');
  check(order >= 1 && order <= 4, 'Only single, double, triple and aromatic bonds are supported.');
  const stereo = integer(line.slice(9, 12), 'Invalid bond stereo code.', true);
  return { a: atoms[a - 1].id, b: atoms[b - 1].id, order, stereo };
}

// Some 2D PubChem records (e.g. CID 516875) project wedged Mn=O bonds.
// OpenChemLib reads those as single bonds and assumes a maximum valence of
// six. Recognize only a complete permanganate ion, independently of its
// counterion, title or CID. No stereocentre is specified by the three =O.
function permanganate(atoms, bonds, id) {
  const central = atoms[Number(id.slice(1)) - 1];
  if (central.element !== 'Mn' || central.charge !== 0) return false;
  const attached = bonds.filter(bond => bond.a === id || bond.b === id);
  if (attached.length !== 4 || attached.filter(b => b.order === 2).length !== 3) return false;
  return attached.every(({ a, b, order }) => {
    const terminal = a === id ? b : a;
    const oxygen = atoms[Number(terminal.slice(1)) - 1];
    return (order === 1 || order === 2) && oxygen.element === 'O' && oxygen.charge === order - 2 &&
      bonds.filter(edge => edge.a === terminal || edge.b === terminal).length === 1;
  });
}

const projectedDouble = ({ order, stereo }) => order === 2 && (stereo === 1 || stereo === 6);

function validationMol({ atoms, bonds, mol }) {
  if (!bonds.some(projectedDouble)) return mol;
  // Adjust only the toolkit input. Rendering, IDs, saves and exports use
  // the unmodified source coordinates, bond orders and projection codes.
  const lines = mol.split('\n');
  bonds.forEach((bond, i) => {
    if (!projectedDouble(bond)) return;
    const atom = 3 + Number(bond.a.slice(1));
    const edge = 4 + atoms.length + i;
    lines[atom] = lines[atom].slice(0, 48).padEnd(48) + '  7' + lines[atom].slice(51);
    lines[edge] = lines[edge].slice(0, 9) + '  0' + lines[edge].slice(12);
  });
  return lines.join('\n');
}

function edgeKey(a, b) {
  return Math.min(a, b) + ':' + Math.max(a, b);
}

function readProperties(lines, atoms) {
  const seen = new Set();
  let hasCharges = false;
  for (const line of lines) {
    const [m, kind, count, ...values] = line.trim().split(/\s+/, 20);
    check(m === 'M' && ['CHG', 'ISO', 'RAD'].includes(kind), 'Only V2000 charge, isotope and radical property lines are supported.');
    check(/^[1-8]$/.test(count) && values.length === Number(count) * 2, 'Invalid property entry count.');
    if (kind === 'CHG' && !hasCharges) {
      hasCharges = true;
      for (const atom of atoms) atom.charge = 0;
    }
    for (let i = 0; i < values.length; i += 2) {
      const ordinal = integer(values[i], 'Invalid property atom reference.');
      const atom = atoms[ordinal - 1];
      check(atom && !seen.has(kind + ordinal), 'Check the referenced atom and remove duplicate property entries.');
      seen.add(kind + ordinal);
      const field = values[i + 1];
      check(/^-?\d{1,3}$/.test(field), 'Invalid atom property value.');
      const value = Number(field);
      if (kind === 'CHG') {
        check(Math.abs(value) <= 15, 'Unsupported atom charge.');
        atom.charge = value;
      } else if (kind === 'ISO') {
        check(value > 0, 'Invalid isotope mass number.');
        atom.isotope = value;
      } else {
        check(value >= 1 && value <= 3, 'Unsupported radical code.');
      }
    }
  }
}

// Reject damaged fixed-width data before passing it to a permissive reader.
// No new bonds, bond orders or coordinates are inferred from atom distances.
function readRecord(record, index, format) {
  try {
    const lines = record.split('\n', 100001);
    check(lines.length <= 100000, 'Too many lines in this record.');
    check(lines.length >= 5 && /V2000\s*$/.test(lines[3]), 'Expected a three-line header and a V2000 counts line. V3000 is unsupported.');
    const atomCount = integer(lines[3].slice(0, 3), 'Invalid atom count.');
    const bondCount = integer(lines[3].slice(3, 6), 'Invalid bond count.');
    check(atomCount && atomCount <= LIMITS.atoms, 'Each record must have 1 to 500 atoms.');
    check(bondCount <= LIMITS.bonds, 'Each record can have up to 999 bonds.');
    const atomEnd = 4 + atomCount;
    const bondEnd = atomEnd + bondCount;
    const end = lines.findIndex((line, i) => i >= 4 && /^M  END[ \t]*$/.test(line));
    check(end >= bondEnd, 'The atom or bond block is incomplete, or M  END is missing.');
    const trailing = lines.slice(end + 1).join('\n').trim();
    if (trailing) {
      check(format === 'sdf' && /^>[ \t]*(?:(?:\d+[ \t]+)?<[^>\n]+>|DT?\d+)/.test(trailing),
        'Unexpected content after M  END. Save property fields in an SDF file.');
      check(!/^M  END[ \t]*$/m.test(trailing), 'Missing SDF separator between structures.');
    }
    const atoms = lines.slice(4, atomEnd).map(readAtom);
    const edges = new Set();
    const bonds = lines.slice(atomEnd, bondEnd).map((line) => readBond(line, atoms, edges));
    readProperties(lines.slice(bondEnd, end), atoms);
    const header = lines[1];
    const code = header.slice(20, 22);
    const dimension = code === '3D' || (code !== '2D' && /(?:^|\s)3D\s*$/.test(header)) ? 3 : 2;
    for (const bond of bonds) {
      const allowed = bond.order === 1 ? [0, 1, 4, 6] : bond.order === 2 ? [0, 3] : [0];
      check(allowed.includes(bond.stereo) ||
        (dimension === 2 && projectedDouble(bond) && permanganate(atoms, bonds, bond.a)),
      'Unsupported stereochemistry for this bond order.');
    }
    check(dimension === 3 || atoms.every((atom) => atom.z === 0),
      'Nonzero Z coordinates require a 3D header. Check the coordinate units and file dimension.');
    if (dimension === 3) {
      // CTfile 3D coordinates use Å. Never re-label a contradictory units
      // declaration in the comment line or a named SDF coordinate field.
      const unit = lines[2].match(/^\s*(?:(?:coords?|coordinates?|length)[ _-]*)?units?\s*[:=]\s*(.*)$/i)?.[1];
      const fields = trailing.matchAll(/^>[^\n]*<(?:(?:coords?|coordinates?|length)[ _-]*)units?>[^\n]*\n([^\n]*)/gim);
      for (const value of [unit, ...Array.from(fields, (match) => match[1])]) {
        check(value === undefined || /^(?:[aå]|[aå]ngstr[oö]ms?)$/i.test(value.trim().normalize()),
          'The coordinate units conflict with V2000. Convert the source coordinates to ångströms.');
      }
    }
    check(new Set(atoms.map(({ x, y, z }) => [x, y, z].join(','))).size === atoms.length,
      'Two or more atoms overlap. Supply distinct coordinates for every atom.');
    const mol = lines.slice(0, end + 1).join('\n') + '\n';
    const sdf = (format === 'sdf' ? record : mol) + '$$$$\n';
    check(encoder.encode(sdf).byteLength <= LIMITS.bytes, 'The complete exported SDF record would exceed 2 MiB.');
    const title = lines[0].trim().slice(0, 160) || 'Record ' + (index + 1);
    return { title, dimension, unit: dimension === 3 ? 'Å' : null, atoms, bonds, mol, sdf, recordIndex: index };
  } catch (error) {
    const reason = error instanceof StructureError ? error.message : 'Check this V2000 structure.';
    throw new StructureError('Record ' + (index + 1) + '. ' + reason);
  }
}

// OpenChemLib can reorder explicit hydrogens. Only use a complete bijection
// with identical elements and edges. The rendering ID is the original atom
// ordinal scoped to the content hash, never the toolkit's internal index.
function verifyMap(molecule, ordinals, { atoms, bonds }) {
  const n = molecule.getAllAtoms();
  check(n === atoms.length && ordinals.length === n && new Set(ordinals).size === n &&
    molecule.getAllBonds() === bonds.length, 'The toolkit could not preserve the atom and bond counts.');
  for (let i = 0; i < n; i++) {
    const atom = atoms[ordinals[i] - 1];
    check(atom && molecule.getAtomLabel(i) === atom.element && molecule.getAtomCharge(i) === atom.charge,
      'The atom identities or charges could not be mapped without changes.');
    const isotope = molecule.getAtomMass(i);
    check(!atom.isotope || atom.isotope === isotope, 'The isotope could not be mapped without changes.');
    atom.isotope = isotope;
  }
  const edges = new Set(bonds.map(({ a, b }) => edgeKey(Number(a.slice(1)), Number(b.slice(1)))));
  for (let i = 0; i < bonds.length; i++) {
    const a = ordinals[molecule.getBondAtom(0, i)];
    const b = ordinals[molecule.getBondAtom(1, i)];
    check(edges.delete(edgeKey(a, b)), 'The atom connectivity changed during parsing.');
  }
}

function makeLayout(record) {
  const { atoms, dimension } = record;
  let molecule;
  try {
    const parsed = Molecule.fromMolfileWithAtomMap(validationMol(record));
    molecule = parsed.molecule;
    const ordinals = new Array(atoms.length);
    parsed.map.forEach((index, i) => { ordinals[index] = i + 1; });
    verifyMap(molecule, ordinals, record);
    // Use the toolkit's element, charge and valence rules. The separate OCL
    // validate() also rejects isolated ions and some valid 3D projections.
    for (let i = 0; i < atoms.length; i++) {
      check(molecule.getOccupiedValence(i) <= molecule.getMaxValence(i),
        'A bond exceeds the supported atom valence. Check the bond orders and charges.');
    }
    // Temporary labels only. Keep original mapping numbers in the source CTAB.
    ordinals.forEach((ordinal, index) => molecule.setAtomMapNo(index, ordinal));
  } catch (error) {
    if (error instanceof StructureError) throw error;
    throw new StructureError('This record could not be read as a supported V2000 structure.');
  }
  if (dimension === 2) return atoms.map(({ id, x, y }) => ({ id, x, y }));
  try {
    molecule.inventCoordinates({ keepHydrogens: true, seed: 42 });
    const ordinals = Array.from({ length: molecule.getAllAtoms() }, (_, i) => molecule.getAtomMapNo(i));
    verifyMap(molecule, ordinals, record);
    const layout = new Array(atoms.length);
    for (const [i, ordinal] of ordinals.entries()) {
      const x = Number(molecule.getAtomX(i).toFixed(6));
      // OCL drawing coordinates point down. MOL drawing coordinates point up.
      const y = Number((-molecule.getAtomY(i)).toFixed(6));
      if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
      layout[ordinal - 1] = { id: atoms[ordinal - 1].id, x, y };
    }
    return new Set(layout.map(({ x, y }) => x + ',' + y)).size === atoms.length ? layout : null;
  } catch {
    // A valid original conformer can still be viewed, measured and exported.
    return null;
  }
}

export function listRecords(text, format = 'mol') {
  const records = splitRecords(text, format).map((row, index) => {
    const { title } = readRecord(row, index, format);
    return { title, index };
  });
  return { records };
}

/** @returns {Promise<Structure>} */
export async function parseStructure(text, index = 0, format = 'mol') {
  const rows = splitRecords(text, format);
  check(Number.isInteger(index) && index >= 0 && index < rows.length, 'Select an available record in this file.');
  const record = readRecord(rows[index], index, format);
  const layout = makeLayout(record);
  check(globalThis.crypto?.subtle, 'A secure connection or localhost is required to identify the structure.');
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(record.mol));
  const id = 'mol-' + Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  return { id, ...record, layout };
}

// This module runs in the import worker (and in Node for unit tests).
import { parseStructure } from '../chem/parse.js';
import { decodeAttachment } from './attachments.js';
import { crc32 } from './checksum.js';
import { snapshotId } from './legacy.js';
import { check, checkEnvelope, checkWorkspace, checkLibraryFile, VaultError } from './schema.js';

function equalRows(actual, expected) {
  return actual.length === expected.length &&
    expected.every((item, i) => Object.keys(item).every(key => actual[i][key] === item[key]));
}

async function verifyStructure(workspace) {
  const { structure, attachments: [original] } = workspace;
  const bytes=decodeAttachment(original);
  await checkLibraryFile(workspace.source,bytes);
  let parsed;
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    const format = original.name.split('.').pop().toLowerCase();
    parsed = await parseStructure(text, structure.recordIndex, format);
  } catch {
    throw new VaultError('The original structure in this backup could not be read. No records were imported.');
  }
  const values = ['id', 'title', 'dimension', 'unit', 'mol', 'sdf', 'recordIndex'];
  check(values.every(key => parsed[key] === structure[key])
    && equalRows(structure.atoms, parsed.atoms) && equalRows(structure.bonds, parsed.bonds),
  'The structure does not match the original file. No records were imported.');
  // Never trust imported drawing coordinates to identify atoms. Reconstruct
  // the mapped depiction from the original, preserving the physical geometry.
  workspace.structure = parsed;
  checkWorkspace(workspace);
}

export async function decodeBackup(file) {
  let data;
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
    data = JSON.parse(text);
  } catch {
    throw new VaultError('This backup is unreadable or incomplete. Choose another ChemVault backup.');
  }
  const checksum = data?.crc32;
  if (data && typeof data === 'object') delete data.crc32;
  checkEnvelope(data);
  check(checksum === crc32(new TextEncoder().encode(JSON.stringify(data))),
    'The backup checksum does not match. Choose an unchanged file. No records were imported.');
  for (const row of data.legacy) {
    check(await snapshotId(row.key, row.raw) === row.id, 'An older record is damaged. No records were imported.');
  }
  for (const workspace of data.workspaces) await verifyStructure(workspace);
  return data;
}

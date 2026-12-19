// SDF metadata travels with the file. It is a hint for re-editing, not an
// identity claim. The editor checks it against the connection table again.
export function suppliedSmiles(structure) {
  const field=/^>  <CHEMVAULT_SMILES>\n([^\s]{1,4096})\n\n\$\$\$\$\n?$/.exec(structure.sdf.slice(structure.mol.length));
  return field?.[1]||'';
}
export function displayMethod({source,structure}) {
  if (source.kind!=='import' || !suppliedSmiles(structure)) return source.method;
  const method=structure.mol.split('\n',3)[2];
  if (structure.dimension===2 && method==='OpenChemLib 2D diagram') return 'Generated drawing · 2D only';
  if (structure.dimension===3 && /^OpenChemLib( \/ MMFF94)? estimated conformer \(angstroms\)$/.test(method)) {
    return 'Local estimate · 3D coordinates (Å)';
  }
  return source.method;
}

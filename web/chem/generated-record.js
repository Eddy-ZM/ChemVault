// SDF metadata travels with the file. It is a hint for re-editing, not an
// identity claim. The editor checks it against the connection table again.
export function suppliedSmiles(structure) {
  const field=/^>  <CHEMVAULT_SMILES>\n([^\s]{1,4096})\n\n\$\$\$\$\n?$/.exec(structure.sdf.slice(structure.mol.length));
  return field?.[1]||'';
}
export function isGeneratedDrawing({source,structure}) {
  return source.kind==='import' && structure.dimension===2 &&
    structure.mol.split('\n',3)[2]==='OpenChemLib 2D diagram' && !!suppliedSmiles(structure);
}

export function drawingHint(limitation,mode='workbench') {
  if (!limitation?.reason) return '';
  if (!limitation.unknownStereo) return '2D only. '+limitation.reason+' Measurements require 3D coordinates.';
  const action=mode==='name'?'Choose Edit SMILES or Draw to specify the intended isomer.':
    mode==='smiles'?'Enter the intended isomer’s SMILES or define its stereochemistry in Draw.':
    mode==='draw'?'Define stereochemistry in the drawing or enter the intended isomer’s SMILES.':
    'Choose Edit stereochemistry to specify the intended isomer in a copy.';
  return '2D only. Stereochemistry is unspecified. '+action+' Measurements require 3D coordinates.';
}

export function isGeneratedEstimate({source,structure}) {
  return source.kind==='import' && structure.dimension===3 && !!suppliedSmiles(structure) &&
    /^OpenChemLib( \/ MMFF94)? estimated conformer \(angstroms\)$/.test(structure.mol.split('\n',3)[2]);
}

export function displayMethod(workspace) {
  if (isGeneratedDrawing(workspace)) return 'Generated drawing · 2D only';
  if (isGeneratedEstimate(workspace)) return 'Local estimate · 3D coordinates (Å)';
  return workspace.source.method;
}

// SDF metadata travels with the file. It is a hint for re-editing, not an
// identity claim. The editor checks it against the connection table again.
function fields(structure) {
  return /^>  <CHEMVAULT_SMILES>\n(\S{1,4096})\n\n(?:>  <CHEMVAULT_STEREO_PREVIEW>\n([^\n]{1,10000})\n\n)?\$\$\$\$\n?$/.exec(structure.sdf.slice(structure.mol.length));
}
export function suppliedSmiles(structure) {
  return fields(structure)?.[1]||'';
}
export function stereoPreview(structure) {
  const json=fields(structure)?.[2];
  if (structure.dimension!==3 || !json) return null;
  try {
    const {index,count,smiles,truncated,label}=JSON.parse(json);
    if (Number.isInteger(index) && Number.isInteger(count) && index>=0 && index<count && count<=16 &&
        typeof truncated==='boolean' && typeof smiles==='string' && /^\S{1,4096}$/.test(smiles) &&
        typeof label==='string' && /^(?:[RSEZ](?:, [RSEZ]){0,79})?$/.test(label)) {
      return {index,count,smiles,truncated,label};
    }
  } catch { /* Non-ChemVault records remain readable. */ }
  return null;
}
export function isGeneratedDrawing({source,structure}) {
  return source.kind==='import' && structure.dimension===2 &&
    structure.mol.split('\n',3)[2]==='OpenChemLib 2D diagram' && !!suppliedSmiles(structure);
}

export function drawingHint(limitation,mode='workbench') {
  if (limitation?.reason) return '2D only. '+limitation.reason+' Measurements require 3D coordinates.';
  if (!limitation?.unknownStereo) return '';
  return mode==='workbench'
    ? 'Stereochemistry is unspecified. Generate a 3D copy to explore a possible isomer.'
    : 'Stereochemistry is unspecified. Automatic 3D shows one possible isomer. You can also specify it in SMILES.';
}

export function isGeneratedEstimate({source,structure}) {
  return source.kind==='import' && structure.dimension===3 && !!suppliedSmiles(structure) &&
    /^OpenChemLib( \/ MMFF94)? estimated conformer \(angstroms\)$/.test(structure.mol.split('\n',3)[2]);
}

export function displayMethod(workspace) {
  if (isGeneratedDrawing(workspace)) return 'Generated drawing · 2D only';
  if (isGeneratedEstimate(workspace) && stereoPreview(workspace.structure)) return 'Local 3D estimate · assumed stereochemistry';
  if (isGeneratedEstimate(workspace)) return 'Local estimate · 3D coordinates (Å)';
  return workspace.source.method;
}

import { Molecule } from 'openchemlib';
import { generateStructure, GenerationError, previewSmiles } from '../chem/generate.js';
import { parseStructure } from '../chem/parse.js';
import { StructureError } from '../chem/limits.js';
import { workerAssetURL } from '../worker-url.js';

async function create({smiles,name,dimension,stereoIndex}) {
  const result=await generateStructure(smiles,{name,dimension,stereoIndex,resourceURL:workerAssetURL('create/resources.json')});
  const structure=await parseStructure(result.sdf,0,'sdf');
  let image='';
  // For previews use a chemical depiction with implicit heteroatom hydrogens
  // and stereobonds. The browser renders it as an image in an isolated context.
  if (structure.dimension===2) {
    try {
      const drawing=Molecule.fromMolfile(structure.mol);
      image=drawing.toSVG(420,260,'preview',{
        suppressChiralText:true,suppressESR:true,autoCrop:true,autoCropMargin:12
      });
    } catch { /* The validated structure still has its own planar layout. */ }
  }
  return {structure,smiles:result.smiles,formula:result.formula,warning:result.warning,
    stereo:result.stereo,limitation:result.limitation,image};
}

// Imported metadata is untrusted. Check the graph including stereo before
// putting editable text next to an existing molecule.
async function editable({mol,smiles,stereo}) {
  const source=Molecule.fromMolfile(mol);
  const input=smiles||source.toIsomericSmiles();
  const candidate=await generateStructure(input,{dimension:'2d'});
  let expected=Molecule.fromMolfile(candidate.sdf);
  if (stereo) {
    // A preview has a specified CTAB and deliberately unspecified source text.
    // Recompute the selected example before trusting either piece of metadata.
    const example=previewSmiles(input,stereo.index);
    if (!smiles || !source.is3D() || !example || example.index!==stereo.index || example.label!==stereo.label ||
        example.smiles!==stereo.smiles || example.count!==stereo.count || example.truncated!==stereo.truncated) {
      throw new StructureError('The example configuration does not match the original SMILES.');
    }
    expected=Molecule.fromSmiles(example.smiles);
  }
  if (expected.getIDCode()!==source.getIDCode()) {
    throw new StructureError('The editable text does not reproduce this structure. Open the original file or start a new molecule.');
  }
  const result={smiles:input,limitation:candidate.limitation};
  return stereo ? {...result,stereoIndex:stereo.index} : result;
}

self.onmessage=async ({data})=>{
  try {
    self.postMessage({result:await (data.mol ? editable(data) : create(data))});
  } catch (error) {
    self.postMessage({error:error instanceof StructureError || error instanceof GenerationError ?
      error.message : 'Cannot generate this structure. Check the atoms, bonds and ring closures.'});
  }
};

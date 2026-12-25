import { Molecule } from 'openchemlib';
import { generateStructure, GenerationError } from '../chem/generate.js';
import { parseStructure } from '../chem/parse.js';
import { StructureError } from '../chem/limits.js';

async function create({smiles,name,dimension}) {
  const result=await generateStructure(smiles,{name,dimension,resourceURL:'/v1/create/resources.json'});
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
  return {structure,smiles:result.smiles,formula:result.formula,warning:result.warning,limitation:result.limitation,image};
}

// Imported metadata is untrusted. Check the graph including stereo before
// putting editable text next to an existing molecule.
async function editable({mol,smiles}) {
  const source=Molecule.fromMolfile(mol);
  const input=smiles||source.toIsomericSmiles();
  const candidate=await generateStructure(input,{dimension:'2d'});
  if (Molecule.fromMolfile(candidate.sdf).getIDCode()!==source.getIDCode()) {
    throw new StructureError('The editable text does not reproduce this structure. Open the original file or start a new molecule.');
  }
  return {smiles:input,limitation:candidate.limitation};
}

self.onmessage=async ({data})=>{
  try {
    self.postMessage({result:await (data.mol ? editable(data) : create(data))});
  } catch (error) {
    self.postMessage({error:error instanceof StructureError || error instanceof GenerationError ?
      error.message : 'Cannot generate this structure. Check the atoms, bonds and ring closures.'});
  }
};

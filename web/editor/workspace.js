import { initialView } from '../view/geometry.js';
import { measure } from '../chem/index.js';
import { fetchData } from '../ui/common.js';
import { labelAtoms } from '../ui/html.js';
import { importMethod, checkLibraryFile } from '../vault/schema.js';
import { decodeAttachment } from '../vault/attachments.js';

export function fromStructure(title,structure,attachment,source) {
  const now=new Date().toISOString();
  return {
    schemaVersion:1,id:crypto.randomUUID(),revision:0,title,createdAt:now,updatedAt:now,deletedAt:null,
    source:source || {kind:'import',recordKey:'',entryKey:'',version:structure.id,
      method:importMethod(structure),links:[]},
    structure,attachments:[attachment],view:initialView(source?.recordKey,structure),
    selection:[],measurements:[],annotations:[],notes:'',
  };
}

export async function getModel(key, version, signal) {
  if (!/^compound:[a-z0-9-]+$/.test(key)) throw new Error('Select a molecule with a linked structure.');
  const model=await fetchData('/v1/models/'+key.slice(9)+'.json',signal);
  if (model?.source?.kind!=='library' || key!==model.source.recordKey || (version && version!==model.source.version)) {
    throw new Error('This structure version is unavailable. Reopen your saved copy or check the molecule record.');
  }
  await checkLibraryFile(model.source,decodeAttachment(model.attachment));
  return model;
}

export function fromModel(model,entryKey) {
  const {title,structure,source,attachment,guide}=model;
  const w=fromStructure(title,structure,attachment,structuredClone(source));
  w.source.links.unshift({label:title+' · Molecule record',url:model.url});
  if (entryKey) {
    if (entryKey!==guide?.key) throw new Error('This study guide does not reference the requested conformer.');
    w.title=guide.title;
    w.source.entryKey=entryKey;
    w.source.links.unshift({label:guide.title,url:guide.url});
    w.source.links.push(...guide.sources);
    w.annotations=guide.examples.map((row,i)=>({id:'guide-'+i,structureId:structure.id,...row}));
  }
  return w;
}

export function linkAtoms(workspace, text) {
  const item={id:crypto.randomUUID(),structureId:workspace.structure.id,atomIds:[...workspace.selection]};
  if (!item.atomIds.length) throw new Error('Select one or more atoms first.');
  if (text!==undefined) {
    if (!text.trim()) throw new Error('Enter a label for the selected atoms.');
    item.text=text.trim();
  } else {
    if (workspace.view.mode!=='3d') throw new Error('Switch to 3D to measure physical geometry.');
    measure(workspace.structure,item.atomIds);
  }
  return item;
}

export function measurementLabel(structure,item) {
  if (item.structureId!==structure.id) return 'Unavailable for this version';
  const value=measure(structure,item.atomIds);
  return labelAtoms(structure,item.atomIds)+' · '+(item.atomIds.length===2 ? value.toFixed(4)+' Å' : value.toFixed(3)+'°');
}

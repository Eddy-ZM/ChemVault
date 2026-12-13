import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { migrate } from '../catalog/migrate.mjs';
import { fromModel } from '../editor/workspace.js';
import { buildLibrary } from './library.mjs';
import { pathToFileURL } from 'node:url';

const target=new URL('structure-sources.json',import.meta.url);

// An append-only list of published V1 conformers. Old backups can be
// verified offline even when a record is subsequently revised.
export function verifyPins(models, append=false) {
  const pins=fs.existsSync(target)?JSON.parse(fs.readFileSync(target,'utf8')):{};
  let added=0;
  for (const model of models.values()) {
    const {source,structure,attachment,guide}=model;
    const references=[fromModel(model).source];
    if (guide) references.push(fromModel(model,guide.key).source);
    const evidence={
      mol:structure.id,
      file:createHash('sha256').update(attachment.base64,'base64').digest('hex'),
      references,
    };
    if (!pins[source.version] && append) {
      pins[source.version]=evidence;
      added++;
    } else if (JSON.stringify(pins[source.version])!==JSON.stringify(evidence)) {
      throw new Error('Unpinned or changed public structure '+source.recordKey+' '+source.version+
        '. Review the source and use a new version for a changed model.');
    }
  }
  if (added) fs.writeFileSync(target,JSON.stringify(pins,null,2)+'\n');
  console.log('Checked '+models.size+' source bindings, added '+added);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
  const records=JSON.parse(fs.readFileSync('data/public-record-index.json','utf8')).records;
  verifyPins((await buildLibrary(migrate(records).records)).models,process.argv.includes('--add'));
}

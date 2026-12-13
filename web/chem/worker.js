import { fileFormat, StructureError } from './limits.js';
import { listRecords, parseStructure } from './parse.js';

self.onmessage = async ({ data: { file, index } }) => {
  try {
    const format = fileFormat(file);
    const bytes = await file.arrayBuffer();
    let text;
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
      throw new StructureError('The file is not UTF-8 text. Re-export it as a UTF-8 V2000 file.');
    }
    const result = index === null
      ? listRecords(text, format)
      : await parseStructure(text, index, format);
    self.postMessage({ result });
  } catch (error) {
    self.postMessage({
      error: error instanceof StructureError ? error.message : 'Could not read this structure. Check the file and retry.',
    });
  }
};

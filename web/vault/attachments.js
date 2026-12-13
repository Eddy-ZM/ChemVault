import { check, checkAttachment, limits, VaultError } from './schema.js';

export async function encodeAttachment(file) {
  check(file && file.size <= limits.attachment, 'Choose an attachment no larger than 5 MiB.');
  let bytes;
  try {
    bytes = new Uint8Array(await file.arrayBuffer());
  } catch {
    throw new VaultError('This file could not be read. Choose the original file and retry.');
  }
  check(bytes.byteLength === file.size, 'The file changed during import. Select it again.');
  let base64 = '';
  // The chunk length is a multiple of three to avoid padding between chunks.
  for (let i = 0; i < bytes.length; i += 0x6000) {
    base64 += btoa(String.fromCharCode(...bytes.subarray(i, i + 0x6000)));
  }
  const item = { name: file.name, mime: file.type || '', base64 };
  checkAttachment(item);
  return item;
}

export function decodeAttachment(attachment) {
  const bytes = new Uint8Array(checkAttachment(attachment));
  const data = atob(attachment.base64);
  for (let i = 0; i < data.length; i++) bytes[i] = data.charCodeAt(i);
  return bytes;
}

import { version } from '../design/products.mjs';

// Only the unbundled source and standalone engine tests use the design version.
const revision=typeof __CV_BUILD__==='string' ? __CV_BUILD__ : version;

export function workerAssetURL(path) {
  return `/v1/${path}?v=${revision}`;
}

export function workerURL(kind) {
  return workerAssetURL(kind+'/worker.js');
}

import { version } from '../design/products.mjs';

// Each module worker imports chunks from the same release as the page.
// An unversioned URL can still serve a cached worker from an older release.
export function workerURL(kind) {
  return `/v1/${kind}/worker.js?v=${version}`;
}

import { exportVault } from './backup.js';
import { VaultError } from './schema.js';

self.onmessage = async ({ data: { action, file } }) => {
  try {
    if (action === 'export') {
      self.postMessage({ backup: await exportVault() });
      return;
    }
    const { decodeBackup } = await import('./decode.js');
    self.postMessage({ backup: await decodeBackup(file) });
  } catch (error) {
    const message = error instanceof VaultError ? error.message : 'The backup could not be read. Check the file and retry.';
    self.postMessage({ error: message });
  }
};

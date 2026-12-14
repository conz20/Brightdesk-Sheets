'use strict';

function createPrintingService({
  webContents,
  shell,
  platform = process.platform,
  adapterFactory,
  allowPrint = false
} = {}) {
  if (!webContents || typeof webContents.getPrintersAsync !== 'function') {
    throw new TypeError('Brightdesk Printing requires live Electron webContents with getPrintersAsync().');
  }
  if (adapterFactory !== undefined && typeof adapterFactory !== 'function') {
    throw new TypeError('adapterFactory must be a function when supplied.');
  }
  if (typeof allowPrint !== 'boolean') {
    throw new TypeError('allowPrint must be a boolean.');
  }

  let adapterPromise;

  async function getAdapter() {
    if (!adapterPromise) {
      adapterPromise = Promise.resolve().then(async () => {
        if (adapterFactory) return adapterFactory(webContents, { shell, platform });
        const { createElectronPrintAdapter } = await import('./vendor/brightdesk-printing/index.mjs');
        return createElectronPrintAdapter(webContents, { shell, platform });
      });
    }

    try {
      return await adapterPromise;
    } catch (error) {
      adapterPromise = undefined;
      throw error;
    }
  }

  const service = {
    async listPrinters() {
      const adapter = await getAdapter();
      return adapter.listPrinters();
    },
    async getPrinterCapabilities(systemName) {
      const adapter = await getAdapter();
      return adapter.getPrinterCapabilities(systemName);
    },
    async openPrinterSettings() {
      const adapter = await getAdapter();
      return adapter.openPrinterSettings();
    }
  };

  // Printing is opt-in and is enabled only for the dedicated worksheet window.
  if (allowPrint) {
    service.print = async request => {
      const adapter = await getAdapter();
      return adapter.print(request);
    };
  }

  return Object.freeze(service);
}

module.exports = { createPrintingService };

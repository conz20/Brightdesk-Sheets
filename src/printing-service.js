'use strict';

function createPrintingService({
  webContents,
  shell,
  platform = process.platform,
  adapterFactory
} = {}) {
  if (!webContents || typeof webContents.getPrintersAsync !== 'function') {
    throw new TypeError('Brightdesk Printing requires live Electron webContents with getPrintersAsync().');
  }
  if (adapterFactory !== undefined && typeof adapterFactory !== 'function') {
    throw new TypeError('adapterFactory must be a function when supplied.');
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

  // The application window is printed only while the renderer has prepared
  // and shown its dedicated worksheet-only print view. The app shell and live
  // grid are hidden by the local print stylesheet during this operation.
  return Object.freeze({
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
    },
    async print(request) {
      const adapter = await getAdapter();
      return adapter.print(request);
    }
  });
}

module.exports = { createPrintingService };

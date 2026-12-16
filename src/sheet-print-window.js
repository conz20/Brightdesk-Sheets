'use strict';

const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createSheetPrintHtml } = require('./sheet-print-document');

async function submitSheetPrint({
  BrowserWindow,
  createPrintingService,
  shell,
  platform,
  appWebContents,
  request,
  document,
  tempDirectory = os.tmpdir()
} = {}) {
  if (typeof BrowserWindow !== 'function') throw new TypeError('Electron BrowserWindow is required for worksheet printing.');
  if (typeof createPrintingService !== 'function') throw new TypeError('The Brightdesk Printing service factory is required.');
  const html = createSheetPrintHtml(document);
  const { normalizePrintRequest } = await import('./vendor/brightdesk-printing/src/validate-print-request.mjs');
  const safeRequest = normalizePrintRequest(request);
  const directory = await fs.mkdtemp(path.join(tempDirectory, 'brightdesk-sheet-print-'));
  const filePath = path.join(directory, 'worksheet.html');
  let printWindow;

  try {
    await fs.writeFile(filePath, html, { encoding: 'utf8', flag: 'wx', mode: 0o600 });

    printWindow = new BrowserWindow({
      title: 'Brightdesk Sheets — Print',
      width: 1200,
      height: 900,
      show: false,
      autoHideMenuBar: true,
      backgroundColor: '#ffffff',
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        webSecurity: true
      }
    });

    if (!printWindow.webContents || printWindow.webContents === appWebContents) {
      throw new Error('Worksheet printing must use a dedicated print window.');
    }
    if (typeof printWindow.webContents.setWindowOpenHandler === 'function') {
      printWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    }
    await printWindow.loadFile(filePath);

    const service = createPrintingService({
      webContents: printWindow.webContents,
      shell,
      platform,
      allowPrint: true
    });
    return await service.print(safeRequest);
  } finally {
    try {
      if (printWindow && !(typeof printWindow.isDestroyed === 'function' && printWindow.isDestroyed())) {
        if (typeof printWindow.destroy === 'function') printWindow.destroy();
        else printWindow.close();
      }
    } finally {
      await fs.rm(directory, { recursive: true, force: true }).catch(error => {
        console.error('Could not remove the temporary Brightdesk worksheet print document.', error);
      });
    }
  }
}

module.exports = { submitSheetPrint };

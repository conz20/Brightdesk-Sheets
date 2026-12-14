# Brightdesk Sheets — shared Printing connection

**Status:** main-process OS-printer service bridge implemented on a draft branch. User-facing print controls, prepared page layout and print submission are not implemented yet.

## Upstream source pin

The local source under `src/vendor/brightdesk-printing/` is copied from:

- Repository: `conz20/Brightdesk-Printing`
- Commit: `ea52753202c59845daf777a54d3728045242be4e`
- Package: `@brightdesk/printing` version `0.1.0`
- Declared package licence: MIT
- Runtime package dependencies: none

`UPSTREAM.json` records the Git blob SHA for every vendored file. The package manifest declares MIT but the upstream repository has no standalone root `LICENSE` file; no separate third-party code or package dependency was added by this vendor import.

## Current connected operations

The Electron main process owns an instance of the shared `createElectronPrintAdapter` through `src/printing-service.js`. It exposes only these renderer operations:

- `listPrinters()`: enumerates configured OS queues using Electron's `webContents.getPrintersAsync()`.
- `getPrinterCapabilities(systemName)`: reads allowlisted, reported capability fields. Missing OS information returns `null`/unknown rather than being guessed.
- `openPrinterSettings()`: opens the platform's own printer settings after an explicit user action.

The service is created against the main window's `webContents` for OS queue enumeration. That does not make the application window a print document.

## Deliberate boundary

The product-facing service does **not** expose `adapter.print()`. Submitting the live main window would print application navigation and the visible grid viewport, not a faithful workbook. A later Sheets-owned print implementation must prepare a dedicated document view and define page setup, scaling, margins, page breaks, repeated row/column headings, selection/worksheet scope and accessibility before it can call the shared print adapter against that prepared view.

A successful shared adapter submission means only that the OS accepted the submission callback. It is not proof that paper physically printed.

Network discovery, DNS-SD helper execution and Windows WSD pairing are not exposed. This repository vendors the adapter modules, not the platform-specific compiled macOS/Windows helper binaries. The OS queue list remains useful without those discovery helpers.

## Security and runtime boundaries

- IPC is accepted only from the primary application window via the existing `senderIsMain` check.
- The renderer receives only three narrow methods; no Node.js, filesystem or shell access is added.
- Printer queue names remain opaque OS keys and are not rewritten before being passed back to the adapter.
- Printer setup is opened only when explicitly requested by the user.
- OS capabilities are best-effort; unreported options stay unknown.
- No driver is installed, no queue is silently created, and no background printer discovery is started.
- No third-party npm dependency, remote service, PDF conversion feature or GridCraft PDF writer is added.

## Remaining work before customer-facing printing

1. Design the Brightdesk Sheets print ribbon/preview using Brightdesk Design System components.
2. Build a Sheets-owned print document from workbook data, styles and selected print settings; do not print the application shell.
3. Connect the prepared document to the shared adapter's visible OS print dialog.
4. Add tests for workbook pagination, landscape/portrait, paper sizes, margins, scaling, page breaks, repeating headers, selected sheet/range and multi-sheet print.
5. Verify the prepared print view and the OS dialog on Windows, macOS and Linux. Keep queue submission and physical completion states distinct.
6. Separately review/build native discovery helpers only if local-network printer discovery and WSD pairing are required.

No print button, print preview, native print job or physical printing test is claimed by this bridge. It remains a draft integration and is not merged to `main`.

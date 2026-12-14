# Brightdesk Sheets — shared Printing connection

**Status:** first user-facing print workflow implemented on a draft branch. The Layout ribbon exposes paper size, orientation and margin presets; Print prepares the active worksheet in a separate print-only table and submits it through the shared adapter's visible operating-system print dialog. Cross-platform UI and printer acceptance are still required.

## Upstream source pin

The local source under `src/vendor/brightdesk-printing/` is copied from:

- Repository: `conz20/Brightdesk-Printing`
- Commit: `ea52753202c59845daf777a54d3728045242be4e`
- Package: `@brightdesk/printing` version `0.1.0`
- Declared package licence: MIT
- Runtime package dependencies: none

`UPSTREAM.json` records the Git blob SHA for every vendored file. The package manifest declares MIT but the upstream repository has no standalone root `LICENSE` file; no separate third-party code or package dependency was added by this vendor import.

## Current connected operations

The Electron main process owns an instance of the shared `createElectronPrintAdapter` through `src/printing-service.js`. It exposes these renderer operations through sender-checked IPC and the narrow preload bridge:

- `listPrinters()`: enumerates configured OS queues using Electron's `webContents.getPrintersAsync()`.
- `getPrinterCapabilities(systemName)`: reads allowlisted, reported capability fields. Missing OS information returns `null`/unknown rather than being guessed.
- `openPrinterSettings()`: opens the platform's own printer settings after an explicit user action.
- `printSheet(request)`: submits the prepared worksheet-only view using the shared adapter and its visible OS print dialog.

## Prepared worksheet view

The Sheets Layout ribbon now provides paper size (A4, US Letter or US Legal), portrait/landscape orientation and Normal, Narrow, Moderate or Wide margins. These settings are saved with the existing workbook's local `pageSettings` property.

When the user chooses **Print**, Sheets creates a temporary print-only table from the active worksheet. Cell values are read through the existing Brightdesk calculation and display-formatting helpers, so formulas print as their displayed results rather than formula source text. The active worksheet's current filtered row set is respected. Cell content is added with `textContent`, not HTML insertion. The print table carries Brightdesk cell emphasis, font, fill and text colours, repeats its column-heading row in pagination, and avoids splitting a row across pages where the OS print engine can honour CSS page-break rules.

The view is bounded to 250,000 requested print cells. When printing finishes or fails, the temporary DOM is hidden and cleared in a `finally` block. The live grid, ribbon, application navigation and other product controls are hidden by the local print stylesheet while the prepared table is printed.

The first workflow prints the **active worksheet** and the currently visible (filtered) rows. Selecting a print range, printing all worksheets together, custom column widths, scaling-to-fit, manual page breaks and a preview UI are not part of this first implementation. The live application window is never sent as an unprepared print document.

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

## Remaining work before complete customer-facing printing

1. Verify the actual print-only page layout and OS print dialog on Windows, macOS and Linux.
2. Add print preview, selection/range printing, print-all-worksheets, scaling-to-fit, explicit column sizing and manual page breaks if those workflows are approved.
3. Expand page settings and repeat-heading controls only after platform behaviour and usability tests.
4. Separately review/build native discovery helpers only if local-network printer discovery and WSD pairing are required.

The first active-worksheet print action is implemented on this branch, but native acceptance testing on all three operating systems and physical-printer compatibility remain outstanding. The branch is a draft integration and is not merged to `main`.

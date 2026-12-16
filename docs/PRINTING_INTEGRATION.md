# Brightdesk Sheets — shared Printing connection

**Status:** first user-facing print workflow implemented on a draft branch. The Layout ribbon exposes paper size, orientation and margin presets. Print creates a structured active-worksheet document and submits it through a separate, sandboxed print window and the visible operating-system print dialog. Native dialog behaviour still needs verification on Windows, macOS and Linux.

## Upstream source pin

The local source under `src/vendor/brightdesk-printing/` is copied from:

- Repository: `conz20/Brightdesk-Printing`
- Commit: `ea52753202c59845daf777a54d3728045242be4e`
- Package: `@brightdesk/printing` version `0.1.0`
- Declared package licence: MIT
- Runtime package dependencies: none

`UPSTREAM.json` records the Git blob SHA for every vendored file. The package manifest declares MIT but the upstream repository has no standalone root `LICENSE` file; no separate third-party code or package dependency was added by this vendor import.

## Current connected operations

The Electron main process owns the shared adapter for printer listing, capability queries and the explicit OS printer-settings action. Renderer requests pass through sender-checked IPC and the narrow preload bridge:

- `listPrinters()`: enumerates configured OS queues using Electron's `webContents.getPrintersAsync()`.
- `getPrinterCapabilities(systemName)`: reads allowlisted, reported capability fields. Missing OS information returns `null`/unknown rather than being guessed.
- `openPrinterSettings()`: opens the platform's own printer settings after an explicit user action.
- `printSheet({ request, document })`: submits a validated worksheet document through a new dedicated print window. The main application window is not passed to the print adapter.

## Prepared worksheet document

The Sheets Layout ribbon provides paper size (A4, US Letter or US Legal), portrait/landscape orientation and Normal, Narrow, Moderate or Wide margins. These settings are saved with the existing workbook's local `pageSettings` property. Electron's custom print margin values are in CSS pixels; the existing 48, 72, 96 and 144-pixel presets are retained.

When the user chooses **Print**, the renderer builds a structured data object from the active worksheet. Cell values are read through Brightdesk's existing calculation and display-formatting helpers, so formulas print as their displayed results rather than formula source text. The active worksheet's current filtered row set is respected. Each cell's text and limited formatting values are passed as data; arbitrary renderer HTML is not accepted.

The main process validates the document structure, row and column bounds, per-cell text length and the 250,000-cell print limit. It escapes worksheet text, allows only known font families and simple hexadecimal colour values, and generates a standalone HTML table with a restrictive Content Security Policy. The table repeats its column-heading row in pagination and avoids splitting rows where the OS print engine can honour CSS page-break rules.

The standalone HTML is written with exclusive creation into a unique local OS temporary directory. The file requests mode `0600` on POSIX systems; on Windows, Node's mode handling does not provide the same owner/group/other permission distinctions, so access follows the OS temporary-folder ACL. The document is loaded into a separate hidden, sandboxed Electron `BrowserWindow` and passed to the shared printing adapter through that window's own `webContents`. The primary Sheets window is never submitted to the printer. The temporary window is destroyed and its local temporary directory is removed in a `finally` cleanup path.

The first workflow prints the **active worksheet** and the currently visible (filtered) rows. Selecting a print range, printing all worksheets together, custom column widths, scaling-to-fit, manual page breaks and a preview UI are not part of this first implementation.

A successful shared adapter submission means only that the OS accepted the submission callback. It is not proof that paper physically printed. The behaviour of print-dialog cancellation and native window handling remains part of platform acceptance testing.

## Security and runtime boundaries

- IPC is accepted only from the primary application window via the existing `senderIsMain` check.
- The renderer receives only narrow printer and print methods; no Node.js, filesystem or shell access is added.
- The print window uses context isolation, sandboxing, disabled Node integration and web security.
- The generated HTML contains no script, remote resource, image, form or external navigation dependency.
- Worksheet text is HTML-escaped. CSS formatting is restricted to allowlisted font families, boolean emphasis and hexadecimal colours.
- Temporary print content stays on the local device and is removed after the print operation.
- Printer queue names remain opaque OS keys and are not rewritten before being passed back to the adapter.
- Printer setup is opened only when explicitly requested by the user.
- OS capabilities are best-effort; unreported options stay unknown.
- No driver is installed, no queue is silently created, and no background printer discovery is started.
- No third-party npm dependency, remote service, PDF conversion feature or GridCraft PDF writer is added.

## Remaining work before complete customer-facing printing

1. Verify the actual standalone print document and OS print dialog on Windows, macOS and Linux.
2. Test print-dialog cancellation and confirm temporary-window cleanup on each operating system.
3. Add print preview, selection/range printing, print-all-worksheets, scaling-to-fit, explicit column sizing and manual page breaks if those workflows are approved.
4. Expand page settings and repeat-heading controls only after platform behaviour and usability tests.
5. Separately review/build native discovery helpers only if local-network printer discovery and WSD pairing are required.

The active-worksheet print workflow is implemented on this branch, but native acceptance testing on all three operating systems and physical-printer compatibility remain outstanding. The branch is a draft integration and is not merged to `main`.

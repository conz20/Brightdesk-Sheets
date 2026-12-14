# Brightdesk Sheets — native calculation connection

**Status:** integration scaffold and JavaScript bridge committed on a draft branch. The native module is optional, is not included until staged for the target operating system, and is **disabled by default** until the formula-parity and multi-platform gates pass.

## Connection

1. Brightdesk Sheets serializes its normalized workbook into the version 1 Brightdesk calculation request.
2. The renderer calls the narrow preload API; it receives no Node.js access and no filesystem path.
3. Electron's main process validates the request size and forwards it to a separate utility process.
4. The main-process host independently enforces a 50 MiB UTF-8 limit on returned JSON before passing it to the calculation client. An oversized worker response fails closed, rejects pending work and terminates the worker. A response with the wrong message shape is rejected.
5. In an unpackaged development run only, the utility process loads `brightdesk_spreadsheet_native.node` from the repository's local `native` directory and calls `calculateWorkbook`. Packaged applications refuse to start the native engine.
6. The versioned response is decoded and compared cell-by-cell with the existing Brightdesk JavaScript calculator across every worksheet. Sheets only accepts the complete native result when every value matches exactly and no result cells are missing or unexpected; otherwise the entire native result is discarded and JavaScript remains authoritative.

The exact-parity guard is deliberately conservative: a single value difference, missing worksheet/cell, or additional spill cell rejects the whole native result. This permits safe experimental comparison without letting a calculation discrepancy silently change what is displayed. The utility process keeps Rust calculation work off Electron's UI/main thread. The native addon is not loaded into the renderer. Runtime activation in an unpackaged development run additionally requires setting `BRIGHTDESK_ENABLE_NATIVE_SPREADSHEET_ENGINE=1`. The host independently refuses startup whenever Electron reports `app.isPackaged === true`, so setting the environment variable cannot activate native calculation in an installed/customer build. The JavaScript formula engine remains authoritative in packaged applications.

## Staging the Engine addon

Use a Brightdesk-Engine checkout that contains the `brightdesk-spreadsheet-native` package and the pinned GridCraft submodule. On a build machine for the target platform:

```sh
BRIGHTDESK_ENGINE_DIR=/path/to/Brightdesk-Engine npm run native:stage:spreadsheet
```

Alternatively, stage a previously built target-platform addon:

```sh
BRIGHTDESK_SPREADSHEET_NATIVE_SOURCE=/path/to/brightdesk_spreadsheet_native.node npm run native:stage:spreadsheet
```

The file is copied to `native/brightdesk_spreadsheet_native.node` and is ignored by Git. Electron Builder can add it outside the ASAR archive for package-qualification work when the file exists, but the packaged runtime remains hard-disabled by the host gate. Build Windows, Linux and macOS binaries on matching build systems. A macOS universal package requires a universal/fat addon built for both architectures; this staging script does not create a universal binary.

## Compatibility fallbacks

The native calculation path is skipped for workbooks using Brightdesk named ranges or formula modules, and for formula results containing dynamic arrays because the current Sheets grid has not yet implemented spill-range rendering. Exact cell-by-cell parity is required before native values are eligible for display. A missing, incompatible, mismatched or failed native addon never disables the existing JavaScript calculation path.

XLSX import reads ExcelJS `workbook.properties.date1904` into `dateSystem`; the app passes it into the normalized Brightdesk workbook, local `.bdesk` save/reopen preserves it, app export includes it in the file payload, and XLSX export writes it back. The versioned calculation request carries either `excel_1900` or `excel_1904`. The ordinary XLSX file path restores date-only ISO values and date-time ISO timestamps as typed ExcelJS Date values, with date-time milliseconds preserved through import/export. The optional native calculation client deliberately keeps workbooks with a `datetime` style or canonical ISO date-time values on the Brightdesk JavaScript path until date-time serial parity is implemented. These file-service and app-level mappings are covered by exact code/test head `af23f139716263706b215643a03ddbd1e95b315f` in Sheets workflow #956 (`49228634421`; 452 tests: 450 passed, 0 failed, 2 skipped). The same run covers date-time XLSX import/export with millisecond preservation, native fallback for date-time workbooks, app/renderer/preload/main/worker wiring, all six aggregate formula requests, the experimental Excel–GridCraft XLSX peer bridge, fail-closed unsupported-workbook handling and bounded UTF-8 worker-response handling. The Formulas ribbon exposes COUNTA alongside SUM, AVERAGE, MIN, MAX and COUNT. Before creating a native request, the client also enforces the pilot limits of 512 formula cells, 65,536 combined UTF-16 formula-source units, 1,000,000 total referenced worksheet cells and 250,000 cells in any one formula range. The only formula syntax admitted is basic arithmetic plus SUM, AVERAGE, MIN, MAX, COUNT and COUNTA. Dynamic arrays, whole-row/whole-column references, names, structured references, lambdas and unsupported operators stay on the Brightdesk JavaScript path. XLSX parsing, file loading/saving, styles, tables, undo/redo, clipboard, charts, printing and worksheet UI remain owned by Brightdesk Sheets. The Rust calculation request is an in-memory snapshot only.

## Verification still required

- Run `npm test` on Node 26.14.0 and the full Sheets CI workflow.
- Build and smoke-test the Engine native addon on Windows, macOS (both architectures), and Linux.
- Stage the matching binary and verify packaged-resource loading on all three operating systems.
- Compare representative formula results against the current JavaScript engine, then expand the native-enabled formula set only after parity tests.
- Verify filtering, save/reopen, multi-sheet formulas, date handling and large-workbook responsiveness with the packaged addon.
- Keep the native-engine opt-in disabled in customer builds until representative formula parity and all platform checks are approved.
- Finish Engine dependency notices/licensing and the per-request calculation work-budget review before production use.

No native addon binary is committed, no product release is made, and no change is merged to `main` by this integration branch.


### Dependency audit note

The exact-head CI workflow passes `npm audit --audit-level=high`, but the npm audit report still contains 14 moderate-severity findings through the older `glob` dependency used by the Electron packaging and archive toolchain. The forced npm remediation proposes a breaking ExcelJS downgrade and is not acceptable. Do not claim a clean dependency audit; resolve this with a compatible, tested transitive dependency or backport update before release.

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

XLSX import reads ExcelJS `workbook.properties.date1904` into `dateSystem`; the app passes it into the normalized Brightdesk workbook, local `.bdesk` save/reopen preserves it, app export includes it in the file payload, and XLSX export writes it back. The versioned calculation request carries either `excel_1900` or `excel_1904`. The ordinary XLSX file path restores date-only ISO values and date-time ISO timestamps as typed ExcelJS Date values, with date-time milliseconds preserved through import/export. The optional native calculation client deliberately keeps workbooks with a `datetime` style or canonical ISO date-time values on the Brightdesk JavaScript path until date-time serial parity is implemented. These file-service and app-level mappings are covered by exact code/test head `5f9c330f1961da5b682fc27dcb1a1c5ab601a5b3` in Sheets workflow #974 (`49257927674`; 461 tests: 459 passed, 0 failed, 2 skipped). The same run covers date-time XLSX import/export with millisecond preservation, native fallback for date-time workbooks, blank local and cross-sheet references coercing to zero in arithmetic, apostrophe-marked numeric text coercing as a scalar locally and across worksheets, grouped thousands, percentages, currency, mixed fractions and parenthesized negatives in numeric text, numeric text remaining text in reference aggregates, direct quoted-text aggregate arguments, a quoted-range string ignored by the native reference-budget scanner, `#DIV/0!` propagation, `COUNT` ignoring error cells in reference ranges, `COUNTA` counting error cells as non-empty, preservation of the internal cycle fallback, app/renderer/preload/main/worker wiring, all six aggregate formula requests, the experimental Excel–GridCraft XLSX peer bridge, fail-closed unsupported-workbook handling and bounded UTF-8 worker-response handling. The Formulas ribbon exposes COUNTA alongside SUM, AVERAGE, MIN, MAX and COUNT. Before creating a native request, the client also enforces the pilot limits of 512 formula cells, 65,536 combined UTF-16 formula-source units, 1,000,000 total referenced worksheet cells and 250,000 cells in any one formula range. The only formula syntax admitted is basic arithmetic plus SUM, AVERAGE, MIN, MAX, COUNT and COUNTA. Dynamic arrays, whole-row/whole-column references, names, structured references, lambdas and unsupported operators stay on the Brightdesk JavaScript path. XLSX parsing, file loading/saving, styles, tables, undo/redo, clipboard, charts, printing and worksheet UI remain owned by Brightdesk Sheets. The Rust calculation request is an in-memory snapshot only.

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


## Excel-compatible aggregate error behavior

Brightdesk's JavaScript formula calculator now follows the same reference-array rules as the pinned GridCraft implementation and Excel: `COUNT` ignores error values inside a referenced range, `COUNTA` counts error values as non-empty, and `SUM`, `AVERAGE`, `MIN` and `MAX` propagate referenced error values. Division and modulo by zero return `#DIV/0!`. The regression tests cover a formula-generated division error, both counting functions and continued `SUM` error propagation; they also verify that the existing internal circular-reference fallback remains unchanged.

References: [Microsoft COUNT](https://support.microsoft.com/en-us/excel/functions/count-function), [Microsoft COUNTA](https://support.microsoft.com/en-us/excel/functions/counta-function), and the pinned [GridCraft aggregate implementation](https://github.com/storytold/gridcraft/blob/a13d6261ae6585032c7150415f3609950eda4cc7/crates/functions/src/stat/descriptive.rs#L320-L345).


## Blank and numeric-text compatibility

The Brightdesk JavaScript path now handles the tested Excel/GridCraft scalar and reference distinctions:

- A blank referenced cell is treated as zero in arithmetic, including a cross-sheet reference.
- Apostrophe-marked numeric text is coerced when used as a scalar arithmetic operand, but remains text in a referenced aggregate range: SUM and COUNT skip it while COUNTA counts it.
- Direct numeric-text arguments such as SUM("3") and AVERAGE("3") are coerced; COUNT("3") counts a numeric direct argument and COUNTA("") counts an explicitly supplied empty text argument.
- The native-client formula budget scanner masks quoted string literals before looking for cell or range references. A string such as "A1:XFD1048576" is not treated as a workbook range.

Sheets workflow #968 covers these behaviours. Equivalent Rust contract tests are committed in Brightdesk Engine PR #27, but remain unexecuted because GitHub has not assigned a runner to that workflow.


### Formatted numeric text

The formula layer now coerces common Excel numeric text forms when used as a scalar: grouped thousands (for example, 1,200), percentages (50%), currency ($5), mixed fractions (1 1/2), and parenthesized negatives (($5)). These conversions apply to direct quoted scalar arguments and to text cells used in arithmetic. When a cell is explicitly forced to text with a leading apostrophe, its value remains text in reference aggregates: SUM and COUNT skip it, while COUNTA counts it. This distinction is covered by Sheets workflow #974 and mirrored in Brightdesk Engine's Rust contract tests, which remain unexecuted while the Engine GitHub runner cannot be allocated.

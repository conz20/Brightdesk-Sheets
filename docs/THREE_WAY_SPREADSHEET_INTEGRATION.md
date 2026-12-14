# Brightdesk Sheets — three-way spreadsheet integration

**Status:** all three pairwise edges are implemented as experimental local workflows on this branch. The Sheets-side code and integration tests have passed exact-head CI; the native Rust Engine build remains unverified because its GitHub Actions runner cannot be allocated. Packaged native calculation remains disabled.
**Product owner:** Brightdesk Sheets.
**Calculation provider:** Brightdesk Engine, using selected GridCraft source.
**Compatibility target:** Microsoft Excel workbook and workflow compatibility.

## The three-way relationship

The three-way relationship must always be described and implemented in this exact order:

```text
       1. BRIGHTDESK SHEETS
         Main application
                ↕
       2. MICROSOFT EXCEL
    Primary design and compatibility
                ↕
          3. GRIDCRAFT
   Third-party spreadsheet technology
```

**1. Brightdesk Sheets — the main product.** It owns the customer-facing application, original identity, workbook schema, editing experience, local files, save/reopen behaviour and the final calculation results presented to the user.

**2. Microsoft Excel — the primary reference.** It defines the familiar spreadsheet experience and the compatibility target for workbook interchange, formulas, values, worksheets, formatting and expected workflows. The relationship is two-way through supported local XLSX import/export and shared compatibility tests.

**3. GridCraft — the calculation technology integration.** Selected GridCraft calculation/model crates run behind the Brightdesk Engine adapter. Sheets sends a bounded in-memory workbook snapshot and receives typed results. GridCraft remains implementation technology; Brightdesk Sheets owns the product, workbook, user interface and final result.

### The three two-way connections

1. **Brightdesk Sheets ↔ Microsoft Excel:** the existing local file service imports and exports supported XLSX workbooks, preserving the supported workbook structures, values, formulas, dates and formatting.
2. **Brightdesk Sheets ↔ GridCraft:** the Sheets client sends versioned workbook snapshots through the local Engine Node-API adapter and receives GridCraft calculation results. Brightdesk's JavaScript calculator independently checks every result; any mismatch rejects the complete native result.
3. **Microsoft Excel ↔ GridCraft:** an experimental XLSX byte-buffer adapter reads an Excel workbook with the existing local ExcelJS file support, maps its worksheets and formula inputs into the Brightdesk Engine contract, calls the selected GridCraft calculation implementation, and writes verified cached formula results back into a new XLSX byte buffer. Excel can then open that workbook. The bridge is integrated into Brightdesk Sheets' local file-open and XLSX-export paths; it does not require a running Excel process or an online service.

The three edges are separate integration paths, but they share Brightdesk's versioned workbook rules and formula-parity checks. The Excel–GridCraft bridge is a local file interchange route hosted by Brightdesk Sheets' main process, not a live API into Microsoft Excel. It does not call Microsoft's private calculation engine, COM automation, Microsoft Graph, Microsoft 365 or an online Office service.

The bridge deliberately uses ExcelJS, which is already an approved Brightdesk Sheets dependency, for XLSX parsing and writing. The upstream GridCraft `gridcraft-xlsx` crate is **not** added: its dependency closure includes Git-sourced `craft-*` packages that the Brightdesk Engine calculation dependency policy excludes. The Engine continues to receive only Brightdesk-owned in-memory calculation DTOs.

## Product and technology ownership

### Brightdesk Sheets owns
- the customer-facing application, original branding, interface, ribbon, menus, grid and keyboard interactions;
- the authoritative workbook schema, worksheet identity, stored cell inputs, formatting, tables, filters, selection and undo/redo;
- local project storage, file open/save, XLSX import/export and CSV exchange;
- validation, resource limits, error presentation and compatibility fallbacks;
- the final decision about which calculation operations are enabled.

### Microsoft Excel contributes a compatibility target
- familiar worksheet workflows and expected interaction patterns;
- XLSX workbook interchange and compatibility expectations;
- formula, value, date, number-format, table, worksheet and chart behaviour to test against;
- publicly documented specifications and feature behaviour.

Brightdesk must not require Microsoft 365, an Excel installation, an Office account, a remote Office service or private Microsoft code. Brightdesk uses its own implementation and assets.

### GridCraft contributes selected reusable technology
- selected calculation, formula, number-format and workbook-model source from the pinned upstream revision;
- functionality behind the Brightdesk Engine adapter, not GridCraft's standalone user interface;
- upstream licence and attribution obligations, retained with the imported source.

Do not adopt GridCraft's standalone app, UI framework, branding, updater, MCP/automation host, cloud features or packaging as Brightdesk product behaviour.

## Intended end-to-end workbook routes

### Brightdesk Sheets ↔ Excel
1. The user opens or exports a supported local XLSX workbook through Brightdesk's file dialogs and file service.
2. ExcelJS reads or writes the workbook package. Brightdesk Sheets maps supported sheets, cells, formulas, dates and formatting into its own workbook model.
3. Brightdesk Sheets remains responsible for the editable workbook, local persistence and user experience. Microsoft Excel is the compatibility target; an Excel installation or account is not required to run Brightdesk.

### Brightdesk Sheets ↔ GridCraft
1. The Sheets calculation client creates a versioned, serialisable workbook snapshot. It sends no file handles or filesystem paths.
2. The isolated Electron utility process forwards the request to Brightdesk Engine's local Node-API module.
3. Brightdesk Engine validates the request and calls the selected GridCraft calculation/model implementation.
4. GridCraft returns values through Brightdesk-owned DTOs. The renderer independently checks every cell against Brightdesk's JavaScript calculator before accepting the complete native result.

### Excel ↔ GridCraft
1. The local main process reads a user-selected or newly exported `.xlsx` file into a bounded byte buffer.
2. The Excel–GridCraft bridge uses ExcelJS to read the workbook and builds the same Brightdesk-owned versioned calculation request used by Sheets.
3. The request is sent to the same isolated Engine/Node-API calculation path, where GridCraft performs the supported calculations locally.
4. The bridge checks the complete GridCraft result against Brightdesk's JavaScript formula results. If anything differs, a cell is missing, an unsupported feature is present or the engine is unavailable, the bridge declines to rewrite the workbook.
5. When every check passes, the bridge places the verified values in the formula result fields and writes a new XLSX byte buffer with ExcelJS. It preserves the supported workbook content represented by ExcelJS; it does not claim to preserve unsupported Excel features.
6. The original file is not modified during open/inspection. On XLSX export, the existing Brightdesk export runs first and the verified GridCraft result is used only when the entire bridge succeeds.

## Version 1 calculation boundary

The first adapter is deliberately narrower than a complete Excel workbook engine:

- request API version: `1`;
- full-workbook snapshot with named worksheets and zero-based cell coordinates;
- Engine DTO supports `excel_1900` and `excel_1904` date-system values;
- maximum 256 worksheets, 250,000 input/result cells and 50 MiB request payload;
- maximum 32,767 UTF-16 code units per input cell;
- experimental pilot caps of 512 formula cells, 65,536 combined UTF-16 formula-source units, 1,000,000 total referenced worksheet cells and 250,000 cells in any one formula range, enforced by both Sheets and Engine before native recalculation;
- initial formula whitelist limited to arithmetic and SUM, AVERAGE, MIN, MAX, COUNT and COUNTA; whole-row/whole-column, dynamic-array, name, structured-reference, lambda and unsupported-operator formulas remain on the JavaScript path;
- typed scalar, error and array result DTOs;
- no filesystem, network, telemetry, remote processing, accounts, cloud sync or updater access.

The Sheets bridge preserves the workbook's Excel 1900 or 1904 date system through XLSX import, the normalized Brightdesk workbook, local `.bdesk` project storage, calculation requests and XLSX export. In the optional Excel–GridCraft peer pilot, only date-only Date cells are admitted: any non-midnight time component makes that optional route fall back before Engine dispatch so fractional-day time values cannot be truncated. Date-only ISO values are restored as typed Excel date cells; date-time values are stored as canonical UTC ISO timestamps with a dedicated `datetime` style, rendered with millisecond precision, and restored as typed ExcelJS Date cells on export. This normal XLSX import/export path preserves the workbook's 1900/1904 date system. The optional Excel–GridCraft peer pilot still declines non-midnight Date cells before Engine dispatch until shared date-time serial parity is covered. The exact-head Sheets workflow passed the XLSX date-system, 1904 date-cell round-trip and `.bdesk` save/reopen preservation tests. The experimental native path is limited to 512 formula cells, 65,536 combined UTF-16 formula-source units, 1,000,000 total referenced worksheet cells and 250,000 cells per formula range. Only the arithmetic and six current Brightdesk aggregate functions are admitted; larger or unsupported formulas stay on the JavaScript path. It also excludes workbooks with Brightdesk formula modules/named ranges or dynamic-array formulas. Dynamic arrays remain on the JavaScript path until Brightdesk has spill-range rendering and parity tests.

## Safety and rollout gates

The Sheets bridge now performs a cell-by-cell comparison of the complete native result against the existing Brightdesk JavaScript calculator across every worksheet. It rejects the entire native result if any value differs, a worksheet/cell is missing, or extra result cells appear. This prevents an experimental GridCraft result from silently changing displayed workbook values. Before any operation is considered production-ready, also maintain parity fixtures against Brightdesk and Excel-compatible expected behaviour across supported functions, cross-sheet references, dates, errors, recalculation, undo/redo and XLSX round trips.

The Electron host uses a separate utility process, a 50 MiB request-size limit, an independent 50 MiB UTF-8 result-JSON limit and a wall-clock timeout. An oversized worker result is rejected before client decoding, pending work is failed closed and the worker is terminated; a timeout also terminates the worker process. The native module is currently opt-in for unpackaged development only; packaged/customer builds refuse to activate it. No native binary is committed.

Before packaged activation, complete:
- exact selected-source and transitive dependency/licence review;
- Rust compile, unit and Node-API smoke tests on Linux, Windows and both macOS architectures;
- packaged offline smoke tests on all supported operating systems;
- formula/value/error/date parity against Brightdesk and Excel-compatible fixtures;
- XLSX open-calculate-export-reopen tests, including multi-sheet workbooks and supported formatting/tables;
- worker crash, timeout, malformed request, oversized request and fallback tests;
- approval of the feature-specific calculation scope.

## Current verified state

- The pinned GridCraft source snapshot and upstream licence/NOTICE records are present on Brightdesk Sheets `main`.
- The Excel–GridCraft XLSX byte-buffer bridge is implemented in `src/excel-gridcraft-bridge.js` and connected to the main-process `.xlsx` open/export paths. It uses the existing ExcelJS dependency and the Engine's in-memory calculation API; it does not add GridCraft's XLSX crate or its Git-sourced `craft-*` dependency closure.
- The Sheets-side native bridge, isolated host/worker, exact-parity gate, Excel 1900/1904 date handling, XLSX typed-date round trips and local `.bdesk` date-system save/reopen preservation are on the integration branch. The full app now forwards `dateSystem` from XLSX import into the normalized workbook and back into XLSX export. Regression checks also verify the client script loads before `app.js`, the preload and main-process IPC calls connect to the isolated host, and the worksheet display reads native values only after the exact-parity guard. The latest full workflow passed on exact PR code/test head `5f9c330f1961da5b682fc27dcb1a1c5ab601a5b3` in run #974 (`49257927674`): **461 tests, 459 passed, 0 failed and 2 skipped**; lockfile verification, clean dependency installation, licence verification, release preflight and the configured high-severity npm audit gate passed. This includes all three pairwise links, the experimental ExcelJS byte-buffer peer bridge, exact-parity fallback, Excel 1900/1904 date handling, date-time XLSX round-trip with millisecond preservation, native calculation fallback for date-time workbooks, bounded UTF-8 worker-response handling, formula allowlist and reference budgets, blank-cell arithmetic coercion, local and cross-sheet numeric-text scalar coercion, grouped thousands, percentages, currency, mixed fractions and parenthesized negative numeric text, aggregate range text rules, quoted-text-aware reference budgeting, Excel-compatible aggregate error handling, COUNTA ribbon coverage, app/renderer/IPC wiring and the fail-closed unsupported-workbook feature gate. Installer-build and release-publish jobs were skipped; no installer or release was produced.
- The npm audit report still lists **14 moderate-severity dependency findings** under the shared older `glob` dependency in the packaging/archive dependency tree. The configured `--audit-level=high` step passed, but this is not a clean audit. The suggested forced npm fix would downgrade ExcelJS to a breaking old release, so no forced downgrade or unverified override was applied. A compatible remediation remains open.
- The Brightdesk Engine spreadsheet DTO, GridCraft-backed implementation, formula whitelist, reference budgets and Node-API adapter are proposed separately in Brightdesk Engine PR #27. The Linux workflow is now pinned to Ubuntu 24.04, but its latest job still failed before runner allocation (`runner_id: 0`, no steps). No Rust compile, unit tests, formatting, Clippy or native addon smoke test is claimed.
- The Excel–GridCraft bridge and both Sheets pairwise bridges are implemented experimentally, with dedicated ExcelJS workbook, parity-fallback, file-action and unsupported-feature rejection tests. The Sheets-side tests are verified on the exact-head workflow above. The native calculation path is not production-approved and remains disabled in packaged builds; end-to-end GridCraft execution awaits a successful Rust Engine build and native addon smoke test.

Do not change these statuses to complete until the gates above have run and been recorded against exact commits.

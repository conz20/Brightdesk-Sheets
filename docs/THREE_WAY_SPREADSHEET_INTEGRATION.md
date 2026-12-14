# Brightdesk Sheets — three-way spreadsheet integration

**Status:** approved architecture; runtime implementation remains behind verification gates.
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

**3. GridCraft — the third integration.** Selected calculation/model technology is called through the Brightdesk Engine adapter. Sheets supplies a bounded workbook snapshot and receives typed results. GridCraft is an implementation source behind Brightdesk; it does not become the product or own the interface.

All three must work together. The shared workbook semantics let an Excel workbook imported into Brightdesk Sheets be calculated through the selected GridCraft implementation, returned to Sheets and exported again in an Excel-compatible format. The Excel–GridCraft relationship is coordinated by Brightdesk Sheets and Brightdesk Engine; it is not a direct call to Microsoft's private Excel calculation engine.

The third relationship is not a direct call from GridCraft into Microsoft's private Excel application or calculation engine. Brightdesk owns the neutral contract that allows compatible workbook behaviour to be tested and shared. Excel remains a compatibility target, not a runtime dependency.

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

## Intended end-to-end workbook route

1. The user opens an XLSX workbook in Brightdesk Sheets. Its local file service reads supported content and maps it into Brightdesk's workbook schema.
2. Brightdesk Sheets validates and normalizes that schema, preserving the active worksheet and supported cell inputs.
3. The Sheets calculation client creates a versioned, serialisable snapshot. It does not send file handles, filesystem paths or the mutable live workbook across the native boundary.
4. The isolated Electron utility process forwards the request to the separate local Node-API module in Brightdesk Engine.
5. Brightdesk Engine validates the request and calls the selected GridCraft calculation/model implementation.
6. GridCraft returns values through Brightdesk-owned DTOs. GridCraft types are not the long-term public product API.
7. Sheets validates the response and maps supported results into its display layer. Unsupported or unverified operations stay on the existing Brightdesk JavaScript calculation path.
8. The workbook remains owned and saved by Brightdesk Sheets. When requested, Sheets exports supported workbook content back to XLSX using its own file service.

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

The Sheets bridge preserves the workbook's Excel 1900 or 1904 date system through XLSX import, the normalized Brightdesk workbook, local `.bdesk` project storage, calculation requests and XLSX export. Date-formatted ISO values are restored as typed Excel date cells when exporting. The exact-head Sheets workflow passed the XLSX date-system, 1904 date-cell round-trip and `.bdesk` save/reopen preservation tests. The experimental native path is limited to 512 formula cells, 65,536 combined UTF-16 formula-source units, 1,000,000 total referenced worksheet cells and 250,000 cells per formula range. Only the arithmetic and six current Brightdesk aggregate functions are admitted; larger or unsupported formulas stay on the JavaScript path. It also excludes workbooks with Brightdesk formula modules/named ranges or dynamic-array formulas. Dynamic arrays remain on the JavaScript path until Brightdesk has spill-range rendering and parity tests.

## Safety and rollout gates

The Sheets bridge now performs a cell-by-cell comparison of the complete native result against the existing Brightdesk JavaScript calculator across every worksheet. It rejects the entire native result if any value differs, a worksheet/cell is missing, or extra result cells appear. This prevents an experimental GridCraft result from silently changing displayed workbook values. Before any operation is considered production-ready, also maintain parity fixtures against Brightdesk and Excel-compatible expected behaviour across supported functions, cross-sheet references, dates, errors, recalculation, undo/redo and XLSX round trips.

The Electron host uses a separate utility process, a request-size limit and a wall-clock timeout. A timeout terminates the worker process. The native module is currently opt-in for unpackaged development only; packaged/customer builds refuse to activate it. No native binary is committed.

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
- The Sheets-side native bridge, isolated host/worker, exact-parity gate, Excel 1900/1904 date handling, XLSX typed-date round trips and local `.bdesk` date-system save/reopen preservation are on the integration branch. The latest full workflow passed on exact PR head `3abec3d40bc98e65bcb082fabc4f251f672d9e7c`: **423 tests, 421 passed, 0 failed and 2 skipped**; lockfile verification, clean dependency install, licence verification, release preflight and the configured high-severity npm audit gate passed. This run includes the formula allowlist, whole-row/whole-column rejection, 1,000,000-reference budget, 250,000-cell per-range cap, positive checks for all six supported aggregate formulas and the Formulas-ribbon COUNTA command. Installer-build and release-publish jobs were skipped because they are manual opt-in actions.
- The npm audit report still lists **14 moderate-severity dependency findings** under the shared older `glob` dependency in the packaging/archive dependency tree. The configured `--audit-level=high` step passed, but this is not a clean audit. The suggested forced npm fix would downgrade ExcelJS to a breaking old release, so no forced downgrade or unverified override was applied. A compatible remediation remains open.
- The Brightdesk Engine spreadsheet DTO, GridCraft-backed implementation, formula whitelist, reference budgets and Node-API adapter are proposed separately in Brightdesk Engine PR #27. The Linux workflow is now pinned to Ubuntu 24.04, but its latest job still failed before runner allocation (`runner_id: 0`, no steps). No Rust compile, unit tests, formatting, Clippy or native addon smoke test is claimed.
- The native calculation path is not production-approved or enabled in packaged builds. A complete, verified three-way runtime connection has not yet been achieved.

Do not change these statuses to complete until the gates above have run and been recorded against exact commits.

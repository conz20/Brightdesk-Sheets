# Direct Microsoft Excel ↔ GridCraft workbook interchange

**Status:** experimental byte-buffer bridge implemented. Sheets-side bridge, fallback, unsupported-workbook guard, date-time preservation/fallback and bounded worker-response tests passed on exact PR code/test head `af23f139716263706b215643a03ddbd1e95b315f` (run #956, `49228634421`; 452 tests: 450 passed, 0 failed, 2 skipped). The native Rust Engine build remains unverified until GitHub can allocate its runner.
**Connection:** Microsoft Excel workbook files ↔ the selected GridCraft calculation engine.
**First file format:** local `.xlsx` workbooks only.

## What this connection does

This connection gives Excel workbook files a two-way route to the GridCraft calculation implementation:

- **Excel → GridCraft:** Excel saves an `.xlsx` workbook. Brightdesk Sheets' local main process reads the bytes with the existing ExcelJS dependency, maps supported worksheets and formula inputs into a Brightdesk-owned versioned request, and sends the request through the local Engine Node-API adapter to GridCraft.
- **GridCraft → Excel:** GridCraft returns typed calculated values. Brightdesk checks the complete result against its existing JavaScript calculator. When every cell matches, ExcelJS writes those verified values into the cached formula results of a new `.xlsx` byte buffer. Microsoft Excel can open the resulting workbook.

This is a **file-level two-way connection** hosted by Brightdesk Sheets' local main process as an XLSX interchange path, not a live API into the Microsoft Excel application. It does not use Microsoft's private calculation engine, Office COM automation, Microsoft Graph, Microsoft 365, an Excel account, cloud services or network processing.

The bridge is hosted by Brightdesk Sheets' local main process because that is where the approved file dialogs, byte access and Engine connection already exist. It is a separate pairwise connection from the Sheets user-interface calculation path; Brightdesk Sheets remains the host product and workbook authority.

## Implementation

The bridge is `src/excel-gridcraft-bridge.js` and is connected to two existing main-process paths:

- On `.xlsx` open, Brightdesk imports the workbook as usual, then sends a bounded copy of the source bytes through the bridge. A verified calculation response is returned to the renderer as data; the source workbook is not changed.
- On `.xlsx` export, Brightdesk writes its normal export first, then attempts the same bridge. The exported file is replaced with the bridge's rewritten bytes only when the entire GridCraft result passes validation and exact parity checks. A failure leaves the ordinary Brightdesk export available.

The bridge uses:
- ExcelJS, already present in Brightdesk Sheets, to parse and write `.xlsx` bytes;
- the existing `spreadsheet-engine-client.js` request/result schema and formula pilot limits;
- the existing isolated Electron utility process and local Brightdesk Engine Node-API adapter;
- the selected GridCraft calculation/model crates behind `brightdesk-spreadsheet-engine`;
- Brightdesk's JavaScript `calculateCell` implementation as the independent result oracle.

The adapter does not accept filesystem paths. Main-process code owns file selection and saving, and passes only a byte buffer to the bridge.

## Dependency boundary

The upstream GridCraft source also contains a `gridcraft-xlsx` crate with byte-based XLSX reader/writer functions. That crate is **not used or added to Brightdesk Engine**. Inspection of its manifest and pinned upstream lockfile showed that its dependency graph includes Git-sourced `craft-*` packages. Adding those dependencies would bypass Brightdesk Engine's deliberate rule that the selected calculation closure contain no Git-sourced Cargo packages.

Using Brightdesk Sheets' already-approved ExcelJS dependency keeps the bridge inside the current npm/Cargo dependency boundaries. GridCraft still performs the calculations; ExcelJS handles the file-format boundary. No new external runtime, network service or product dependency is introduced.

## Safety and compatibility behaviour

The bridge rejects workbooks that:
- are empty or exceed the 50 MiB input/output buffer limit;
- contain no worksheets, more than 256 worksheets, exceed Excel grid dimensions or exceed the bounded 250,000-cell workbook area;
- contain unsupported Excel cell value types or shared/unsupported formula structures;
- use formulas outside Brightdesk's current native pilot, including unsupported functions, dynamic arrays, names, whole-row/whole-column references, structured references and other unsupported syntax;
- produce a malformed, incomplete, oversized or mismatching GridCraft result.

The current formula pilot is limited to 512 formula cells, 65,536 combined UTF-16 formula-source units, 1,000,000 referenced worksheet cells and 250,000 cells in an individual formula range. It admits basic arithmetic and SUM, AVERAGE, MIN, MAX, COUNT and COUNTA only.

The whole GridCraft result must exactly match Brightdesk's JavaScript calculations across all worksheets. One different value, missing cell, unexpected cell, unsupported value or malformed response rejects the complete result. There is no partial acceptance and no source file rewrite when a check fails.

The bridge preserves the Excel 1900/1904 workbook date-system flag and keeps supported formula cells, cached results and ExcelJS-representable formatting. The first GridCraft peer pilot maps date-only cells. If an ExcelJS date value contains a non-midnight time component, the optional GridCraft interchange is declined before Engine dispatch; this avoids truncating fractional-day time values. The ordinary Brightdesk/Excel file path now preserves date-time values as canonical UTC ISO timestamps with a dedicated `datetime` style, displays milliseconds, and recreates typed ExcelJS Date values on XLSX export. Full date-time calculation interchange through GridCraft still requires its own explicit serial mapping and parity fixtures. Before rewriting the exported copy, it also rejects package parts and ExcelJS model features that this first round-trip proof cannot safely preserve, including charts/drawings, PivotTables, external links, embedded objects, images, defined names, tables, merged cells, data validation and conditional formatting. Such workbooks still open normally; only the optional GridCraft peer recalculation is skipped. Macro-enabled `.xlsm`, VBA execution, external links, embedded scripts and data connections are outside this first proof. Do not execute VBA or macros or follow external workbook/data connections. The bridge only handles `.xlsx` through its integration call sites.

## Regression coverage

`tests/excel-gridcraft-bridge.test.js` checks:
- two-sheet ExcelJS-generated `.xlsx` input sent through the calculation adapter;
- cross-sheet SUM and AVERAGE formula results written back as cached results;
- Excel 1904 date-system preservation and supported formatting;
- exact-parity rejection when GridCraft differs from Brightdesk;
- unsupported formula fallback without sending a calculation request;
- input byte limits and formula-error serialization.

`tests/excel-gridcraft-main-integration.test.js` checks the main-process open/export wiring and the renderer's second parity check before displaying returned calculations.

## Verification status

The implementation and regression tests are committed on the open [Brightdesk Sheets PR #88](https://github.com/conz20/Brightdesk-Sheets/pull/88). Their exact-head GitHub Actions result is pending. The matching [Brightdesk Engine PR #27](https://github.com/conz20/Brightdesk-Engine/pull/27) remains a draft calculation-only API; its Rust job has previously failed before runner assignment, so no Rust compile or test result is claimed.

Native calculation is disabled by default, opt-in only for unpackaged development, and hard-disabled in packaged/customer builds. Before packaged use, the full Brightdesk Sheets workflow and the Engine native addon must pass on Windows, macOS and Linux, with offline smoke tests, dependency/licence review and an approved deterministic calculation work budget.

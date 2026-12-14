# Direct Microsoft Excel ↔ GridCraft workbook interchange

**Status:** peer-link design established; pinned GridCraft XLSX source APIs verified by inspection; Brightdesk Engine runtime adapter not yet implemented.
**Connection:** Microsoft Excel ↔ GridCraft, independent of an active Brightdesk Sheets session.
**First file format:** local .xlsx packages.

## What this connection means

Microsoft Excel and GridCraft must each be able to exchange a real workbook with the other, in both directions:

- **Excel → GridCraft:** Excel saves an .xlsx workbook. A local Brightdesk Engine adapter passes the workbook bytes to GridCraft's XLSX reader, then the selected GridCraft calculation engine can process the supported workbook content.
- **GridCraft → Excel:** GridCraft produces an .xlsx workbook from its workbook model. Microsoft Excel opens that file and displays the supported workbook content and calculated results.

This is a direct peer-to-peer document connection. The workbook package moves between Excel and GridCraft without requiring Brightdesk Sheets to be running or to act as a live relay. Brightdesk Sheets has its own separate Excel connection and its own separate GridCraft connection.

It is a **file-level two-way connection**, not a live API call into the Microsoft Excel process. It does not use Microsoft's private calculation engine, Office COM automation, Microsoft Graph, Microsoft 365, a cloud service, or an Excel sign-in.

## Confirmed GridCraft source capability

The pinned upstream revision is storytold/gridcraft commit a13d6261ae6585032c7150415f3609950eda4cc7, preserved under vendor/gridcraft/.

Its gridcraft-xlsx crate exposes:

- read_xlsx(bytes: &[u8]) to read an XLSX-family package from bytes into a GridCraft Workbook plus a read report;
- write_xlsx(workbook: &Workbook) to serialize a GridCraft workbook to XLSX bytes.

The crate documentation says its entry points work on byte slices and do not access the filesystem. This makes it suitable for a local adapter boundary, subject to dependency, licensing, security and resource-budget review.

**Important implementation boundary:** the current Brightdesk Engine PR #27 calculation adapter depends on GridCraft calculation/model crates, not the gridcraft-xlsx crate. The direct Excel–GridCraft peer connection is therefore **specified, not yet runtime-wired**. Do not describe this edge as complete until the Engine adapter and its tests are implemented and pass.

## Intended local adapter

1. Receive an XLSX byte buffer from a local file-open or file-export operation.
2. Enforce compressed input-size limits before parsing. Keep GridCraft's decompressed-package and per-part limits as additional protections; do not treat those upstream limits as Brightdesk's entire resource budget.
3. Call GridCraft's XLSX reader and retain its read warnings. Unsupported or repaired workbook parts must be surfaced to the caller rather than silently described as preserved.
4. Validate worksheet, cell, formula and reference budgets before any calculation. The initial native formula pilot remains limited to the approved Brightdesk subset.
5. Recalculate only operations admitted by the Brightdesk Engine contract. Do not execute VBA, macros, external links, embedded scripts or data connections.
6. Call the GridCraft XLSX writer to create a new XLSX byte buffer. Do not overwrite the source workbook automatically.
7. Return the output file to the caller, which may open it in Microsoft Excel or in Brightdesk Sheets.

The adapter must use Brightdesk-owned request/result types at the Node-API boundary. GridCraft structs remain private implementation details.

## Scope for the first proof

The first proof is deliberately limited to ordinary .xlsx workbooks and the approved calculation pilot:

- multiple worksheets and cross-sheet references;
- text, numbers, booleans, blanks and supported formula results;
- the Excel 1900 and 1904 date systems;
- basic arithmetic and SUM, AVERAGE, MIN, MAX, COUNT and COUNTA;
- stable open → calculate → save → reopen behaviour;
- clear reporting of unsupported workbook features and import warnings.

Macro-enabled .xlsm, VBA execution, external links, data connections, unsupported dynamic arrays, unsupported formula families and unreviewed workbook parts stay outside the first proof. A file extension alone must never imply that these features are supported.

## Required implementation and acceptance checks

- Add gridcraft-xlsx only after reviewing its complete transitive dependency closure, lockfile changes, notices and licences.
- Add explicit bounded byte-buffer operations to the Brightdesk Engine API and Node-API addon.
- Add tests using ExcelJS-generated XLSX fixtures as the programmatic Excel-side producer/reader, and GridCraft's own XLSX reader/writer for the peer edge.
- Verify both directions: ExcelJS-authored XLSX → GridCraft read/calculate/write → ExcelJS reopen; and GridCraft-authored XLSX → ExcelJS reopen → export back to GridCraft.
- Compare formulas and calculated values against Brightdesk's supported JavaScript behaviour and Excel-compatible expected results. A passing ExcelJS test is not a substitute for final manual opening/saving checks in Microsoft Excel.
- Check date systems, number formats, styles, tables, worksheet names, formulas, errors, read warnings and unsupported-part preservation explicitly.
- Test malformed packages, oversized compressed files, decompression limits, excessive cells/formulas, invalid coordinates and worker timeouts.
- Complete native builds and offline smoke tests on Windows, macOS and Linux before any packaged activation.

## Product boundary

Brightdesk Sheets remains a first-class application with its own workbook model, user interface, local persistence, file handling, branding and safe fallback calculation. The direct Excel–GridCraft link adds another peer connection; it does not make Excel or GridCraft a required runtime service for Brightdesk Sheets.

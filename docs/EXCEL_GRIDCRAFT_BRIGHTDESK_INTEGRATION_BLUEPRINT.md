# Excel, GridCraft and Brightdesk Sheets integration blueprint

**Prepared:** 14 December 2026  
**Status:** Research and implementation specification only. This document does not claim that Excel or GridCraft is already connected to the running Brightdesk Sheets application.

## Product outcome

Build one independent product: **Brightdesk Sheets**. Microsoft Excel is the feature and interoperability reference; GridCraft is a source of reusable spreadsheet-engine code where the exact code and dependency licences permit reuse; Brightdesk owns the product, architecture, interface, storage, releases and customer experience.

These are not three applications linked at runtime. Excel is not a required dependency and GridCraft's standalone application is not embedded. Brightdesk Sheets must work independently and offline for ordinary workbook work.

## Non-negotiable identity and product boundaries

- Customer-facing product name, application ID, icons, artwork, menus, dialogs, settings, help and installer identity are Brightdesk.
- Remove GridCraft/ArtCraft product names, logos, marks, screenshots, branded art, product-specific UI identity and upstream updater/launcher assumptions from the Brightdesk product.
- Preserve reusable spreadsheet behaviour, algorithms, data models, tests, useful visual ideas, chart palettes, cell/table styles, colour schemes and formatting capabilities where licences and technical compatibility permit.
- Keep original Brightdesk colour direction and expand its palette thoughtfully. Do not flatten the interface into a dull monochrome design.
- Retain all legally required upstream copyright notices, licence texts, NOTICE files, third-party attributions and provenance. Legal attribution is not customer-facing product branding.
- Do not copy Microsoft proprietary source code, private components, icons, logos, fonts, templates, screenshots or exact branded artwork. Implement equivalent user-visible capabilities independently or use separately licensed open-source components.
- Do not introduce subscriptions, trials, billing, customer accounts, mandatory login, cloud sync, telemetry, advertising, analytics, crash reporting, remote AI, or customer workbook uploads.
- Preserve Brightdesk's Electron/Node product shell, current local workbook format and existing Rust/Node-API boundary. Do not replace the application with GridCraft's standalone egui app.
- Do not make Excel, Microsoft 365, GridCraft upstream services, MCP, agents, or a cloud service a runtime requirement.

## Research basis

### Microsoft Excel feature reference

Official Microsoft documentation and product updates reviewed on 14 December 2026:

- Excel help and learning: https://support.microsoft.com/en-us/excel/
- Excel specifications and limits: https://support.microsoft.com/en-us/excel/excel-specifications-and-limits
- Power Query overview: https://support.microsoft.com/en-us/excel/about-power-query-in-excel
- Power Query and Power Pivot: https://support.microsoft.com/en-us/excel/how-power-query-and-power-pivot-work-together
- Power Query / Power Pivot learning: https://support.microsoft.com/en-us/excel/learn-to-use-power-query-and-power-pivot-in-excel
- Excel business intelligence capabilities: https://support.microsoft.com/en-au/excel/bi-capabilities-in-excel-and-office-365
- Excel November 2026 update: https://techcommunity.microsoft.com/blog/excelblog/whats-new-in-excel-november-2026/4573867
- Excel December 2026 feature announcement: https://techcommunity.microsoft.com/blog/excelblog/a-more-powerful-excel-new-functions-and-copilot-capabilities/4573868

Microsoft documents Excel capabilities well beyond cell entry, formulas and charts. The following is a product capability map, not a claim that every item belongs in the first release.

### GridCraft source already imported

The existing import branch `integration/gridcraft-source-import-2026-12-12` contains a pinned GridCraft 0.20.0 source snapshot under `vendor/gridcraft/`, imported from upstream commit `a13d6261ae6585032c7150415f3609950eda4cc7`. The import notes record 964 upstream text files and the MIT/Apache-2.0 licence texts and attribution records. This is a source transfer, not a completed integration.

The current import branch has diverged from main (74 commits ahead and 20 behind at the last comparison). Do not merge it blindly. Reconcile against current main and review every selected crate and transitive dependency before using it in a product build.

The existing integration plan identifies candidate engine/model crates, but the complete upstream workspace is not a drop-in Brightdesk dependency. Some UI, file-format, desktop, web, updater and automation paths rely on Storytold-managed Git dependencies and upstream-specific hosts. Keep those out of the Brightdesk runtime unless a separate, explicit review approves a narrowly scoped dependency.

## Capability map: Excel research to Brightdesk implementation

| Area | Excel reference capability | Brightdesk target | Reuse / implementation direction |
|---|---|---|---|
| Workbook foundations | Multiple sheets, large grids, named ranges, workbook views, panes, zoom | Robust multi-sheet workbooks, freeze/split panes, named ranges, navigation, large-sheet performance | Preserve Brightdesk workbook schema; evaluate GridCraft model primitives behind an adapter |
| Editing and navigation | Ribbon, Name Box, formula bar, fill handle, Flash Fill, find/replace, paste special | Full keyboard-first editing, range operations, autofill, fill series, paste-special choices, find/replace | Keep Brightdesk UI and interaction design; reuse algorithms only after licence and behaviour review |
| Formula language | Broad function library, cross-sheet references, structured references, dynamic arrays, LET, LAMBDA, custom functions | Compatibility-focused formula parser/evaluator, dependency graph, recalculation, array spills, named formulas, custom functions | Evaluate GridCraft formula/core/functions/calc crates as candidates; compare against Excel fixtures |
| Calculation | Automatic/manual calculation, dependency tracking, iterative calculation, error diagnosis | Deterministic dependency graph, incremental recalc, circular-reference policy, clear error explanations | Use isolated engine adapter and parity tests; no silent replacement of stored workbook data |
| Formatting | Number/date/currency formats, themes, styles, conditional formatting, data bars, colour scales, icon sets | Rich cell styles, theme tokens, custom formats, conditional formatting and colourful presets | Preserve Brightdesk visual identity and GridCraft colour/style ideas; do not copy Excel assets |
| Tables and data entry | Structured tables, totals rows, table references, sort/filter, validation, dropdowns, duplicate removal | Named tables, structured references, validation lists, input constraints, filter/sort, deduplication | Reuse model logic where compatible; add round-trip fixtures |
| Charts and visuals | Standard and advanced charts, PivotCharts, sparklines, chart formatting, accessible labels | Broad chart types, chart editing, sparklines, colour palettes, accessible chart descriptions | Evaluate GridCraft chart/model code; implement Brightdesk-owned visual components |
| Analysis | PivotTables, slicers, timelines, What-If Analysis, Goal Seek, Solver, forecasting, Quick Analysis | Pivot tables/charts, interactive slicers, scenario analysis, goal seek/solver, forecast tools | Phase after calculation and data model; isolate optional solver dependencies and licences |
| Data import and shaping | Power Query connectors, transformations, merge/append, refresh, data model | Local CSV/TSV/JSON/XML and workbook import, repeatable local transformation steps, preview, refresh-on-demand | Build privacy-first local import pipeline; external connectors only by explicit future approval |
| Data model / BI | Relationships, Power Pivot, DAX measures, hierarchies, KPIs | Multi-table relationships, reusable measures, pivot analysis, KPI summaries | Separate analytical model from cell grid; evaluate DAX compatibility as a distinct project |
| Interoperability | XLSX, CSV, external data, formula and formatting compatibility | High-fidelity XLSX import/export, explicit loss reporting, CSV/TSV, robust date/style/formula preservation | Keep ExcelJS and current Brightdesk adapters while evaluating GridCraft xlsx separately; round-trip tests required |
| Printing and page layout | Print areas, page breaks, headers/footers, scaling, repeating titles, print preview | Print preview, page setup, margins, orientation, headers/footers, page breaks, local PDF/print output | Integrate with Brightdesk Printing; no dependency on upstream branded packaging |
| Collaboration and history | Comments, coauthoring, version history, show changes | Local comments/notes and recoverable local change history; optional explicit file exchange | Do not add cloud coauthoring, accounts, sync or telemetry; local-first boundary is mandatory |
| Accessibility and usability | Keyboard shortcuts, screen reader support, accessible charts, high contrast, error explanations | Full keyboard navigation, focus order, screen reader semantics, contrast themes, reduced motion, understandable formula errors | Brightdesk accessibility standard is the acceptance authority |
| Automation and extensibility | Office Scripts, VBA, add-ins, custom functions, task automation | Safe local extension API, documented custom functions, optional sandboxed scripting | No VBA execution or arbitrary remote code; design permissions and sandboxing first |
| AI assistance | Copilot formula help, data cleaning, analysis, charts, model building | Optional local deterministic helpers and user-controlled tools; no remote AI or workbook upload | Do not adopt Copilot services or cloud AI dependency |
| Security and reliability | Workbook protection, file validation, compatibility and recovery | Local file safety, formula/resource limits, corruption recovery, safe external-link handling, clear warnings | Treat workbooks as untrusted input; fuzz parsers and test resource limits |
| Performance | Large workbooks, multi-threaded calculation, memory-aware models | Virtualized grid, sparse storage, incremental calculation, worker isolation and benchmarks | Measure on Brightdesk hardware and realistic fixtures; never claim Excel-scale limits without evidence |

## Excel details not to overlook

In addition to the original user list, include these capabilities in the research backlog:

1. **Data validation and dropdown lists** — constrain entries, provide helpful input messages and reject invalid values.
2. **Conditional formatting** — formula rules, duplicate/unique highlighting, colour scales, data bars and icon-style indicators.
3. **Dynamic arrays** — spill ranges, array-aware functions and clear spill obstruction errors.
4. **Named ranges, LET and LAMBDA** — reusable formula names and custom formula functions.
5. **PivotTables, PivotCharts, slicers and timelines** — interactive summarisation rather than only static charts.
6. **Power Query-style data shaping** — inspectable steps for importing, cleaning, combining and refreshing data.
7. **Power Pivot-style data modelling** — relationships, measures, hierarchies and KPI calculations; DAX compatibility requires its own scope and tests.
8. **What-If Analysis** — scenarios, data tables, Goal Seek and Solver-style optimisation.
9. **Flash Fill, fill series and paste special** — editing productivity beyond basic copy/paste.
10. **Forecasting, statistical and financial functions** — with documented compatibility and precision tests.
11. **Workbook protection and safe external links** — protect sheets/ranges and make external data references visible and controllable.
12. **Comments, notes, accessibility and change history** — useful document workflows that are not just calculation features.
13. **Print/page layout** — print areas, page breaks, repeating rows, headers/footers and preview.
14. **Error diagnostics and formula auditing** — trace precedents/dependents, evaluate formulas and explain errors.
15. **Interoperability testing** — formulas, names, tables, validation, conditional formatting, charts, pivots, dates, merged cells, print settings and unsupported-feature warnings.
16. **Large workbook performance** — sparse storage, virtual scrolling, dependency scheduling, cancellation and memory limits.

## Proposed shared architecture

```text
Brightdesk Sheets Electron UI
  ├─ Brightdesk ribbon, grid, formula bar, tables and charts
  ├─ Brightdesk workbook model and local persistence
  ├─ Import/export adapters (XLSX, CSV, TSV, other approved local formats)
  └─ Versioned Brightdesk spreadsheet-engine bridge
       ├─ Formula parser and function registry
       ├─ Workbook/model adapter
       ├─ Dependency graph and calculation engine
       ├─ Formatting and number-format services
       ├─ Table, chart and pivot model services
       └─ Safe, bounded local command interface

GridCraft-derived code (only individually reviewed/licensed components)
  └─ Isolated behind Brightdesk-owned adapter contracts

Microsoft Excel
  └─ External compatibility reference and XLSX test target
```

The three sources do not call each other at runtime. Brightdesk-owned interfaces connect the selected engine components to the existing application. Excel interoperability is file-based and tested with representative fixtures.

### Bridge contract requirements

- Version every request/response schema.
- Use serialisable workbook snapshots and explicit deltas; do not let an engine crate own the persistent customer workbook.
- Keep all file access in Brightdesk-controlled adapters.
- Bound workbook dimensions, formula length, dependency depth, execution time and memory.
- Return typed formula errors and unsupported-feature/loss reports.
- Support cancellation and deterministic calculation results.
- Preserve undo/redo, save/reopen and existing local storage semantics.
- Keep the existing Node-API spelling/language bridge separate; do not overload it with spreadsheet operations.
- Do not introduce network calls, account services, telemetry, remote AI, cloud sync or automatic file upload.
- Keep a compatibility switch until parity tests pass; never silently switch existing workbooks to a different calculation path.

## Implementation sequence and gates

### Stage 1 — establish the safe baseline
- Reconcile the import branch with current main in a dedicated branch.
- Inventory all upstream identifiers, logos, product names, trademarks, assets, updater, automation and cloud/network surfaces.
- Produce a file-level licence/provenance inventory and selected-crate dependency closure.
- Keep the complete pinned source snapshot isolated; do not make it a product runtime dependency.
- Record current Brightdesk formula, file, table, formatting, storage, keyboard and release test baselines.

**Gate:** no source is merged into the product runtime until the identity, licence, dependency and security reviews pass.

### Stage 2 — Excel compatibility test corpus
- Build representative XLSX fixtures for common formulas, dates, number formats, named ranges, tables, filters, validation, conditional formatting, charts and unsupported objects.
- Open/save them in Brightdesk and verify round-trip behaviour using independent inspection and Excel-compatible expectations.
- Document unsupported features and data-loss warnings.

**Gate:** baseline corpus is reproducible and current Brightdesk functionality remains green.

### Stage 3 — calculation engine pilot
- Compare GridCraft core/formula/functions/model/calc candidate crates with Brightdesk's existing formula evaluator.
- Select only crates that pass licence, dependency, toolchain, security and test review.
- Build a Brightdesk-owned Rust adapter and versioned Node-API boundary.
- Add differential tests against Brightdesk's current evaluator and approved reference fixtures.

**Gate:** formula parity for the agreed subset, deterministic results, bounded resources and no regressions in existing workbooks.

### Stage 4 — expand capabilities in vertical slices
1. Formula coverage, named ranges, structured references and formula diagnostics.
2. Dependency graph and incremental recalculation, then dynamic arrays.
3. Number formats, cell styles, conditional formatting and validation.
4. Charts and sparklines.
5. PivotTables, slicers and analytical data model.
6. Local data import/transform workflows.
7. What-if tools, forecasting and advanced analysis.
8. Print/page layout and workbook auditing.
9. Accessibility and performance hardening across Windows, macOS and Linux.

Each slice requires tests, user-visible Brightdesk integration, documentation and updated feature status before the next begins.

### Stage 5 — ongoing compatibility maintenance
- Track official Excel feature changes as research input, not an automatic commitment.
- Review GridCraft upstream changes by exact commit and licence/dependency diff.
- Adopt improvements selectively; never auto-import upstream updates into Brightdesk.
- Run formula, XLSX round-trip, performance, accessibility, security and platform regression suites before releases.

## First implementation targets

The first practical engine candidates are the GridCraft core, formula, functions, numfmt, model and calc crates identified in the existing GridCraft integration plan. The GridCraft UI, standalone app, updater, MCP/agent/control services and full XLSX dependency closure are not part of the first pilot.

Keep the current Brightdesk XLSX adapter in place while the candidate engine is evaluated. GridCraft's XLSX crate has a wider dependency closure and must be assessed separately; do not replace ExcelJS just because the upstream crate exists.

## Definition of done

Brightdesk Sheets is ready to claim a capability only when:
- the feature is exposed through the Brightdesk UI and documented;
- it works offline and uses local files only;
- source provenance and all licences are recorded;
- relevant unit, integration, regression and file round-trip tests pass;
- accessibility and keyboard workflows are verified;
- performance and resource limits are measured;
- Windows, macOS and Linux compatibility is tested where applicable;
- no GridCraft/ArtCraft product identity or Microsoft proprietary assets appear;
- the README and feature status reflect the verified implementation.

**Current status:** research and blueprint added; no Excel source copied; no GridCraft runtime connection made; no claim of Excel feature parity. The next code task is Stage 1 reconciliation and selected-crate audit, followed by a small formula-engine proof of concept.

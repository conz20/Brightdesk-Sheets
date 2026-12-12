# Spreadsheet reference study and Brightdesk Sheets roadmap

**Status:** current clean-room research and a scoped product plan, reviewed 3 December 2026 against Brightdesk Sheets `main` and GridCraft upstream commit `79c31a6a9f2cf36597d733d7d826a1711de7391f`. It separates upstream claims, observed Brightdesk behaviour, proposed requirements and verified delivery. It does not claim parity or that planned features are implemented.

## Reference reviewed

- Project: [Storytold GridCraft](https://github.com/storytold/gridcraft)
- Repository snapshot: `main` at commit `79c31a6a9f2cf36597d733d7d826a1711de7391f`, committed 2 December 2026 at 10:00 UTC; 64 commits ahead of the previously reviewed `e605ad4e69817381e3ec61ad20247e520b4372e4` snapshot
- Current upstream workspace: GridCraft `0.20.0`, Rust edition `2024`, declared minimum Rust `1.95`
- Code licence: MIT OR Apache-2.0. Third-party assets and ArtCraft brand material have separate terms
- Six public product guides reviewed: [Overview](https://craft.wiki/apps/gridcraft/overview/), [Getting started](https://craft.wiki/apps/gridcraft/getting-started/), [Install and update](https://craft.wiki/apps/gridcraft/install-update/), [Workflows](https://craft.wiki/apps/gridcraft/workflows/), [AI agents](https://craft.wiki/apps/gridcraft/ai-agents/) and [Troubleshooting](https://craft.wiki/apps/gridcraft/troubleshooting/)
- Technical references: [README](https://github.com/storytold/gridcraft/blob/main/README.md), [roadmap](https://github.com/storytold/gridcraft/blob/main/ROADMAP.md), [Cargo workspace](https://github.com/storytold/gridcraft/blob/main/Cargo.toml), [architecture](https://github.com/storytold/gridcraft/blob/main/docs/architecture.md) and [attribution policy](https://github.com/storytold/gridcraft/blob/main/ATTRIBUTION.md).

The upstream repository and its documentation remain product and architecture references. A separate source-intake change now preserves a pinned GridCraft code snapshot under `vendor/gridcraft/` for engineering evaluation. That import does not connect the upstream code to the Brightdesk Sheets runtime or replace the Brightdesk workbook model, Electron shell, product UI, or release process. ArtCraft branding, screenshots, sample workbooks and artwork remain excluded.

This review uses upstream statements as reference claims, not as independent proof that every advertised feature is production-ready. GridCraft's own README labels it alpha and its roadmap has not been refreshed since 16 November 2026. The source snapshot imported separately into `vendor/gridcraft/` is pinned to commit `a13d6261ae6585032c7150415f3609950eda4cc7`; no ArtCraft trademark, upstream product screenshot, sample workbook or artwork was imported.

## Current upstream snapshot: what GridCraft says it offers

At commit `79c31a6a9f2cf36597d733d7d826a1711de7391f`, GridCraft describes a much broader desktop spreadsheet than the earlier November review. Its current README advertises:

- An engine-first Rust application with a ribbon, Name Box, formula bar, sheet tabs, fill handle, range selection and point-mode formula entry.
- A workbook and calculation model built around dependency tracking, incremental recalculation, dynamic arrays and spilling.
- More than 500 worksheet functions in its catalogue, including LET, LAMBDA and array helper functions. The upstream documentation distinguishes the catalogue from the number verified as working.
- Cell formatting, conditional formatting, structured tables, table references, sorting, AutoFilter, Flash Fill, validation, outlining and subtotals.
- Charts, sparklines, pictures, comments and pivot tables, with a field-list workflow.
- XLSX as its native format, plus CSV/TSV. Its README also describes partial data import for legacy XLS, XLSB and ODS.
- Page layout, print settings, page-break preview, printing and PDF export.
- A CLI, MCP server and JSON control channel for workbook operations.
- Desktop builds and a WebAssembly web build.

The README's screenshots and feature list are upstream descriptions, not independent Brightdesk acceptance evidence. GridCraft says XLSX is its native format and lists extensive round-trip support, but its roadmap still calls out unresolved real-world compatibility and the need to verify Excel interoperability.

## Upstream limitations and evidence quality

GridCraft explicitly labels itself **alpha**. Its roadmap's last review/update date is 15/16 November 2026, while the reviewed `main` head is from 2 December. GitHub's comparison shows 64 commits since the earlier reviewed snapshot; the changes include formula parsing and parameter handling, core arithmetic/value handling, calculation and table-engine work, additional tests, formula-argument UI and Polish formula localisation. This is evidence of active development, not independent proof of production readiness. The roadmap reports that:
- Its readiness and parity percentages are estimates, not measured product guarantees.
- Large workbooks remain a known problem; the roadmap mentions 100 MB files not opening.
- Legacy XLS import, chart fidelity, localisation and real-world XLSX compatibility remain unfinished or under verification.
- The project has not confirmed that its output opens in Excel without repair across a representative real-world workbook corpus.

The README's headline figure of 514 worksheet functions is a catalogue count and must not be interpreted as 514 fully verified functions. The roadmap reports a smaller count that it considers working. Treat all upstream feature counts and interoperability claims as research leads, not quality guarantees.

## Architecture and licence boundary

GridCraft's engine-first Cargo workspace is pure Rust and separates workbook/model, calculation, formula, file-format, chart, command, UI and MCP crates. Its Rust implementation and dependency choices are not a Brightdesk requirement. Brightdesk must retain its approved Electron/Node architecture and existing Rust integration only where the Brightdesk design already requires it.

The repository offers MIT or Apache-2.0 for its code. This does not grant rights to the ArtCraft name/logo or automatically relicense every third-party asset. Its attribution file explicitly says ArtCraft brand material is trademarked and outside the open-source code licence. Brightdesk must not use ArtCraft branding, copied screenshots, templates, sample files or fonts. No GridCraft runtime dependency or wholesale source adoption is justified by this comparison.

### Runtime and dependency boundary

The current native desktop manifest depends on the upstream `craft-update` component, and the stable startup path invokes GridCraft's own update check. The workspace also pins several application and framework crates to Storytold-managed Git revisions, including `craft-libs` and forks of `egui` and `winit`. These are upstream-owned integration and maintenance surfaces, not Brightdesk components. Do not include GridCraft's updater or add a GridCraft runtime dependency to Brightdesk; retain Brightdesk-controlled release delivery, dependency review and the existing Electron/Node/Rust boundary.

## Brightdesk Sheets: current verified baseline

The current [Brightdesk Sheets README](https://github.com/conz20/Brightdesk-Sheets/blob/main/README.md), `src/app.js`, `src/formula.js`, workbook helpers, file service and regression tests were checked on 2 December 2026 after the multi-worksheet foundation merged.

Current `main` provides:
- A versioned workbook with multiple named worksheets: add, switch, rename, reorder and delete, with a final-sheet guard and migration from older single-grid files.
- A Name Box and formula bar, rectangular Shift-click range selection, row/column additions and zoom.
- Bounded undo/redo; local multi-cell copy/cut/paste; Fill Down and Fill Right with a limited, tested relative A1 formula subset.
- Basic cell formatting: bold, italic, underline, safe text/fill colours, Number, Currency (AUD), Percentage and Date.
- Six supported aggregate functions (SUM, AVERAGE, MIN, MAX, COUNT and COUNTA), basic arithmetic and supported cross-worksheet references.
- Named structured tables, unique table/header names, Brightdesk green header/banded-row styling, rename/convert-to-range, and table range/overlap guards.
- Searchable per-column AutoFilter with multi-select and blank values, plus stable sorting with supported formula-reference remapping.
- Local multi-worksheet Brightdesk project storage and supported multi-worksheet XLSX import/export for cell styles, named tables and standard AutoFilter ranges. CSV remains single-sheet and does not preserve formatting/tables/filters.

Still not present on `main`: a dependency-graph/dynamic-array formula engine, broad advanced functions, data validation, conditional formatting, charts, sparklines, pivot tables, comments, workbook protection or a full spreadsheet print-layout workflow. Do not count a roadmap item or draft branch as a shipped capability.

**Current toolchain on `main`:** Node.js 26.14.0 LTS, Electron 45.6.0 and electron-builder 26.18.1. The 2 December toolchain update and the multi-worksheet feature both merged after exact-head checks. Preserve Brightdesk's Electron/Node stack and existing Rust integration; do not replace the product architecture with GridCraft's pure-Rust workspace.

## Proposed capability sequence

| Priority | Brightdesk capability | Acceptance evidence before calling it complete |
|---|---|---|
| P0 | Multi-worksheet workbook model, save/reopen and safe legacy single-sheet migration | **Implemented on main.** Current-main PR #63 passed workbook migration, model, persistence and file-service tests; exact run recorded below. Continue adding stress/corruption fixtures as workbook size grows. |
| P1 | Formula parser, references, core functions and clear formula errors | Parser/evaluator tests and deterministic reference cases |
| P1 | Range selection/editing, row/column operations, fill, copy/paste, sort and filters | Boundary, selection, clipboard and undo/redo tests against actual user workflows |
| P1 | Cell formatting, number/date formats and reusable styles | Display/edit separation and save/reopen tests |
| P2 | XLSX and CSV compatibility with explicit loss reporting | Real-world workbook corpus and round-trip comparison |
| P2 | Structured tables, table headers, multiple-sheet XLSX round trips and data validation | Table identity/header tests, malformed-range checks and real XLSX fixtures |
| P3 | Formula dependency graph and incremental recalculation | Recalculation correctness and performance benchmarks |
| P3 | Charts, conditional formatting, sparklines and print/PDF | Visual fixtures, data binding and export tests |
| P4 | Pivot tables, what-if analysis and advanced data import | Feature-specific correctness suites and documented limitations |
| P4 | Scripting/automation interface with safe local permissions | Contract tests, sandboxed file access and audit logs |

Priorities are proposed, not a promise that every feature will be included in the first release. Each increment must be sized against the existing code and the user's intended workflow.

## Brightdesk implementation principles

1. Keep the Brightdesk Sheets product repository as the source of truth.
2. Preserve JavaScript/Node/Electron and every existing language, including Rust. Do not replace the current stack to imitate the reference's pure-Rust architecture.
3. Keep workbook model, formula parsing/calculation, file adapters, commands/history and UI rendering separated behind tested interfaces where the current architecture permits.
4. Treat XLSX compatibility as a measurable exchange target. Test formulas, styles, charts, names, validation, dates, merged cells and unsupported content; never promise perfect Excel round-tripping without corpus evidence.
5. Keep workbooks local by default. Do not add a paid cloud dependency or make Brightdesk-AI a runtime requirement.
6. Use original Brightdesk interface composition, terminology, icons, sample data and visual assets. A familiar grid, formula bar and sheet tabs are conventional spreadsheet patterns; do not copy another product's branding, screenshots, artwork or exact screen composition.
7. Add or update tests before changing behaviour. Run focused tests and then the repository's complete test command using the exact Node.js runtime declared on current `main` (26.14.0).

## Licensing and attribution

GridCraft publishes its code under MIT OR Apache-2.0. The separate `vendor/gridcraft/` source-intake snapshot preserves the upstream licence texts, `NOTICE` and attribution records for the pinned commit. The roadmap itself contains authored analysis, not copied implementation code. Before any selected source is built into or distributed with a Brightdesk product, identify the exact files and transitive dependencies, choose and comply with the applicable licence, retain copyright and licence notices, update Brightdesk third-party notices, and review distribution obligations. Do not copy ArtCraft trademarks or brand assets; the upstream project explicitly separates those from its code licence.

## Research snapshot and links

The current reference version recorded in this document is commit `79c31a6a9f2cf36597d733d7d826a1711de7391f`; the previous snapshot was `e605ad4e69817381e3ec61ad20247e520b4372e4`. Re-check the upstream README, Cargo workspace and roadmap before any future implementation decision; upstream capabilities, dependencies and licence/asset terms can change independently of this document.

- [GridCraft repository](https://github.com/storytold/gridcraft)
- [GridCraft README](https://github.com/storytold/gridcraft/blob/main/README.md)
- [GridCraft roadmap](https://github.com/storytold/gridcraft/blob/main/ROADMAP.md)
- [GridCraft attribution policy](https://github.com/storytold/gridcraft/blob/main/ATTRIBUTION.md)
- [GridCraft licence files](https://github.com/storytold/gridcraft/tree/main)


## Detailed capability gap assessment

The following comparison turns the reference guides into a Brightdesk planning aid. It is not a promise to copy every GridCraft feature or to ship every item in the first release.

| Capability area | Reference behaviour | Brightdesk baseline at the reviewed source snapshot | Brightdesk direction |
|---|---|---|---|
| Workbook workspace | Ribbon, formula bar, Name Box, sheet tabs, tables, charts and pivot tables | Brightdesk ribbon, Name Box, formula bar, multi-worksheet tabs, grid and zoom controls | Continue improving the workbook title/save state, contextual ribbon and accessible status/navigation controls; do not add inactive command groups |
| Workbook and sheets | Multiple worksheets, workbook navigation and structured data | Versioned multi-worksheet model; active sheet, add/switch/rename/reorder/delete and safe legacy migration | Harden migration, large-workbook handling, corruption recovery and workbook-level limits through fixtures |
| Formula authoring | Function library, Insert Function, AutoSum, named ranges and formula tools | Basic arithmetic, six aggregate functions and supported cross-worksheet references; no function library or named ranges | Add a tested parser/function catalogue in useful increments; add function search/argument guidance only with implemented functions |
| Calculation | References, dependency tracking, incremental recalculation, dynamic arrays and spilling | Recursive cell evaluation; no verified dependency graph or dynamic-array engine in the audited baseline | Add explicit dependency tracking and deterministic recalculation; later add cross-sheet references, error propagation and dynamic arrays/spills |
| Function coverage | Hundreds of worksheet functions, including lookup, logical, text and dynamic-array examples | Six range functions plus arithmetic | Prioritise common logical, lookup, text, date/time, math and statistical functions. Publish a tested compatibility list; do not claim hundreds without coverage evidence |
| Cell presentation | Number formats, cell styles, borders and locale-aware input | Basic bold/italic/underline, safe text/fill colours and Number/Currency (AUD)/Percentage/Date formats | Extend only with a tested value/display separation, style persistence and XLSX round-trip fixtures |
| Conditional formatting | Data bars, colour scales and icon sets | Not verified in the documented baseline | Add rule-based conditional formatting with preview, clear priority and save/reopen tests |
| Tables and data | Structured tables, filter buttons, totals rows, sorting, validation, grouping and subtotals | Named structured tables with unique headers, Brightdesk banding, searchable column AutoFilter, stable sorting and row/column operations | Add range-aware validation, grouping, subtotals and further table workflows only after model and file-format tests are in place |
| Visual analysis | Charts, sparklines, pictures, shapes and pivot tables | Not verified in the documented baseline | Add locally stored chart objects linked to ranges, sparklines, pictures and accessible shapes; build pivot tables after table/range/calculation foundations |
| Review and protection | Comments, notes, spelling, accessibility and sheet/workbook protection | Shared spelling infrastructure exists; spreadsheet comments/notes and protection are not verified | Add cell comments/notes, local spelling, accessibility review and protected ranges/sheets/workbooks only with explicit security and recovery design |
| Page layout and output | Page Break Preview, print areas/titles, printing and PDF | CSV/XLSX exchange foundation; no complete spreadsheet print-layout experience verified | Add print preview, page size/orientation/margins, print areas/titles, repeating headers, page breaks and PDF output |
| File exchange | XLSX, CSV/TSV and other import/export paths with known limitations | Multi-worksheet XLSX with supported styles, named tables and AutoFilter; single-sheet CSV without workbook formatting | Grow a representative XLSX corpus, add explicit unsupported-content reporting and round-trip fixtures before expanding format claims |
| Automation | Command interface, CLI, MCP and assistants operating workbook commands | No verified customer-facing spreadsheet command protocol | Consider a local, permission-scoped command interface only after workbook commands and file boundaries are stable |
| Getting started | Blank workbook, samples, formula entry, tables, save and PDF sharing | Basic workbook entry and file actions | Provide original offline sample workbooks and a clear first-edit workflow |
| Installation and updates | Per-platform packages, checksums, updates and uninstall guidance | Brightdesk has its own approved installer/update process | Preserve Brightdesk packaging and explicit customer approval for update download/install; do not add a third-party launcher or updater |
| Troubleshooting | Startup, performance, display scaling, fonts, format limits, large files, printing, updates and logs | Product-specific support coverage is still developing | Document only real Brightdesk-supported behaviour and give actionable local diagnostics without uploading workbooks or logs |

## Brightdesk workbook visual direction

Use the reference's familiar spreadsheet information hierarchy while retaining Brightdesk's own identity, approved green accent, typography, iconography and shared design contract.

1. **Application frame:** Brightdesk Sheets identity, workbook name, save state and primary file actions.
2. **Ribbon:** labelled tabs and command groups. Contextual Table Design and Chart Design controls should appear only when their matching objects are selected and the commands are implemented.
3. **Name Box:** current cell or range address, with navigation to a typed cell reference or named range.
4. **Formula bar:** expandable editing surface; formula text remains distinct from the calculated cell display.
5. **Worksheet grid:** column letters, row numbers, selection border, fill handle, gridlines, result display and horizontal/vertical scrolling.
6. **Sheet strip:** named worksheet tabs, active-sheet indicator, add-sheet control and overflow navigation.
7. **Status bar:** ready/edit state, selection summary, zoom control and an accessible zoom percentage.

The reference examples include a quarterly-sales dashboard and household budget with formatted tables, filters, totals, conditional formatting, data bars, sparklines and charts. Brightdesk should build original, editable sample workbooks with its own data, palettes and composition. Do not embed or trace reference screenshots or artwork.

### Brightdesk visual and accessibility constraints

- Keep the approved Sheets green accent (`#27845C`) and shared Brightdesk design contract.
- Keep the original Brightdesk logo and Sheets SVG icon.
- Use shared Brightdesk typography, spacing, focus, border and reduced-motion standards.
- Keep the application desktop-only for Windows, macOS and Linux.
- Preserve keyboard navigation, readable contrast, accessible labels and reduced-motion behaviour.
- Do not introduce a mobile/tablet product surface as part of this reference exercise.

## Detailed interaction patterns

The reference guides describe several useful workflows. These are targets for staged implementation, not claims that the current product already supports them.

- **Point-mode formula entry:** while editing a formula, selecting or dragging across the grid inserts cell/range references. References should be distinguishable in the formula and grid.
- **Fill and edit:** a visible fill handle; Enter moves down, Tab moves right; F2 edits the active cell; Ctrl+D and Ctrl+R fill down/right; Ctrl+Z and Ctrl+Y undo/redo.
- **Formula tools:** Insert Function with argument assistance and a categorised library; AutoSum; Name Manager/Define Name; Trace Precedents/Dependents; Evaluate Formula; Show Formulas. Store formulas in canonical English syntax even when the interface is localised.
- **Cell formatting:** font, fill, borders, alignment, wrap text, merge/centre, currency/percentage/date formats, reusable Cell Styles, Format Painter and a Format Cells dialog.
- **Table interaction:** create a table, use header filter buttons and banded rows, optional header/total rows and named column references.
- **Charts:** selecting a chart outlines its source range; contextual Chart Design controls its type, rows/columns, elements and formatting.
- **Pivot tables:** explicit confirmation before replacing occupied cells; field-list areas for Filters, Columns, Rows and Values; refresh and report-layout choices.
- **Review and accessibility:** comments, notes, comment review, spelling, accessibility review, sheet/workbook protection and workbook statistics.
- **View:** Normal, Page Break Preview and Page Layout; visibility controls for formula bar, gridlines and headings; zoom, Zoom to Selection, Freeze Panes, multiple workbook windows and System/Light/Dark theme.
- **File and calculation options:** New/Open/Recent, workbook information, Save As, Print/Export and Options. Workbook-specific AutoSave and calculation modes should be added only where they fit Brightdesk's local file model and safe persistence contract.
- **Command discovery:** command search and an Automate palette can make a large ribbon discoverable. Commands must be named consistently and keyboard accessible.

## Sample workbooks and acceptance walkthroughs

Brightdesk should ship original, bundled sample workbooks that demonstrate real capabilities without an internet connection:

1. **Household Budget:** accounting/currency formats, planned versus actual values, overspend highlighting, a percentage-used colour scale and a comparison chart.
2. **Quarterly Sales Dashboard:** a formatted table with filter buttons and totals, conditional data bars and icon indicators, sparklines, a clustered column chart and a pie chart.
3. **Gradebook:** formula-driven averages and letter grades, with formula references visible and a clear Formulas ribbon example.

These must be editable workbooks, not decorative mock-ups. Automated fixtures should assert important cell values, formulas, styles and chart/table source ranges. A sample is ready only when the actual Brightdesk application opens it and displayed values agree with the test fixture.

## Keyboard and command expectations

Define a cross-platform shortcut map with Ctrl on Windows/Linux and the appropriate Command-key equivalent on macOS. The reference workflow includes new/open/save, Save As, bold/italic/underline, undo/redo, copy/cut/paste, find/replace, Go To, Format Cells, create table, toggle filters, fill down/right, show formulas, edit cell, recalculate and worksheet navigation.

Do not claim shortcut support until each shortcut is wired to the intended command and tested in the running desktop application. Ribbon access keys and command search should remain usable without a mouse.

## Local automation and workbook safety

GridCraft describes a command-driven interface that lets an assistant read/write cells, enter formulas, format ranges, create tables/charts, sort/filter and save workbooks. Brightdesk may use the interaction pattern without adopting GridCraft's runtime or provider choices.

Any future command interface must:
- Be local and deterministic, with narrow schemas and explicit workbook/range targets.
- Limit file access to user-selected workbooks and approved output locations.
- Require confirmation or provide reversible undo for destructive operations.
- Never expose arbitrary shell execution, unrestricted filesystem access, credentials or hidden network calls.
- Remain optional; ordinary spreadsheet work must remain fully usable without AI.
- Keep Brightdesk-AI as separate internal engineering tooling, not a required customer runtime service.
- Add no paid model, account, cloud workbook, telemetry, analytics, advertising or customer-document upload.

Distinguish Brightdesk's own future command/macro features from VBA. Never silently execute macros or scripts embedded in imported workbooks. Password protection and encrypted workbook support require separate design and security review; sheet protection is not file encryption. Preserve unsupported macro content only when the chosen file adapter can do so safely, otherwise explain the loss before saving over the original.

## Installation, file compatibility and support policy

Use Brightdesk's existing installer and update process. Do not add ArtCraft Launcher or a third-party runtime service.

For every import/export path, keep format/feature support documented, test malformed and large files, report unsupported content that is ignored or changed, and add round-trip fixtures for formulas, styles, dates, merged cells, names, validation, tables and charts as each feature is introduced.

Troubleshooting documentation should cover only real Brightdesk-supported behaviour. Do not imply that VBA, external-workbook links, password-protected workbook fidelity or unsupported legacy formats work unless tests prove it.

## Implementation stages and completion evidence

Use the existing staged capability sequence earlier in this document as the roadmap. For every stage:
- Add behaviour tests before implementation and run the focused test plus the repository's full test command.
- Include persistence, migration and save/reopen tests where workbook state changes.
- Add real UI and file-format fixtures for each supported workflow.
- Capture genuine screenshots from a running Brightdesk build for visual changes; design previews are not screenshots.
- Complete relevant keyboard, focus, contrast, accessibility and reduced-motion checks.
- Complete native platform acceptance before claiming Windows, macOS or Linux support for a new workflow.

A capability is **implemented** only when the real UI or supported command path works. It is **verified** only when its tests and relevant platform checks pass. It is **compatible** only for formats and behaviours covered by fixtures. A tab label, dependency, documentation entry, roadmap row or mock-up is not proof of functionality.

## Research links

- [GridCraft repository](https://github.com/storytold/gridcraft)
- [GridCraft README](https://github.com/storytold/gridcraft/blob/main/README.md)
- [GridCraft roadmap](https://github.com/storytold/gridcraft/blob/main/ROADMAP.md)
- [GridCraft overview](https://craft.wiki/apps/gridcraft/overview/)
- [GridCraft Getting started](https://craft.wiki/apps/gridcraft/getting-started/)
- [GridCraft Workflows](https://craft.wiki/apps/gridcraft/workflows/)
- [GridCraft AI agents](https://craft.wiki/apps/gridcraft/ai-agents/)
- [GridCraft Troubleshooting](https://craft.wiki/apps/gridcraft/troubleshooting/)
- [GridCraft code licence](https://github.com/storytold/gridcraft/tree/main)


## GridCraft upstream recheck — 3 December 2026

The source review was refreshed against GridCraft `main` at `79c31a6a9f2cf36597d733d7d826a1711de7391f` (2 December 2026, 10:00 UTC). This is 64 commits beyond the previous reference snapshot. The published `v0.20.0` release was published on 29 November 2026; its tag and the reviewed `main` head are not identical, so do not treat every current-main change as part of that published release.

The newer main-branch changes touch formula and calculation paths, core value/arithmetic handling, table operations, tests, formula-argument dialogs and Polish formula input/localisation. The README still labels GridCraft alpha, and its roadmap remains last reviewed/updated 15/16 November 2026. Its estimates remain upstream estimates; they are not Brightdesk test evidence.

The source-intake status has changed: the pinned GridCraft source tree is now preserved under `vendor/gridcraft/` for evaluation. The integration decision remains unchanged: no imported GridCraft crate, UI, updater, CLI, MCP host, browser app, sample data, ArtCraft branding or upstream runtime dependency is connected to the customer product. Brightdesk Sheets continues with its original UI, workbook model, Node/Electron host, local storage and Brightdesk-owned Rust integration.

## Brightdesk implementation and verification update — 2 December 2026

The multi-worksheet workbook foundation has now merged to Brightdesk-Sheets `main` in [PR #63](https://github.com/conz20/Brightdesk-Sheets/pull/63), merge commit `9ee46adb52edf74e4985eb90e421f28a8fee327b`. It adds the multi-sheet model and migration, worksheet tabs, cross-sheet references, basic formatting, range editing, local history/clipboard, structured tables, AutoFilter, stable sorting and supported multi-worksheet XLSX exchange.

Exact-head CI ran on `254fce79dafa84137daa37cfd078e622ba4a3df4` before merge:
- 373 tests: **371 passed, 0 failed, 2 skipped**
- Lockfile verification, clean dependency install and third-party licence verification: passed
- Release preflight: passed; Node.js 26.14.0 and all ten approved products were confirmed
- High-severity npm audit: **0 vulnerabilities**
- README freshness: passed
- Installer matrix and release-publish jobs: skipped because they remain manual opt-in actions

No installer or public release was produced by this feature merge. It is a development-baseline capability update, not 0.1.0 release acceptance. Visual review, native platform installer acceptance and broader real-world XLSX corpus coverage remain outstanding.

## GridCraft source intake and integration status — 12 December 2026

The source state has advanced since the 3 December research review:

- Brightdesk Sheets PR #79 imports the pinned Storytold GridCraft snapshot at upstream commit `a13d6261ae6585032c7150415f3609950eda4cc7` (GridCraft 0.20.0, snapshot dated 12 December 2026).
- The import preserves **964 upstream text/source files** under `vendor/gridcraft/`, including the Rust workspace, spreadsheet crates, native/CLI/web source, tests, developer tooling, manifests, lockfile, documentation and text-based packaging source. The PR adds Brightdesk-authored planning/provenance files separately.
- The upstream MIT and Apache-2.0 licence texts, `NOTICE`, attribution and asset provenance records are retained.
- ArtCraft trademark/brand files, upstream screenshots and documentation images, icon/artwork assets, the macOS disk-image background, upstream workflows and agent-specific instruction files are excluded.
- `vendor/gridcraft/README.md` and `docs/GRIDCRAFT_BRIGHTDESK_INTEGRATION_PLAN.md` make the separation explicit. The source snapshot is not connected to Brightdesk's Electron renderer, workbook model, local storage, file service or customer runtime.
- The integration plan selects a **seven-crate calculation/model pilot** (`core`, `formula`, `functions`, `numfmt`, `math`, `model`, `calc`) for a later compile-only and licence/dependency review in Brightdesk Engine. The full upstream workspace, its application UI, updater, CLI, MCP/control, browser app, PDF crate, packaging and Storytold Git dependencies are not approved as Brightdesk runtime features.
- The recorded Sheets PR #79 checks include **379 passed, 0 failed and 2 skipped** in the 381-test run; lock verification, dependency installation, licence verification, release preflight and the high-severity npm audit passed. The reported audit still had 14 moderate findings. Installer and release-publishing jobs were skipped.
- No GridCraft workspace build, Clippy run, Rust test run, Node-API integration, workbook parity test or customer-runtime integration is claimed complete. Production approval has not been granted.

The next engineering gate is a separately reviewed compile/test proof for the selected calculation/model crates in Brightdesk Engine, followed by bounded workbook-mapping and semantic-parity tests. Keep the existing Brightdesk calculation, workbook persistence and XLSX paths active until those gates pass. Do not merge this source-intake PR or enable an imported crate in a shipped application solely because the source files are present.

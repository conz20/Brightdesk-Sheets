# GridCraft source reuse and Brightdesk Sheets integration plan

## Purpose

Keep the complete, pinned GridCraft source snapshot available for engineering reference while selecting only the reusable spreadsheet-engine components for Brightdesk. This is a staged adoption plan, not a claim that imported GridCraft code is already running in Brightdesk Sheets.

The source snapshot remains isolated under `vendor/gridcraft/`. Brightdesk's existing Electron shell, workbook model, user data, local storage, file handling, release workflows and customer-facing branding remain the source of truth.

## Upstream source and licence

- Upstream: https://github.com/storytold/gridcraft
- Pinned revision: `a13d6261ae6585032c7150415f3609950eda4cc7`
- Upstream version: `0.20.0`
- Declared minimum Rust: `1.95`, edition `2024`
- Code licence: `MIT OR Apache-2.0`
- The imported snapshot contains 964 upstream text files. Brightdesk adds its own import notes and attribution records.
- The original MIT and Apache-2.0 licence texts, upstream `NOTICE` and attribution records are retained.

The upstream licence declaration is not a blanket licence for every asset or dependency mentioned by the repository. Keep all notices and check the exact source/data files and transitive dependencies selected for distribution.

## First candidate: calculation-only crate set

A first proof of compatibility should use only the Rust crates needed for workbook values, formula parsing, functions, number formats, workbook model and recalculation:

| Crate | Purpose | Direct Brightdesk dependency |
| --- | --- | --- |
| `gridcraft-core` | Cell addresses, values, errors and date serials | None beyond standard Rust libraries |
| `gridcraft-formula` | Formula lexer, parser, printer and reference adjustment | `gridcraft-core` |
| `gridcraft-functions` | Worksheet function implementations | `gridcraft-core` |
| `gridcraft-numfmt` | Excel number formats and display formatting | `gridcraft-core` |
| `gridcraft-math` | Equation layout and Office Math support | RaTeX 0.1.14 crates |
| `gridcraft-model` | Workbook, worksheet, cell, style, table and chart model | core, formula, math, serde, hashes |
| `gridcraft-calc` | Dependency graph, evaluation and recalculation | core, formula, functions, numfmt, model |

These seven crates are the smallest plausible calculation/model pilot from the inspected manifests. Confirm the complete transitive dependency graph, feature set, test fixtures and licence notices before copying them into a Brightdesk build. Do not import the full upstream Cargo workspace just to use this smaller group.

## Intended Brightdesk architecture

1. Keep the existing workbook file schema and local persistence owned by Brightdesk Sheets.
2. Build a new, separately reviewed spreadsheet-engine adapter in the shared Brightdesk Engine repository. Do not add GridCraft's app UI to the Sheets renderer.
3. The adapter should accept a versioned, serialisable workbook request, calculate a copied workbook snapshot, and return explicit results/errors. It must not take ownership of customer files or persistent state.
4. Keep the Node-API interface separate from the existing language/spelling interface. Use a versioned API and bounded input sizes.
5. Add a Brightdesk-owned mapping layer between the existing Sheets workbook model and the calculation engine. Do not replace or silently migrate stored local workbook documents.
6. Keep Brightdesk's Electron/Node product UI, original component styles, formulas bar, menus, branding and local file flow.
7. Enable the new calculation path only after parity tests show that supported current formulas, references, undo/redo, save/reopen and XLSX round trips are preserved.

## Compatibility and dependency risks found

The full upstream workspace is not a drop-in library:

- Root manifest: Rust edition 2024, version 0.20.0, minimum Rust 1.95.
- Several packages use a Git dependency on `https://github.com/storytold/craft-libs` at `842aedc3b7fdd1500d095ba4fd62a7b60e8b04da`. This includes support for file formats, printing, UI and automation.
- The workspace separately pins `craft-nightly` to `1f6c3a21f85ed96f8fd4ddd5a959d4e1edbedb24`.
- The workspace patches the egui family to a Storytold fork at `b9770908e0f304896f9658d239a7b29cf8af1564` and winit to `a517b3846ee8457d84ee4975110bfda6797c44dc`.
- `gridcraft-xlsx` has a broad dependency on `craft-cfb`, `craft-csv`, `craft-drawingml`, `craft-math`, `craft-ods`, `craft-offcrypto`, `craft-opc`, `craft-xls`, `craft-xml` and `craft-xlsx` from the craft-libs Git revision.
- `gridcraft-ui-egui` depends on `craft-ui`, `craft-behavior`, `craft-host`, `craft-keymap`, `craft-print`, `craft-theme`, `craft-window` and automation/control packages. It is coupled to GridCraft's host framework, not Brightdesk's Electron UI.
- `gridcraft-mcp`, `craft-control`, `craft-automation`, the desktop updater, nightly launcher, sandbox and upstream packaging are not needed for the first local calculation pilot and are excluded from Brightdesk runtime adoption.

The calculation-only group avoids the identified craft-libs Git dependencies in the inspected crate manifests, but still needs a fresh dependency graph and licence review. Do not infer that every transitive dependency or data fixture is automatically approved.

## Separate future phase: XLSX/file-format engine

The upstream `gridcraft-xlsx` crate is potentially useful for richer XLSX import/export and round-trip fidelity, but its dependency set is materially larger and is tied to the pinned craft-libs sources listed above. Keep it separate from the calculation-only pilot.

Before adopting it:
- inspect every exact craft-libs crate and its selected revision;
- confirm file-level licences and bundled format/data notices;
- assess ZIP/XML limits, malformed-file handling, encryption paths and resource exhaustion controls;
- preserve Brightdesk's own supported file-size and workbook-dimension limits;
- build import/export round-trip fixtures that match Brightdesk's own file formats;
- prove that customer files remain local and no MCP, automation, cloud or external service is required.

Until these checks pass, Brightdesk's existing XLSX import/export remains active and unchanged.

## Explicit exclusions

Do not copy or run the upstream standalone egui desktop app, browser app, CLI, MCP host, agent/control integration, nightly updater, update service, packaging scripts, GitHub workflows, brand assets, screenshots, fonts or artwork as Brightdesk product behaviour. Their presence in the source snapshot is for inspection and does not authorise their adoption.

Do not adopt upstream release/update assumptions. Brightdesk's original branding, security model, offline behaviour, build process and release approvals remain in force.

## Verification gates

### Gate 1 — source and licence
- Select exact files and crates from the pinned snapshot.
- Compare the selected source file hashes against the pinned upstream revision.
- Retain MIT/Apache-2.0 notices and all applicable third-party notices.
- Generate the transitive Rust dependency tree and licence report.

### Gate 2 — compile-only proof
- Build only the selected calculation/model crates under the approved Brightdesk Rust toolchain.
- Keep all Git dependencies absent from the minimal crate graph.
- Run upstream crate tests and Brightdesk-specific integration tests.
- Do not copy the upstream application workspace or app features into Brightdesk.

### Gate 3 — semantic parity
- Compare formula outputs, errors, dates, locale/number formats, dynamic arrays and recalculation order against Brightdesk's current supported behaviour.
- Preserve existing workbook serialization and backward compatibility.
- Test large, malformed and adversarial workbooks within Brightdesk's existing resource limits.

### Gate 4 — local native adapter
- Add a separate versioned Node-API adapter in Brightdesk Engine.
- Test input validation, output stability, memory limits and native builds on Windows, macOS and Linux.
- Verify a packaged Sheets desktop app works offline and does not load any external runtime.

### Gate 5 — controlled rollout
- Keep the existing Sheets calculation path available until parity tests pass.
- Enable the new engine only for covered operations.
- Update Brightdesk's README and support scope only when the feature has been built, tested and packaged.

## Current status

**Source snapshot complete; integration not started.** The 964-file source snapshot and original MIT/Apache-2.0/NOTICE files are preserved in this PR. The calculation-only crate set and its manifest dependencies have been inspected. No GridCraft crate has been added to Brightdesk's production dependency graph, no customer-facing behaviour has been replaced, and no GridCraft build/test result is claimed. The next safe action is a separately reviewed shared-engine compile-only proof for the seven calculation/model crates.


## Supplied GridCraft 0.20.0 release archive review

**Reviewed:** 14 December 2026

The supplied `gridcraft-0.20.0.zip` is the upstream GridCraft v0.20.0 release commit `fc9fd456b70041e7beced6d295085b83349c3ea3`, dated 29 November 2026. The archive contains 920 files and the 14 crates present in that release snapshot.

This is not the same snapshot as the existing source-intake pin `a13d6261ae6585032c7150415f3609950eda4cc7`, which is upstream `main` from 12 December 2026. The GitHub comparison reports diverged histories; the later `main` snapshot contains additional work, including the `crates/dax` tree, which is not present in the supplied release archive. The two snapshots must not be overlaid or treated as interchangeable.

**Placement decision:** keep the existing `a13d...` snapshot in `vendor/gridcraft/` as the canonical source tree for this intake PR. Do not add a second copy of the 920-file release archive or replace the current pin with it. The supplied ZIP remains a release-specific reference for later file-level comparisons; it is not a new product dependency.

## Brightdesk repository placement map

| Brightdesk repository | Correct responsibility for this work | Decision |
| --- | --- | --- |
| `Brightdesk-Engine` | Future shared Rust spreadsheet calculation/model crates and a separate, versioned Node-API adapter | **Primary integration target.** The seven-crate calculation/model pilot remains subject to dependency, licence, compile and semantic-parity gates. Keep it separate from the existing language/spelling API. |
| `Brightdesk-Sheets` | Brightdesk workbook schema, JavaScript/Electron UI, local persistence, file workflow, and a tested mapping to the shared native engine | **Product integration target.** Keep the current workbook model and calculation path until the adapter passes parity tests. Do not embed the upstream egui interface or upstream desktop application. |
| `Brightdesk-Printing` | Shared local operating-system print adapter | Keep print submission and printer discovery here. Sheets owns spreadsheet print settings and supplies its rendered document through the existing Brightdesk contract. Do not import GridCraft's PDF writer or PDF-export workflow. |
| `Brightdesk-Design-System` | Original accessible Brightdesk grid, ribbon, dialogs, focus, keyboard and visual components | Use the feature study as interaction research only. Do not transplant GridCraft's egui UI or copy its exact visual composition. |
| `Brightdesk-Developer-Tools` | Future local test/diagnostic tooling after stable workbook commands exist | Defer. Do not enable GridCraft CLI, MCP, agent control or remote automation as a customer runtime feature. |
| `Brightdesk-Common-Libs` | Small generic primitives shared by multiple products | Do not place spreadsheet-specific workbook, formula, calculation or XLSX logic here. |
| `Brightdesk-Resource-Delivery` | Brightdesk-controlled resource download, install, update and recovery infrastructure | No GridCraft code belongs here. Exclude the upstream updater, launcher and update service. |
| `Brightdesk-Fonts`, `Brightdesk-Assets`, `Brightdesk-Localization` | Brightdesk-owned font, artwork and language resources | Keep these repositories authoritative. Do not copy ArtCraft branding, icons, screenshots, sample workbooks, fonts or other separately licensed assets. |

This placement map does not add any Cargo workspace members, Node-API exports or customer-facing features. The source-intake and compile-proof gates above remain mandatory.


## Brightdesk Engine adapter handshake

The shared boundary is documented in [Brightdesk Engine's spreadsheet integration contract](https://github.com/conz20/Brightdesk-Engine/blob/research/pinned-document-engine-sources-2026-12-12/docs/SPREADSHEET_ENGINE_INTEGRATION_CONTRACT.md).

Brightdesk Sheets remains the owner of the persisted workbook format and live UI state. It will create a bounded, immutable calculation snapshot and pass it to a separately versioned spreadsheet Node-API adapter in Brightdesk Engine. The adapter returns deterministic values and structured errors; it does not read or write customer files. The existing JavaScript calculation path remains the fallback until parity is demonstrated.

The adapter must not be coupled to the shared language/spelling API. No upstream GridCraft UI, CLI, MCP, automation, updater, PDF or packaging feature is enabled. The first implementation scope is calculation only; XLSX, charts and printing remain separate capabilities.

**Current delivery status:** interface contract documented; no native spreadsheet adapter or Sheets bridge is implemented yet. The source-intake PR is currently behind `main` and GitHub reports a merge conflict. Rebase/merge conflict resolution and a passing test run are required before the imported snapshot can be merged.

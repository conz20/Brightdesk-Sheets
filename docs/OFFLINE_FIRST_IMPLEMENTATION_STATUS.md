# Brightdesk Sheets — Offline-First and Rust Implementation Status

**Repository:** `Brightdesk-Sheets`  
**Scope:** This standalone application only. Brightdesk Suite is separate.  
**Current overall state:** **Not yet evidenced**.

## Rust native support inventory

No Rust Cargo workspace or `src/rust-engine.js` wrapper is currently present on main.

**Candidate workload to profile:** Profile large local worksheet ranges, formula recalculation, sorting/filtering and table aggregation. Choose a real Rust workload only after benchmark comparison and preserve current JavaScript formula semantics.

Required outcome:
- Add a small Rust N-API component only after a reproducible benchmark shows a meaningful benefit for a real Sheets operation.
- Keep the existing JavaScript formula engine authoritative for compatibility until the Rust implementation passes the same formula conformance corpus.
- Keep an equivalent JavaScript fallback so the app remains usable if the native module cannot load; package the native module and verify it actually loads in the release build.
- Rust processing must be local, deterministic, bounded, input-validated and network-free.
- Record identical-fixture JavaScript/Rust timing and memory results. Do not claim a speedup without evidence.

## Offline-first acceptance record

| Requirement | Status | Evidence / commit |
| --- | --- | --- |
| Clean offline installation and first launch | Not yet evidenced | Outstanding |
| Create, edit, save, close and reopen local workbooks | Not yet evidenced | Outstanding |
| Product workflow: formulas, recalculation, tables, charts, sorting and filtering offline | Not yet evidenced | Outstanding |
| Local search, import/export and processing | Not yet evidenced | Outstanding |
| Interrupted-save and recovery behaviour | Not yet evidenced | Outstanding |
| Local workflow continues during loss of connectivity | Not yet evidenced | Outstanding |
| Optional update/language-resource failure affects only that feature | Not yet evidenced | Outstanding |
| Approved optional functionality returns without app restart | Not yet evidenced | Outstanding |
| Outbound destinations limited to approved official update/resource hosts | Not yet evidenced | Outstanding |
| No workbook content, values, formulas, filenames or paths leave the device | Not yet evidenced | Outstanding |
| Installed fonts/dictionaries/language resources work offline | Not yet evidenced | Outstanding |
| Local data migration and existing-workbook preservation while offline | Not yet evidenced | Outstanding |
| Rust native operation, JS formula parity/fallback and actual workbook call site | Not yet evidenced | Outstanding |
| Rust format, Clippy, Cargo tests and Node/N-API integration tests | Not yet evidenced | Outstanding |
| Windows packaged runtime verification | Not yet evidenced | Outstanding |
| macOS packaged runtime verification | Not yet evidenced | Outstanding |
| Linux packaged runtime verification | Not yet evidenced | Outstanding |

## Evidence format

For every test, record the exact repository, full commit SHA, product version, OS/version/architecture, network isolation method, test command or repeatable manual procedure, pass/fail result, benchmark comparison and CI/report link. Never include customer workbook contents in logs.

A product cannot be marked verified based on documentation, compilation, a generic CI job or a development-only test.

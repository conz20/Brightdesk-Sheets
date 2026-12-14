# Import notes

## Source and revision

- Upstream repository: https://github.com/storytold/gridcraft
- Upstream ref: `main`
- Upstream commit: `a13d6261ae6585032c7150415f3609950eda4cc7`
- Import date: 12 December 2026
- Destination: `Brightdesk-Sheets/vendor/gridcraft/`

## Imported contents

This import contains 964 upstream text files, including:

- The Rust workspace manifests and lockfile.
- Fifteen source crates: `calc`, `chart`, `core`, `dax`, `engine`, `formula`, `functions`, `math`, `mcp`, `model`, `numfmt`, `pdf`, `sandbox`, `ui-egui` and `xlsx`.
- Native desktop, command-line and web workspace source under `apps/`.
- The `xtask` developer and verification tooling.
- Rust source, unit and integration tests, project documentation, and text-based packaging source.
- Upstream README and attribution records, renamed to make their provenance explicit.
- The MIT, Apache-2.0 and third-party notice texts.

The source tree was copied under this directory to avoid overwriting Brightdesk's existing source, package manifests, product shell, workflows or documentation.

## Deliberately excluded

The following upstream content was not imported:

- GitHub workflow and repository automation files, plus upstream agent-specific instruction files.
- ArtCraft trademark and brand files.
- Upstream README screenshots and documentation image files.
- The upstream `assets/` directory, including GridCraft product icons and artwork.
- Branded macOS disk-image background artwork and its generated binary layout file.

The exclusions keep upstream brand presentation and product artwork separate from Brightdesk. The source attribution register is retained for provenance, but a listed upstream asset is not necessarily present in this snapshot.

## Licensing

The upstream workspace declares `MIT OR Apache-2.0`. The full licence texts are retained as `LICENSE-MIT` and `LICENSE-APACHE`. The upstream `NOTICE` and attribution register are retained. Do not remove these files when copying or adapting the relevant source.

Some embedded data and third-party materials have their own notices, as recorded in `NOTICE` and `UPSTREAM_ATTRIBUTION.md`. Review those notices against the exact code/data used in any later distribution.

## Integration status and known work

This import is a source transfer only:

- Brightdesk's existing Electron and Node.js product source and customer-facing UI have not been replaced.
- The imported Rust workspace is not connected to Brightdesk's existing Node-API bridge or customer runtime.
- No build, Rust formatting, Clippy, unit-test or integration-test result is claimed for this imported snapshot.
- The source workspace uses Rust edition 2024 and declares Rust 1.95. Brightdesk toolchain compatibility still needs to be checked against its current approved Rust baseline.
- The upstream Cargo manifests pin Git dependencies from Storytold-managed repositories, including `craft-libs` and upstream forks of egui/winit. Their source is not included in this import. Their licences, exact revisions, supply-chain risk and compatibility need review before building or adopting them.
- Original GridCraft icon/assets were excluded. Build tasks or asset checks that expect those files need Brightdesk-original replacements or carefully scoped build adjustments.
- Upstream update, release and packaging assumptions must not be adopted as Brightdesk behaviour. Brightdesk's release approval, local-first operation, privacy and GitHub-only distribution rules continue to apply.

The next proposed adoption step is recorded in [the Brightdesk GridCraft integration plan](../../docs/GRIDCRAFT_BRIGHTDESK_INTEGRATION_PLAN.md). It starts with the calculation-only crate set and keeps the full native UI, app, MCP/automation, updater and file-format Git-dependency closure outside the product runtime. Keep this subtree isolated until a separately reviewed integration change selects the crates and features Brightdesk actually needs, resolves dependencies, adapts branding and packaging, and demonstrates successful builds and tests.

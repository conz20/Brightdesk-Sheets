# Claude instructions — Brightdesk Sheets

@AGENTS.md
@docs/OFFLINE_FIRST_OPTIONAL_ONLINE_REQUIREMENTS.md

For work on this product, the offline-first and optional-online contract is mandatory. Keep the work focused on that contract when it is the task. Inspect the actual implementation, make the required behaviour work end to end, and add automated tests for the offline path, connection loss, reconnection and network/privacy boundaries. Do not mark a requirement complete based on documentation or a prototype. Report any platform that has not been tested as outstanding.

## Application-local implementation and evidence

This is a standalone product repository. Work only in Brightdesk Sheets. Brightdesk Suite is a separate task and must not be modified, used as a runtime dependency, or treated as the status authority for this app.

Read `docs/OFFLINE_FIRST_OPTIONAL_ONLINE_REQUIREMENTS.md` and `docs/OFFLINE_FIRST_IMPLEMENTATION_STATUS.md` before changing code.

- Implement the actual offline-first product behaviour; no docs-only completion, stubs or prototypes.
- Keep all essential workflows local. Only official Brightdesk update checks and user-directed official Brightdesk language-resource acquisition may use the network.
- Preserve local work during connection loss and restore optional features without restarting.
- Use Rust only for a measured, CPU-heavy local workload; keep JavaScript fallback behaviour equivalent and ensure the Rust runtime never accesses the network.
- Run focused tests first, then the repository suite, Rust format/Clippy/Cargo tests as applicable, and the real installer/runtime checks for Windows, macOS and Linux.
- Record the exact commit SHA, OS/version/architecture, commands, results, benchmark comparison, and report links in the local implementation status file.
- Do not modify Brightdesk Suite or another application repository. Do not change unrelated features or toolchain pins.

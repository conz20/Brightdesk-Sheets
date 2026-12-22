# Brightdesk Sheets Rust Engine

This crate is a small local native helper for large CSV/TSV imports. It is called by the trusted Electron main-process file service for delimited text files at least 64 KiB in size. Smaller inputs and environments where the native module is unavailable continue to use the existing JavaScript parser.

## Boundaries

- The engine parses text already selected and read locally by Brightdesk Sheets.
- It does not open files, access the filesystem, make network requests, call external services or upload customer content.
- The delimiter is restricted to comma or tab.
- The parser enforces the existing 50 MiB file and 250,000-cell limits and the existing strict quote validation.
- The Rust path returns the same string-cell matrix as the JavaScript fallback.

## Build and checks

Use the repository-pinned Rust 1.100.1 toolchain:

- `npm run rust:fmt`
- `npm run rust:clippy`
- `npm run rust:test`
- `npm run rust:build`
- `BRIGHTDESK_REQUIRE_NATIVE_ENGINE=1 npm test`

The app builder creates the host platform native module before packaging and unpacks `native/brightdesk_engine.node` from Electron ASAR. macOS builds a universal arm64/x86_64 library.

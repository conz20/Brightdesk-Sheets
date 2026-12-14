# Brightdesk Type Preview system-font discovery source for Sheets

This source snapshot adds local operating-system font discovery to Brightdesk Sheets. It is based on the reviewed implementation already used by Brightdesk Pages, with the vendor files relocated under `src/vendor/brightdesk-type-preview`.

## JavaScript source provenance

Pinned source revisions:

- Type Preview system-font contract: `conz20/Brightdesk-Type-Preview`, commit `911557657bdfc10f034877851a0f90c1bab1c6e2`.
- Native collector source: `conz20/Brightdesk-Type-Preview`, commit `82cdccb37a01a6be6eb066b74aafd912aa346432`.

| Sheets path | Upstream blob SHA-1 |
|---|---|
| `src/vendor/brightdesk-type-preview/system-fonts.mjs` | `a6f8e7decbfa473fd4ec87f29a9061822a9efcf8` |
| `src/vendor/brightdesk-type-preview/native-system-fonts.mjs` | `b6dcfb57ac5da022164cdd4eb1619320f678f30f` |
| `src/vendor/brightdesk-type-preview/font-catalogue.mjs` | `f0c6d7ac42e07df7ae20bc291cd1d82ddb1dcf88` |

The native adapter retains the reviewed safety contract: shell-free `execFile`, no caller-supplied arguments, executable containment below a trusted resource directory, bounded output and timeouts, a minimal environment, and strict metadata validation. Returned system-font records contain family and face metadata only; they do not expose file paths, font binaries, URLs or checksums.

## Native collector provenance

The collector sources are from the pinned native collector commit above. The following source paths are relocated without changing their contents:

| Platform | Sheets source path |
|---|---|
| Linux Fontconfig | `src/vendor/brightdesk-type-preview/native/linux-font-discovery/` |
| macOS Core Text | `src/vendor/brightdesk-type-preview/native/macos-font-discovery/` |
| Windows DirectWrite | `src/vendor/brightdesk-type-preview/native/windows-font-discovery/` |

The Sheets host adaptation uses the same strict Type Preview schema and a bounded 45-second DirectWrite timeout on Windows / 15-second timeout on macOS and Linux as the reviewed Pages integration. The helper is compiled for the target platform and staged under `native/system-font-discovery`; Electron copies that helper to `resources/native/system-font-discovery` outside ASAR.

## Product boundary

- Native discovery only reports fonts that the operating system already knows about. It does not download, install, copy, relocate or embed system font files.
- Aptos, Aptos Display, Aptos Mono, Aptos Narrow and Aptos Serif remain selectable only when a matching family is returned by the local operating-system collector.
- The renderer receives no helper path or execution controls. Only the trusted main process can invoke the zero-argument discovery bridge.
- No Aptos binary is stored in this vendor snapshot, catalogue, desktop installer or Brightdesk update package.
- Do not refresh this snapshot without selecting a reviewed upstream commit, recording every source blob identity and rerunning the Windows, macOS and Linux acceptance workflow.

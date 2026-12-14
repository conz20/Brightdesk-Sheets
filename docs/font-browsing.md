# Brightdesk Sheets font browsing

Brightdesk Sheets uses a locally vendored, pinned revision of the shared Brightdesk Design System font picker. The picker uses the same saved catalogue in online and offline modes and combines the approved Brightdesk font families with the fonts reported by the local operating system.

## Available fonts

The current Brightdesk Sheets distribution includes eight approved font families and their inspected local font files:

- Inter
- Roboto
- Open Sans
- IBM Plex Sans
- Playfair Display
- Archivo
- Geist Mono
- Carter One

These eight families are ready immediately after installation and remain available without an internet connection. Their catalogue details, face metadata, licences and local assets are included in the product package.

## Installed system fonts

The shared browser includes system fonts returned by the native operating-system discovery service:

- Windows: DirectWrite
- macOS: Core Text
- Linux: Fontconfig

A system font is selectable only when the local discovery helper reports its actual installed family and face metadata. Brightdesk does not copy, install, upload or modify operating-system font files.

Aptos, Aptos Display, Aptos Mono, Aptos Narrow and Aptos Serif follow the same rule. When one of these families is installed, its real local faces are available in the shared browser. When it is not installed, the entry remains searchable as **Official source**, with no selectable face and no false specimen preview.

## Official Microsoft source

The Microsoft Aptos source is stored in the curated publisher registry and pinned to the Microsoft Download Center page. The renderer sends only the opaque `microsoft-aptos` source ID through the preload bridge. The trusted main process verifies that ID against the local registry and opens the fixed official Microsoft page after the user selects **Open official source**.

The renderer cannot supply a URL. Brightdesk does not fetch, cache, proxy, download, install, package or redistribute Aptos files. The user follows Microsoft's own download and installation process outside Brightdesk.

## Online and offline behaviour

Both modes use the locally saved catalogue.

- **Offline:** search, collection filtering, font details and local previews remain available. External publisher links and downloads are disabled while offline.
- **Online:** the catalogue remains local and searchable. A locally absent Aptos family can be opened at Microsoft's official source after an explicit user action.

Sheets currently has no dedicated online font-catalogue refresh handler or signed font-package download/install handler. The general product updater is not treated as a font-package service. The eight approved bundled families are already available locally; further Brightdesk font-package delivery must be integrated through the approved signed Resource Delivery process before a download action is enabled.

The product connection state uses the operating system's online/offline signal as a UI hint. It does not claim that a particular publisher website or update service is reachable.

## Verification and limitations

The shared picker and browser build are pinned in `src/vendor/brightdesk-font-picker/UPSTREAM.json`. Regenerate the classic-script browser build from the pinned shared source with:

```sh
npm run build:font-picker-browser
```

Check that the committed browser build is current with:

```sh
npm run check:font-picker-browser
```

The shared-picker tests verify that the browser uses the exact pinned source, the eight approved local families remain ready, system Aptos faces appear only after valid native discovery, unavailable Aptos entries contain no font faces, and only the trusted Microsoft source ID can be opened.

Brightdesk project files retain supported variable-font axes. Standard XLSX export preserves font family, point size, bold and italic formatting, but not custom variable-axis metadata.

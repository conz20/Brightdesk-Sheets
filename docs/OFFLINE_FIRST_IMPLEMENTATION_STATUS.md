# Brightdesk Sheets — Offline-First and Rust Implementation Status

**Repository:** `Brightdesk-Sheets`  
**Scope:** This standalone application only. Brightdesk Suite is separate.  
**Current overall state:** **Not yet evidenced**.

## The Options tab in the order of Word, 3 January 2027

Branch `feat/options-window`.

- **What it does:** File, Options is one tab with the pages of Word in its order, with Customise the ribbon and Quick Access Toolbar, Macros and more switches. People can make tabs and groups of their own. The choices are kept on this computer. Import and Export use a file that somebody chooses. Nothing here makes a request.
- **Commands and results (Linux x86_64 container, Node.js 26.15.1, Electron from package-lock):**
  - `npm test`: 1061 passed, 0 failed.
  - `BRIGHTDESK_OFFLINE_E2E=1 xvfb-run -a node --test tests/settings-pages.e2e.test.js`: 1 of 1 passed. In a real window with the network off, every page and every switch is clicked, in light and dark. No request was attempted.
- **Windows and macOS:** outstanding until the checks have run there.

## Ribbon and toolbar with ticks only, 2 January 2027

Branch `feat/settings`.

- **What it does:** both lists of the page are about ticks. A tick shows a tab, or puts a button in the title bar. Nothing is added, removed or moved by hand, and nothing leaves its group. The ribbon also fits the window as soon as it is drawn, so the page under it does not move. Nothing here makes a request.
- **Commands and results (Linux x86_64 container, Node.js 26.15.1, Electron from package-lock):**
  - `npm test`: 1043 passed, 0 failed.
  - `BRIGHTDESK_OFFLINE_E2E=1 xvfb-run -a node --test tests/settings-pages.e2e.test.js`: 1 of 1 passed, with the network off. No request was attempted.
  - `tests/macros.e2e.test.js`, run the same way: 1 of 1 passed.
- **Windows and macOS:** outstanding until the checks have run there.

## Ribbon and toolbar, 2 January 2027

Branch `feat/settings`.

- **What it does:** File, Options, Ribbon and toolbar lists everything on the ribbon behind arrows, with the pictures of the ribbon, and changes the small buttons in the title bar. The choices are kept on this computer. Nothing here makes a request.
- **Commands and results (Linux x86_64 container, Node.js 26.15.1, Electron from package-lock):**
  - `npm test`: 1039 passed, 0 failed.
  - `BRIGHTDESK_OFFLINE_E2E=1 xvfb-run -a node --test tests/settings-pages.e2e.test.js`: 1 of 1 passed. In a real window with the network off, the list is compared with the ribbon itself, and a button is added to the title bar, moved, pressed, removed and still there after the window loads again. No request was attempted.
  - `tests/macros.e2e.test.js`, run the same way: 1 of 1 passed.
- **Windows and macOS:** outstanding until the checks have run there.

## Settings in one place, 2 January 2027

Branch `feat/settings`, made from `9369c757ae5721a7a35fac2ef52725aa1dedb527`.

- **What it does:** File, Options shows every setting as groups of pages, with a search. Each switch is kept on this computer. Nothing here makes a request.
- **Commands and results (Linux x86_64 container, Node.js 26.15.1, Electron from package-lock):**
  - `npm test`: 1047 tests: 1028 passed, 0 failed, 19 skipped.
  - `BRIGHTDESK_OFFLINE_E2E=1 xvfb-run -a node --test tests/settings-pages.e2e.test.js`: 1 of 1 passed. In a real window with the network off, every page opens, every switch is turned over and back, and search finds a setting. No request was attempted.
- **Windows and macOS:** outstanding until the checks have run there.

## Rust native support inventory

The previous main-branch snapshot had no Rust Cargo workspace or native wrapper. This implementation branch now adds a small Rust N-API crate and loader specifically for large local CSV/TSV imports. The Rust path is verified by CI on the latest recorded branch commit, but not yet verified by exercising the installed customer app.

**Selected workload:** CSV/TSV parsing for imports of at least 64 KiB. The current JavaScript parser remains the reference/fallback. The native parser preserves the existing quoting semantics and 250,000-cell/50 MB bounds, and it has no filesystem or network access.

Implementation now present on this branch:
- `rust/Cargo.toml`, pinned root `rust-toolchain.toml` and `rust/Cargo.lock` using the approved Rust 1.101.0 and exact N-API dependencies.
- `rust/crates/brightdesk-engine` implements bounded comma/tab-delimited parsing and Rust unit tests.
- `src/rust-engine.js` loads the native addon, reports availability and can require native loading in CI.
- `src/file-service.js` uses Rust for large local CSV/TSV imports when available; all other cases use the existing JavaScript parser.
- `scripts/build-native.js` builds a native module for Windows/Linux and universal macOS. Electron packaging includes and unpacks the addon for Sheets only.
- `tests/rust-engine.test.js` covers native parser behaviour and a large file-service import; `tests/offline-csv-import.test.js` covers local CSV/TSV import.
- `scripts/benchmark-csv-native.js` compares Rust and JavaScript on identical synthetic data and asserts output parity.

Verified in GitHub Actions on commit `3d4ebe551f793a7fe54775e936d046684296eb63`:
- `npm run rust:check`: passed (format, Clippy with warnings denied, Cargo tests and native build).
- `npm run benchmark:csv-native`: passed with exact output parity on 50,000 rows / 150,003 cells / 2,216,687 bytes. JavaScript median: 98.05 ms; Rust median: 64.31 ms; measured ratio: 1.52× faster on this Ubuntu CI runner.
- `BRIGHTDESK_REQUIRE_NATIVE_ENGINE=1 npm test`: passed, proving the suite ran with the native module required.
- `npm run release:preflight` and `npm audit --audit-level=high`: passed.
- README freshness check passed.

**Still outstanding:** actual packaged Windows, macOS and Linux runtime/install verification, including native module loading and local CSV/TSV import in the installed product. The benchmark is from one Ubuntu CI runner and should not be generalised as a cross-platform performance guarantee. Offline-first network-boundary and privacy tests also remain outstanding.
 

Additional platform-build CI evidence (run 50499183097, tested branch commit `407a70d47a19db732a6aeef63133a547040f8f6f`):
- Test job passed: Rust format, Clippy, Cargo tests, native addon build, 50k-row CSV benchmark, full npm test suite with native required, release preflight and dependency audit.
- Benchmark parity: 50,000 rows, 150,003 cells, 2,216,687 bytes. JavaScript median 95.86 ms; Rust median 64.53 ms; 1.49× measured speed ratio on this Ubuntu CI runner.
- Windows, universal macOS and Linux installer build jobs and their product installer-verification scripts all passed.
- All three platform installer build/verifier jobs completed successfully. Packaged native runtime acceptance remains outstanding until the generated installers are installed and actual CSV/TSV import is exercised on Windows, macOS and Linux.



## Latest verified CI run — Sheets

- Branch commit: `217dcb75c63c42121417fcf04cf448a02b13ce4b`.
- GitHub Actions run: [50500043889](https://github.com/conz20/Brightdesk-Sheets/actions/runs/50500043889).
- Rust toolchain: pinned Rust 1.101.0; formatting, Clippy with warnings denied, Cargo tests and native addon build passed.
- Native-required Node test suite, CSV/TSV parity benchmark, release preflight and high-severity dependency audit passed.
- Windows, universal macOS and Linux installer build jobs and the corresponding product installer-verification scripts passed.
- The benchmark is a single Ubuntu-runner result; no cross-platform speed guarantee is claimed.
- **Still not verified:** manually installing and launching each packaged build, confirming the native addon loads inside the installed app, exercising large local CSV/TSV import, and completing the full offline/connection-loss/reconnect/network-privacy acceptance tests on each OS.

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
| Rust native parser is used by the large local CSV/TSV file-service path; JS fallback parity | Not yet evidenced | Outstanding |
| Rust format, Clippy, Cargo tests and Node/N-API integration tests | Verified in CI | Commit `217dcb75c63c42121417fcf04cf448a02b13ce4b`; run [50500043889](https://github.com/conz20/Brightdesk-Sheets/actions/runs/50500043889) |
| Windows packaged runtime verification | Not yet evidenced | Outstanding |
| macOS packaged runtime verification | Not yet evidenced | Outstanding |
| Linux packaged runtime verification | Not yet evidenced | Outstanding |

## Evidence format

For every test, record the exact repository, full commit SHA, product version, OS/version/architecture, network isolation method, test command or repeatable manual procedure, pass/fail result, benchmark comparison and CI/report link. Never include customer workbook contents in logs.

A product cannot be marked verified based on documentation, compilation, a generic CI job or a development-only test.

## Packaged Rust evidence, 20 December 2026

Commit `9933b1a54ee97138511c994cd6cf14b5479ce087`, Node.js 26.14.0, Rust 1.101.0, Electron 45.8.0, GitHub-hosted runners.

| Build | Result | Rust inside the packaged program |
| --- | --- | --- |
| [Build linux desktop installer](https://github.com/conz20/Brightdesk-Sheets/actions/runs/50556069056/job/155997114263) | success | Loaded and gave the right answer (linux x64) |
| [Build win desktop installer](https://github.com/conz20/Brightdesk-Sheets/actions/runs/50556069056/job/155997114214) | success | Loaded and gave the right answer (win32 x64) |
| [Build mac desktop installer](https://github.com/conz20/Brightdesk-Sheets/actions/runs/50556069056/job/155997114206) | success | Loaded and gave the right answer (darwin arm64) |

Benchmark on Linux x64 (two cores): 50,000-row CSV: JavaScript 51.98 ms, Rust 32.89 ms (1.58x). Same result.

## Installed product evidence, 20 December 2026

`node scripts/verify-installer.js <win|mac|linux> <installer folder>` installs the finished installer, makes work through the product's own window with the internet cut off, ends the program without warning, opens it again, loses and regains the connection, installs again over the top, checks the work is still there, and uninstalls. Node.js 26.14.0, Electron 45.8.0.

| System | Result |
| --- | --- |
| Windows Server 2025 x64, installer, commit `ff43c8d`, [GitHub job 156181457985](https://github.com/conz20/Brightdesk-Sheets/actions/jobs/156181457985) | Passed |
| macOS arm64, disk image and package, commit `ff43c8d`, [GitHub job 156181457987](https://github.com/conz20/Brightdesk-Sheets/actions/jobs/156181457987) | Passed |
| Linux x64, deb and AppImage, commit `ff43c8d`, [GitHub job 156181458042](https://github.com/conz20/Brightdesk-Sheets/actions/jobs/156181458042) | Passed |
| Later merges of `main`, on Linux x64 from the source | Full test suite, required Rust and offline use passed; the installers are built and tested again in the pull request |
| macOS on Intel processors | Outstanding: GitHub's free Macs are Apple silicon; the universal build is not yet run on an Intel Mac |

The internet is replaced by a local stand-in that records every request made by the windows and by the program behind them. Nothing was requested until new fonts were asked for, and then only `raw.githubusercontent.com` was contacted. Automatic updates stay switched off until a release exists.

A Rust module that was cut short ended the whole program on Linux. Its length is now checked before loading, and the JavaScript version takes over. The check has unit tests here; opening the packaged program with a damaged module was done in Planner and Lists.

**Still outstanding:** upgrading from an older version (no earlier release exists, so the same version was installed again), Intel Macs, and importing and exporting files through the installed window while offline. With every network connection removed from the test computer, the full test suite passes, including a font download that drops halfway.

## Computer language detection, 27 December 2026

Branch `feat/computer-language-2026-12-27`, made from main at `0e415d1ec6da3b657432fb9936d0d61605df2452`.

- **What it does:** the first start reads only the computer's own settings (Electron `app.getPreferredSystemLanguages()`, `app.getSystemLocale()`, `app.getLocale()` and `app.getLocaleCountryCode()`) and sets the menu, spelling, dictation and typing-font languages. No network request is made; the end-to-end check records every request the window makes that is not inside Brightdesk and expects none.
- **Offline:** the language packs, dictionaries, speech files and fonts it chooses from are all already on the computer. A font that would need a download is only named, never loaded.
- **Commands and results (Linux, Ubuntu 24.04.5 container, x86_64, Node.js 26.14.0, Electron from package-lock):**
  - `node --test tests/language-detection.test.js` — 17 of 17 passed. Without this change the file fails, because `src/language-detection.js` does not exist.
  - `npm test` — 824 tests: 812 passed, 0 failed, 12 skipped (the 4 end-to-end language checks, which need a display, and 8 that were skipped before).
  - `BRIGHTDESK_OFFLINE_E2E=1 xvfb-run -a npm run test:offline` — 5 of 5 passed, including the 4 language checks: German, Thai, Welsh and Arabic computers, with no requests outside the computer.
- **Windows and macOS:** outstanding until the Offline acceptance workflow on this pull request has run there. A test on Linux is not evidence for them.
- **Not yet done:** menus for the 59 catalogue languages that have no translation yet (marked "none yet" in the catalogue); the 33 translated menu packs are machine-made and marked as not yet checked by a native speaker; spelling for a language without a Brightdesk dictionary on Windows and Linux; dictation in languages without an offline speech model.

## Offline acceptance cases on the installed program, 25 December 2026

`scripts/verify-installed-acceptance.js`, called by `node scripts/verify-installer.js <win|mac|linux> release/apps/sheets` after the first install of each installed form, runs the offline-first test matrix cases on the installed Brightdesk Sheets (see README, "Offline acceptance on the installed program"). Commit `fc00a3de3b733f184d4281927bf79b5d9841618e`, pull request #177, [run 51663128457](https://github.com/conz20/Brightdesk-Sheets/actions/runs/51663128457). Node.js 26.14.0. Each job keeps a JSON report per installed form as `Brightdesk-Sheets-offline-evidence-<platform>` for 30 days.

| System | Installed form | OF-002/003 reopen, OF-003, OF-004, OF-005, OF-007, OF-008, OF-010, OF-011, OF-012, dictation start | Spelling |
| --- | --- | --- | --- |
| Linux x64 (Ubuntu, kernel 7.0.0-1024-azure), [job 159717529579](https://github.com/conz20/Brightdesk-Sheets/actions/runs/51663128457/job/159717529579) | deb package, AppImage | Passed | Gap: no dictionary in this build |
| Windows Server 2025 Datacenter 10.0.26100 x64, [job 159717529753](https://github.com/conz20/Brightdesk-Sheets/actions/runs/51663128457/job/159717529753) | installer | Passed | Gap: no dictionary in this build |
| macOS arm64 and Intel | disk image, package | Outstanding: the jobs had not started when this was written | Not run on macOS (its own checker) |

Not run, by design or because an unattended test cannot do it: writing an export file and importing a complete template (system Save and Open windows), an online language-resource download (Sheets offers none), stopping the storage-format move half way (it is written only by the next save), and speech recognition with real speech (no microphone; generated sound gave no words, as expected). The update check is not yet configured in these builds, so a real update feed failing is not tested. Overall state stays **In progress**.

## Rust failure while in use, 30 December 2026

Branch `fix/rust-failure-fallback-2026-12-30`, made from main at `8370c2ceac25157b7c7889ce0ae8022de91fbee2`.

- **What it does:** If the Rust parser loads but fails while reading a file, the JavaScript parser reads that same file instead. The customer sees nothing unless the file itself cannot be read; the reason is written only to the local program log.
- **Commands and results (Linux x86_64 container, Node.js 26.14.0):**
  - `node --test tests/rust-csv-failure.test.js` — 4 of 4 passed. Without the change, every one of them fails.
  - `npm run rust:check` — passed (format, Clippy, Cargo tests and native build).
  - `BRIGHTDESK_REQUIRE_NATIVE_ENGINE=1 npm test` — 893 tests: 884 passed, 0 failed, 9 skipped.
- **Windows and macOS:** outstanding until the installer checks on the pull request have run there.

## Developer tab and Pause recording, 2 January 2027

Branch `feat/developer-tab`, made from main at `6748fa6dc14bfb527b18769b0ac0d75bad5ce65a`.

- **What it does:** the macro buttons are on a Developer tab that is hidden until somebody turns it on under File, Options. The choice is kept on this computer. Pause recording leaves out what is done until Resume recording. Nothing here makes a request.
- **Commands and results (Linux x86_64 container, Node.js 26.15.1, Electron from package-lock):**
  - `npm test`: 1042 tests: 1024 passed, 0 failed, 18 skipped.
  - `BRIGHTDESK_OFFLINE_E2E=1 xvfb-run -a node --test tests/macros.e2e.test.js`: 1 of 1 passed. In a real window with the network off, the tab is hidden at first, stays after the window loads again once it is on, and goes when it is turned off. Alt+F8 opens the list while it is hidden. No request was attempted.
- **Windows and macOS:** outstanding until the checks have run there.

## Macros, 1 January 2027

Branch `feat/macros`, made from main at `b50d31772f515f6a5746665f29401c4acf1b7942`.

- **What it does:** records what somebody does in Brightdesk Sheets and does it again. The list is kept in this product's own storage on this computer. No request is made to record, keep or run a macro, and none is read from a file.
- **Commands and results (Linux x86_64 container, Node.js 26.15.1, Electron from package-lock):**
  - `node --test tests/macros.test.js`: all 9 passed.
  - `BRIGHTDESK_OFFLINE_E2E=1 xvfb-run -a node --test tests/macros.e2e.test.js`: 1 of 1 passed. A real window with the network off records a macro with real typing and clicks and runs it again. No request was attempted.
  - `npm test`, after main at `036dca9` and #229 were merged in: 965 tests: 946 passed, 0 failed, 19 skipped.
  - `BRIGHTDESK_OFFLINE_E2E=1 xvfb-run -a npm run test:offline`, on the same code: 11 of 11 passed.
- **Found on the way:** a right click on a cell outside the chosen cells left the others chosen, so Clear contents emptied a cell somewhere else. The clicked cell is now chosen first. `tests/macros.e2e.test.js` checks it and fails without the change.
- **Windows and macOS:** outstanding until the checks have run there.
## Typing before the fonts are listed, 1 January 2027

Branch `fix/typing-before-fonts-2027-01-01`.

- **What went wrong:** the start-up waited for the list of fonts before it drew the work, so on a computer that is slow to list them there was nothing to type in.
- **What changed:** the language is set first, then the work is drawn, then the fonts are read. Every drawing during the start-up, including the one for the menu language, keeps the words being typed. Without that, `tests/start-typing.e2e.test.js` failed on main on a US English computer once the English variants had been added.
- **Test:** `tests/slow-start.e2e.test.js` holds the list of fonts back and types meanwhile. It fails without the change and passes with it (Linux x86_64 container, Node.js 26.15.1).
- **Windows and macOS:** outstanding until the offline checks have run there with this change.

## Files opened from the computer, 1 January 2027

Branch `feat/open-from-computer-2027-01-01`, made from main at `3ee814f8394185f7d4bf061252367e7854689890`. Tested at `221c282c3151bae66a836ea580a572ccdb58fd65`.

- **What it does:** a workbook can be opened by double-clicking it or with "Open with", also while Sheets is open. The work that was open is put aside first and stays in Recent. Nothing is requested online for this.
- **Commands and results (Linux, Ubuntu 24.04.5 container, x86_64, Node.js 26.15.1, Electron 45.8.3):**
  - `npm test` with a virtual screen — 947 tests: 935 passed, 0 failed, 12 skipped.
  - `node scripts/verify-open-file.js <installed program>` — passed with the installed `.deb` and with the AppImage: one file, a second one while Sheets runs, and a damaged one. Sheets and Decks were installed side by side.
  - `appstreamcli validate --no-net` — the details for Linux software centres are valid.
  - After `apt-get remove`, no menu entry, file type or program folder was left.
- **Limits of this test:** these installers were made without the voice engine, to try only the installer and the opening of files.
- **Windows and macOS:** outstanding until the installer checks on the pull request have run there. The look of the macOS install window also needs a real Mac.

## Update checks send no identifier, 1 January 2027

- **What was wrong:** the update library adds a lasting random number for each computer to every update check, and Brightdesk Sheets did not stop it. That breaks section 4 of the contract.
- **What changed:** every computer now sends the same word. `tests/update-privacy.test.js` runs the real library and reads the headers it would send.
- **Also:** the steps for getting past a macOS security warning are gone from the install window, the installer's last screen and the README (owner's decision, 1 January 2027).
- **Checked on Linux x86_64, Node.js 26.15.1.** An installed copy, Windows and macOS: outstanding.

## Choosing a font while Sheets starts, 1 January 2027

Branch `fix/font-list-during-start-2027-01-01`.

- **What went wrong:** the start-up draws the window again when the menu language or the fonts are ready. On a slow computer that could close a font list that was open, or forget a font picked at the cursor.
- **Where it showed:** the same redraw, before it kept typed words, wiped them in the daily macOS check (run 53037345112, commit 2a6fbc3: `'' !== 'Hello world'`). That was repeated on Linux by slowing the language step.
- **What changed:** the redraw waits while something is being chosen from the ribbon, and a look waiting at the cursor is kept.
- **Test:** the last steps of `tests/font-at-cursor.e2e.test.js` draw the window again while the list is open and just after the pick. They fail without the change and pass with it (Linux x86_64 container, Node.js 26.15.1).
- **Windows and macOS:** outstanding until the offline checks have run there with this change.

## Opening a double-clicked file before the fonts are listed, 1 January 2027

Branch `fix/open-file-before-fonts-2027-01-01`.

- **What went wrong:** a file opened from the computer was opened only after the list of fonts had arrived. Section 4 of the contract says that opening must not wait for a font, and listing them can take many seconds.
- **What changed:** the file is opened as soon as the window has been drawn. The fonts are read meanwhile.
- **Test:** `tests/slow-start.e2e.test.js` starts the product with a real file and holds the list of fonts back. It fails without the change and passes with it (Linux x86_64 container, Node.js 26.15.1).
- **Windows and macOS:** outstanding until the offline checks have run there with this change.

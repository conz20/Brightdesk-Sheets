# Brightdesk Sheets

> **Portfolio contract:** This repository follows the [Brightdesk Portfolio Charter](https://github.com/conz20/Brightdesk-suite/blob/main/docs/architecture/BRIGHTDESK_PORTFOLIO_CHARTER.md) alongside its repository-specific requirements.


<p align="center"><img src="assets/brand/brightdesk-logo.svg" alt="Brightdesk Office Suite" width="420"></p>
<p align="center"><img src="assets/icons/sheets.svg" alt="Brightdesk Sheets application icon" width="112" height="112"></p>
<p align="center"><sub>This original Brightdesk product icon is used by the standalone desktop application and its Windows, macOS and Linux installers. The application can be opened directly or launched from Brightdesk Office Suite.</sub></p>

<p align="center"><strong>Work with tables, calculations, formulas and data.</strong></p>

<p align="center"><a href="https://raw.githubusercontent.com/conz20/Brightdesk-Sheets/main/assets/previews/sheets-workspace.svg"><img src="assets/previews/sheets-workspace.svg" alt="Brightdesk Sheets window with sample content" width="100%"></a></p>

<p align="center"><sub>Select the picture to open it full size.</sub></p>

> **Drawn from the real product.** This is a vector drawing of the Brightdesk Sheets window as it was on 21 December 2026, running from source on Linux with made-up sample content. It is not a verified screenshot of an installed copy.

Brightdesk Sheets is a dedicated desktop application within the independent Brightdesk Office Suite. It uses the shared Brightdesk design language and opens directly into Sheets.

## Offline-first operation and local Rust processing

The Sheets offline-first requirement is that workbook editing, formula calculations, sorting, filtering, charts, local file import/export and saved work remain on the device. Online operations are optional; they must not be required for ordinary spreadsheet work, and losing connectivity must not interrupt local editing or saving.

This implementation branch adds a Rust N-API parser for large local CSV and TSV imports (64 KiB and above) in the trusted main process. Smaller inputs and environments where the native module cannot load continue through the existing JavaScript parser. The Rust parser performs no file or network access, keeps the existing 50 MB file and 250,000-cell limits, and follows the same strict quoted-field handling.

The native module is built with the repository-pinned Rust 1.101.0 toolchain and included unpacked in the Sheets desktop package. Rust/JavaScript parity, measured performance and packaged Windows, macOS and Linux verification must pass before this native path is considered release-verified. If the Rust parser loads but fails while reading a file, the JavaScript parser reads that same file instead. The customer sees nothing unless the file itself cannot be read; the reason is written only to the local program log.


## Shared Brightdesk design standard

This product follows the [Brightdesk visual and interaction standard](https://github.com/conz20/Brightdesk-suite/blob/main/docs/BRIGHTDESK_VISUAL_STANDARD.md) for branding, icon usage, layout, responsive behaviour and accessibility.



### Live interaction motion

The shared motion stylesheet now animates the entry of the document and product workspaces, the Get apps and Languages views, and native disclosure-panel content. Product buttons use the shared timing and easing scale while preserving the existing horizontal navigation hover treatment. Update checks and downloads show a decorative loading spinner beside the live status text; presentation mode uses the shared open/close overlay and closes immediately when reduced motion is requested.

## Shared motion foundation

This product bundles the canonical Brightdesk motion stylesheet locally at `src/motion.css`, loaded after `src/design-system.css`. Existing product controls use the shared fast timing and standard easing tokens (120 ms); the shared scale also defines 180 ms and 260 ms transitions. Reusable surface, interactive-control, overlay, progress and loading-indicator primitives are available for product-owned components.

The stylesheet is packaged with the desktop product and does not load from GitHub or another network service at runtime. The `prefers-reduced-motion: reduce` setting disables the shared transitions and spinner animation. Motion does not replace keyboard focus, accessibility semantics or component-specific state handling.

## Languages

The window of Sheets, with its menus and File area, can be shown in 60 languages. The nine kinds of English differ only in spelling. When Sheets changes to the computer's own kind of English as it starts, words already being typed are kept. Arabic, Hebrew, Persian and Urdu are shown right to left.

| No. | Language | No. | Language | No. | Language |
| ---: | --- | ---: | --- | ---: | --- |
| 1 | English (Australia) | 21 | French (France): Français (France) | 41 | Persian: فارسی |
| 2 | English (United States) | 22 | German (Germany): Deutsch (Deutschland) | 42 | Polish: Polski |
| 3 | English (United Kingdom) | 23 | Greek: Ελληνικά | 43 | Portuguese (Brazil): Português (Brasil) |
| 4 | English (Canada) | 24 | Gujarati: ગુજરાતી | 44 | Punjabi: ਪੰਜਾਬੀ |
| 5 | English (New Zealand) | 25 | Hausa | 45 | Romanian: Română |
| 6 | English (Ireland) | 26 | Hebrew: עברית | 46 | Russian: Русский |
| 7 | English (South Africa) | 27 | Hindi: हिन्दी | 47 | Sinhala: සිංහල |
| 8 | English (India) | 28 | Hungarian: Magyar | 48 | Slovak: Slovenčina |
| 9 | English (Singapore) | 29 | Igbo: Asụsụ Igbo | 49 | Spanish (Spain): Español (España) |
| 10 | Amharic: አማርኛ | 30 | Indonesian: Bahasa Indonesia | 50 | Swahili: Kiswahili |
| 11 | Arabic: العربية | 31 | Italian: Italiano | 51 | Swedish: Svenska |
| 12 | Bengali: বাংলা | 32 | Japanese: 日本語 | 52 | Tamil: தமிழ் |
| 13 | Burmese: မြန်မာ | 33 | Kannada: ಕನ್ನಡ | 53 | Telugu: తెలుగు |
| 14 | Chinese (Simplified): 简体中文 | 34 | Khmer: ខ្មែរ | 54 | Thai: ไทย |
| 15 | Chinese (Traditional): 繁體中文 | 35 | Korean: 한국어 | 55 | Turkish: Türkçe |
| 16 | Czech: Čeština | 36 | Malay: Bahasa Melayu | 56 | Ukrainian: Українська |
| 17 | Danish: Dansk | 37 | Malayalam: മലയാളം | 57 | Urdu: اردو |
| 18 | Dutch: Nederlands | 38 | Marathi: मराठी | 58 | Vietnamese: Tiếng Việt |
| 19 | Filipino | 39 | Nepali: नेपाली | 59 | Yoruba: Yorùbá |
| 20 | Finnish: Suomi | 40 | Norwegian: Norsk bokmål | 60 | Zulu: isiZulu |

- **Follows this computer the first time it opens.** Sheets reads the computer's own language and region (never the internet, an address or any online service) and sets four things: the menu language, the spelling language, the dictation language and a typing font for that language's writing system. Each can be changed under Help, Languages, and a choice the person makes is kept: detection never changes it again. **Use this computer's language** on the same page follows the computer once more. Somebody who already used Sheets before keeps their settings.
- When the computer's language has no menus yet, the menus are in English and the language page says so. Spelling, dictation and the font are still set where this copy has them. Dictate in Sheets has offline speech files for 19 languages (English, Bahasa Indonesia, Bahasa Melayu, Deutsch, Español, Français, Italiano, Nederlands, Polski, Português, Svenska, Tiếng Việt, Türkçe, Русский, Українська, ไทย, 中文, 日本語, 한국어). For any other language, dictation types English and the language page says dictation in that language is not available offline yet.
- The typing font is chosen only from fonts already on this computer, such as Noto Sans Thai, Noto Sans Arabic or Noto Sans JP. A free font that needs a download is only suggested by name; it is downloaded from the Brightdesk-Fonts catalogue only if the person chooses it.
- `src/language-catalogue.json` lists 108 languages: the ones offered by [Microsoft 365 Apps](https://learn.microsoft.com/en-us/microsoft-365-apps/deploy/overview-deploying-languages-microsoft-365-apps) (all 95) and by [Google](https://support.google.com/accounts/answer/32047?hl=en) ([Docs](https://support.google.com/docs/answer/187189?hl=en)), plus Amharic, Burmese, Khmer and seven more kinds of English, which Brightdesk added, with the writing systems a font needs for each. Menus are shown in 65 of them so far (56 translated, such as Portuguese (Portugal) using the Brazilian wording, and 9 kinds of English); the other 43 show English menus until their translations are added. The catalogue marks each translated menu as machine-made and not yet checked by a native speaker. `src/language-detection.js` makes the choices and is tested in `tests/language-detection.test.js` and, in the real window, `tests/language-detection.e2e.test.js`.
- The ribbon always fits the window: when it is narrow, small buttons keep only their icons (their names stay as tips), then whole groups fold into one button that opens them. It does this as soon as the ribbon is drawn, so the page under it stays still and a click lands where it was aimed.
- The ribbon can be collapsed to its tabs and shown again, with the button at the end of the tab row, Ctrl+F1, or by double-clicking a tab. While collapsed, clicking a tab opens its commands over the page until one is used. The choice is remembered.
- The button that leaves the language page says "Back to products" in every language, as it does in English.
- Cells, headings, sheet names and file names stay as you typed them. A heading such as "Date" also stays the same when a menu or pop-up window lists it.
- Formulas keep their English function names, and numbers and dates keep the format of the cell.
- Command search finds a command by its name in the chosen language and by its English name. Keyboard shortcuts are the same in every language.
- **Not yet read by native speakers.** The translations were written by an AI assistant. Corrections are welcome. On 1 January 2027 the wording in 26 languages was run through spelling word lists. That found one Slovak and one Hebrew misspelling, now corrected. A word list finds misspelled words, not wrong meanings.
- Messages are translated too: the notes at the bottom of the window, update messages and the questions Sheets asks in a small window, such as "Delete the worksheet?". A name inside a message, such as a sheet, a cell or an error from the computer, stays as it was written.
- Hover tips are translated too, including the longer button tips, the AutoSum choices (the function name, such as SUM, stays as it is), the analysis tools and the version line under Help. A keyboard shortcut in a tip stays as it is, such as (Ctrl+Shift+E).
- The start page is translated too: every template's name, group, description and list of what is inside, the formula bar, the status bar and the tips on the sheet tabs. The name of a sheet on its tab, and the words inside a workbook made from a template, stay as they are.
- The Print page, the other File pages, the names of all ready-made shapes and the Fonts window are translated too. A shape is found by its name in the chosen language and by its English name. Names of fonts and of their styles stay as they are.
- The font list, the size list and the Fonts window now open in every language. Before, they appeared only in English.
- The windows of the Insert, Formulas, Data, Review and Page Layout tabs are translated too, such as recommended charts, controls, links, the watch window, Goal Seek, joining tables and data analysis.
- The descriptions of the functions are shown in the chosen language. A function is found by its name, by that description and by the English one. Names of functions, such as SUM, are the same in every language.
- The messages that appear while a tool is used, the explanations of error checking and accessibility, the Shortcuts page and the data analysis tools are translated too.
- The filter menu of a column, the menu of a sheet tab with its windows, and the question about changes that are not saved are translated too. The values listed in the filter menu stay as they are in the cells.
- The answers of the Data Analysis tools are written on their new sheet in the chosen language, with the names of the columns as they were typed. An answer keeps the language it was made in.
- The question before the window closes, the list of keyboard shortcuts, dictation, the reason a paste or a new row was refused, and what a screen reader says about charts, pictures, slicers, timelines and page breaks are in the chosen language too. When a file cannot be opened, or a part of it is left out, a plain reason is shown in that language.
- Not translated yet: some short messages with a name or an amount in them, and some descriptions for screen readers.
- **Template search in every language:** a template is found by the words shown in the chosen language, and by its English name.
- **Clearer wording:** the label Colour now names a colour to choose in the eight languages where it meant “in colour”, and the start page calls New by its own name in Greek, Tamil and Urdu.
- **Still in English:** a few messages of the older shared screens.
- In Arabic the window runs from right to left. The cells keep their left-to-right layout, with column A on the left.

The words are in `src/window-words/`, one file for each language, and `src/window-words.js` shows them. The tests fail when a word, or a blank such as `{count}`, is missing.

Brightdesk Sheets is connected to [Brightdesk-Localization](https://github.com/conz20/Brightdesk-Localization), which holds the wording of every Brightdesk product. New words added here reach it each day by themselves. Corrections from translators come back with `npm run words:update`, which changes only `src/window-words/`; run `npm test` afterwards and open a pull request. This is a developer step: the installed product already contains its words and needs no internet for them.

## Fonts and text sizes

The Font and Font size boxes are drop-down lists you can scroll through or type in. Select cells, then choose their font and size from the Home ribbon. Excel workbooks keep both, at any size Excel allows, such as 10.5 or 13.

When words inside one Excel cell have different fonts, sizes, bold, italic, underline or colours, Sheets shows each word in its own look and saves it back to Excel that way; changing the words keeps the looks of the words around the change, and typing a number or formula makes the cell plain. Changing the font, size, bold, italic, underline or colour of whole cells changes every word in them, as Excel does, and Clear formats takes away the words' own looks too. Fill down and Fill right copy the words' own looks along with the words.

While you write in a cell or the formula bar, choose some of its characters and pick a font, size, bold, italic, underline or colour from the Home ribbon, or press Ctrl+B, Ctrl+I or Ctrl+U, and only those characters change, shown in their new look as you write. With the cursor in words you are writing and nothing chosen, the look waits at the cursor and the characters you type next take it, as in Excel; moving the cursor first lets it go. A cell you have only selected, an empty cell, or a number or formula changes as a whole. Pressing Escape while writing in a cell or in the formula bar takes back what you wrote and the looks you gave chosen characters, as in Excel.

Each row grows to fit the largest words in it, and a row height set in an Excel file is kept when the workbook is opened and saved again.

- The list holds about 2,070 free fonts: Google Fonts, Microsoft's open fonts, and fonts from SIL Global, Noto and other publishers. Fonts already on the computer appear too, including Aptos and other Microsoft fonts. Brightdesk never copies or supplies Microsoft's proprietary fonts. When a file asks for Calibri, Cambria, Arial, Times New Roman, Courier New, Georgia or Aptos and the computer does not have it, a built-in free font is drawn instead and the file keeps the name.
- Type the name of a language, in English or as its speakers write it, to see the fonts that suit it. More than 120 languages are listed.
- 160 font families are built in and work offline straight away, with at least one for every language in the list. They include free fonts with the same letter widths as Calibri, Cambria, Arial, Times New Roman, Courier New and Georgia.
- A cloud with a down arrow marks a font that is online. Choose its name to use it straight away while connected; it takes a moment to load each time. Click the cloud to download it: the cloud goes, and the font then also works offline in every Brightdesk product.
- **More fonts…** opens a larger view to preview, compare and install fonts.
- Windows that ask for a name or an answer have their normal size and spacing again. The font window no longer changes them.

The shared code in `src/vendor/brightdesk-fonts` and `src/vendor/brightdesk-type-preview` is copied from those repositories. `src/vendor/fonts-vendored.json` records the exact versions. Change it there, not here.

## Cross-platform consistency

The Windows, macOS and Linux editions use the same approved Brightdesk interface and supported product scope. Shared layout, typography, spacing, component states and navigation follow the [Brightdesk visual and interaction standard](https://github.com/conz20/Brightdesk-suite/blob/main/docs/BRIGHTDESK_VISUAL_STANDARD.md). This product's original icon and approved accent remain the same on every operating system. Only operating-system integrations such as window controls, native file dialogs, keyboard conventions and package formats may adapt to platform conventions. The font tests run on Windows, macOS and Linux for every change to the source or tests (`.github/workflows/font-checks.yml`), and each pull request shows their results. When a document names a Windows or Office font the computer does not have, such as Verdana, Segoe UI, Consolas or Meiryo, a built-in free look-alike is drawn in its place and the document keeps the name. Segoe UI is drawn with Microsoft's own open-licence Selawik, which is built in. Inconsolata, Chakra Petch, Ubuntu Sans, Ubuntu Sans Mono and the Tibetan fonts Jomolhari and Uchen from Google Fonts can now be downloaded as well. Seven more Google Fonts families can be downloaded too: Cal Sans Text UI, Google Sans Gurage, Google Sans Khmer Loopless, Google Sans Lao Loopless, Google Sans Thai Loopless, Metropolitan Line and Sistype. When no font matches what you type in the font box, it says so straight under the box. The full font browser says so too. Typing a size that is not in the size list now says so too.

| Operating system | Configured package targets |
| --- | --- |
| Windows | x64 NSIS installer (.exe) |
| macOS | Universal disk image (.dmg), package installer (.pkg) and archive (.zip) |
| Linux | x64 AppImage (.AppImage) and Debian package (.deb) |

- The Linux installer build installs the ALSA sound headers (`libasound2-dev`) first, because the dictation part is compiled against them.

These are configured build targets, not confirmation that a package has passed its native build, installation, upgrade and removal checks. Each operating system must pass its own release verification before its download is described as available.

**Terms and first launch:** You agree to the Brightdesk Terms and Conditions once. On Windows and macOS the installer shows them, so the product opens straight away afterwards. On Linux `installer/install-linux.sh` shows them, so the product opens straight away afterwards too. A Linux package installed without that script shows them the first time the product opens. The installer check in `scripts/verify-installer.js` follows the same rule. Accept continues; declining or closing the window exits the product.

**Updates and removal:** The approved product version and feature scope must remain aligned across all operating systems. Update packages must come from the same tested release. Native installation and removal controls can differ by operating system, but the expected outcome is consistent: remove the product without silently deleting local project data. Do not claim update, upgrade or uninstall verification for an operating system until its native workflow has passed. When official update delivery is configured, Brightdesk never downloads or installs updates in the background: customers choose **Download update** and then **Install update** themselves.

## Keyboard shortcuts

Press F1 (Fn+F1 on a Mac) to see this list while you work.

| What it does | Mac | Windows | Linux |
| --- | --- | --- | --- |
| **Format cells** |  |  |  |
| Bold | Cmd+B or Cmd+2 | Ctrl+B or Ctrl+2 | Ctrl+B or Ctrl+2 |
| Italic | Cmd+I or Cmd+3 | Ctrl+I or Ctrl+3 | Ctrl+I or Ctrl+3 |
| Underline | Cmd+U or Cmd+4 | Ctrl+U or Ctrl+4 | Ctrl+U or Ctrl+4 |
| Strikethrough | Cmd+5 | Ctrl+5 | Ctrl+5 |
| General number | Cmd+Shift+\` \* | Ctrl+Shift+\` | Ctrl+Shift+\` |
| Number with commas | Cmd+Shift+1 | Ctrl+Shift+1 | Ctrl+Shift+1 |
| Date | Cmd+Shift+3 \* | Ctrl+Shift+3 | Ctrl+Shift+3 |
| Currency | Cmd+Shift+4 \* | Ctrl+Shift+4 | Ctrl+Shift+4 |
| Percentage | Cmd+Shift+5 \* | Ctrl+Shift+5 | Ctrl+Shift+5 |
| Borders | Cmd+Shift+7 | Ctrl+Shift+7 | Ctrl+Shift+7 |
| **Type and fill** |  |  |  |
| Change what is in a cell | Fn+F2 | F2 | F2 |
| Today's date | Cmd+; | Ctrl+; | Ctrl+; |
| The time now | Cmd+Shift+; | Ctrl+Shift+; | Ctrl+Shift+; |
| Copy the cell above | Cmd+' | Ctrl+' | Ctrl+' |
| Fill down | Cmd+D | Ctrl+D | Ctrl+D |
| Fill right | Cmd+R | Ctrl+R | Ctrl+R |
| Put the same thing in every chosen cell | Cmd+Return | Ctrl+Enter | Ctrl+Enter |
| Clear the chosen cells | Fn+Delete | Delete | Delete |
| Tick or untick the chosen boxes | Space | Space | Space |
| **Rows and columns** |  |  |  |
| Insert rows above | Cmd+Shift+= or Cmd++ | Ctrl+Shift+= or Ctrl++ | Ctrl+Shift+= or Ctrl++ |
| Delete rows | Cmd+- | Ctrl+- | Ctrl+- |
| Insert columns on the left | Cmd+Option+= | Ctrl+Alt+= | Ctrl+Alt+= |
| Delete columns | Cmd+Option+- | Ctrl+Alt+- | Ctrl+Alt+- |
| Group rows | Option+Shift+Right | Alt+Shift+Right | Alt+Shift+Right |
| Ungroup rows | Option+Shift+Left | Alt+Shift+Left | Alt+Shift+Left |
| Hide rows | Cmd+9 | Ctrl+9 | Ctrl+9 |
| Show hidden rows | Cmd+Shift+9 | Ctrl+Shift+9 | Ctrl+Shift+9 |
| **Formulas and data** |  |  |  |
| AutoSum | Option+= or Cmd+Shift+T | Alt+= or Ctrl+Shift+T | Alt+= or Ctrl+Shift+T |
| Show formulas or answers | Cmd+\` \* | Ctrl+\` | Ctrl+\` |
| Make a table | Cmd+T or Cmd+L | Ctrl+T or Ctrl+L | Ctrl+T or Ctrl+L |
| Filter | Cmd+Shift+L | Ctrl+Shift+L | Ctrl+Shift+L |
| Spelling | Fn+F7 | F7 | F7 |
| Insert a function | Shift+Fn+F3 | Shift+F3 | Shift+F3 |
| Put $ signs on a reference, or take them off | Fn+F4 | F4 | F4 |
| Column chart of these cells | Option+Fn+F1 | Alt+F1 | Alt+F1 |
| Name manager | Cmd+Fn+F3 | Ctrl+F3 | Ctrl+F3 |
| Arrows from the cells this formula uses | Cmd+\[ | Ctrl+\[ | Ctrl+\[ |
| Arrows to the formulas that use this cell | Cmd+\] | Ctrl+\] | Ctrl+\] |
| Flash Fill | Cmd+E | Ctrl+E | Ctrl+E |
| Open the drop-down list | Option+Down | Alt+Down | Alt+Down |
| Write a comment | Shift+Fn+F2 | Shift+F2 | Shift+F2 |
| Add or change a link | Cmd+K | Ctrl+K | Ctrl+K |
| Open the link in this cell | Cmd+Shift+K | Ctrl+Shift+K | Ctrl+Shift+K |
| Email as text | Cmd+Shift+E | Ctrl+Shift+E | Ctrl+Shift+E |
| **Move and choose** |  |  |  |
| Choose to the top of this block | Cmd+Shift+Up | Ctrl+Shift+Up | Ctrl+Shift+Up |
| Choose to the bottom of this block | Cmd+Shift+Down | Ctrl+Shift+Down | Ctrl+Shift+Down |
| Choose to the left of this block | Cmd+Shift+Left | Ctrl+Shift+Left | Ctrl+Shift+Left |
| Choose to the right of this block | Cmd+Shift+Right | Ctrl+Shift+Right | Ctrl+Shift+Right |
| Next corner of the chosen cells | Cmd+. | Ctrl+. | Ctrl+. |
| Next cell | Up or Down or Left or Right | Up or Down or Left or Right | Up or Down or Left or Right |
| First cell | Cmd+Fn+Left | Ctrl+Home | Ctrl+Home |
| Last cell in use | Cmd+Fn+Right | Ctrl+End | Ctrl+End |
| Top of this block | Cmd+Up | Ctrl+Up | Ctrl+Up |
| Bottom of this block | Cmd+Down | Ctrl+Down | Ctrl+Down |
| Left of this block | Cmd+Left | Ctrl+Left | Ctrl+Left |
| Right of this block | Cmd+Right | Ctrl+Right | Ctrl+Right |
| Choose one more up | Shift+Up | Shift+Up | Shift+Up |
| Choose one more down | Shift+Down | Shift+Down | Shift+Down |
| Choose one more left | Shift+Left | Shift+Left | Shift+Left |
| Choose one more right | Shift+Right | Shift+Right | Shift+Right |
| Choose the column | Ctrl+Space \* | Ctrl+Space | Ctrl+Space |
| Choose the row | Shift+Space | Shift+Space | Shift+Space |
| Choose everything in use | Cmd+A | Ctrl+A | Ctrl+A |
| Go to a cell | Cmd+G or Fn+F5 | Ctrl+G or F5 | Ctrl+G or F5 |
| Find and replace | Cmd+F or Cmd+H | Ctrl+F or Ctrl+H | Ctrl+F or Ctrl+H |
| Macros | Option+Fn+F8 | Alt+F8 | Alt+F8 |
| **Sheets** |  |  |  |
| Next worksheet | Cmd+Fn+Down | Ctrl+Page Down | Ctrl+Page Down |
| Previous worksheet | Cmd+Fn+Up | Ctrl+Page Up | Ctrl+Page Up |
| New sheet | Shift+Fn+F11 or Option+Shift+Fn+F1 | Shift+F11 or Alt+Shift+F1 | Shift+F11 or Alt+Shift+F1 |
| **Everywhere** |  |  |  |
| Save | Cmd+S | Ctrl+S | Ctrl+S |
| Open a file | Cmd+O | Ctrl+O | Ctrl+O |
| Print | Cmd+P | Ctrl+P | Ctrl+P |
| Options | Cmd+, | Ctrl+, | Ctrl+, |
| Undo | Cmd+Z | Ctrl+Z | Ctrl+Z |
| Redo | Cmd+Y | Ctrl+Y | Ctrl+Y |
| Cut | Cmd+X | Ctrl+X | Ctrl+X |
| Copy | Cmd+C | Ctrl+C | Ctrl+C |
| Paste | Cmd+V | Ctrl+V | Ctrl+V |
| Search for a command | Option+Q | Alt+Q | Alt+Q |
| Show or hide the ribbon | Cmd+Fn+F1 | Ctrl+F1 | Ctrl+F1 |
| Move to the next part of the window | Fn+F6 | F6 | F6 |
| Move to the previous part of the window | Shift+Fn+F6 | Shift+F6 | Shift+F6 |
| Save as, or export | Fn+F12 | F12 | F12 |
| Close the window | Cmd+W | Ctrl+W | Ctrl+W |
| Start or stop dictation | Option+\` | Alt+\` | Alt+\` |
| Show this list | Fn+F1 | F1 | F1 |
| Open a tab | No shortcut | Alt and the letter of the tab | Alt and the letter of the tab |

\* macOS normally uses these keys itself. To use them here, turn off the macOS one in System Settings > Keyboard > Keyboard Shortcuts.

Some Linux desktops also keep a few Alt and Ctrl+Alt keys for themselves. You can change those in the settings of the desktop.

## Current first-use workflows

- Import legacy SYLK (`.slk`) spreadsheets as a single worksheet. Import is limited to 50 MB and 250,000 cells; supported values, formulas and basic number-format categories are retained, while column widths are reported as unsupported. Import formatting is preserved in the workbook, and the app displays a notice when unsupported content was skipped.

- Work across multiple worksheets in one workbook: add, switch, rename, reorder and delete sheets. The last worksheet cannot be deleted.
- Use the Name Box to go to a cell, the formula bar to edit values/formulas, and Shift-click to select a rectangular cell range.
- Format selected cells with bold, italic, underline and any font in the Font list. These always come with Sheets: Inter, Roboto, Open Sans, IBM Plex Sans, Playfair Display, Carter One, Archivo and Geist Mono. Aptos families can be referenced when already installed on the device; Aptos is never bundled by Brightdesk and falls back to Inter when missing. XLSX stores the selected family name, not a copy of the font binary.
- Work in the Sheets window: File, Home, Insert, Formulas, Data, Review, View and Help tabs, formula bar, sheet tabs, and a bottom bar with Average, Count, Sum and zoom. Choose Light, Dark or Use system setting in the View tab. The same design is used on Windows, macOS and Linux.
- Right-click a cell for the cell menu, as in Excel: Cut, Copy and Paste, insert or delete rows and columns, clear contents or formats, sort, filter, a comment and a link, with a small formatting bar just above it for text size, number formats, bold, italic, underline, borders, fill and text colour. Each choice does the same as the ribbon's. A right click outside the chosen cells chooses the clicked cell first, so the menu works on the cell under it.
- Right-click a sheet tab to insert, delete, rename, move or copy, colour, hide or unhide a sheet. Double-click a tab to type a new name on it, drag it to move it, and use the round plus or Shift+F11 for a new sheet. Every one of these can be undone. Hidden sheets and tab colours are kept in Excel workbooks.
- Right-click the bottom bar to choose what it shows. Tick or untick cell mode (Ready, Enter or Edit), selected cells, Caps Lock, Num Lock, Scroll Lock, Average, Count, Numerical count, Minimum, Maximum, Sum and zoom. The choice is remembered on this device.
- Turn AutoSave on or off at the top left. When it is off, changes wait for Save, the title bar shows "Not saved", and closing asks whether to save.
- Set the font, size, alignment, borders, fill, text colour and number format of cells. Excel workbooks keep them.
- Dictate in 19 languages into a cell, and choose the language in the dictation bar. Speech becomes text on this computer, with no internet, and no sound is kept. Accuracy differs between languages. If unclear sound makes the speech files repeat themselves, the repeat is typed once. Say "new line" on its own to move to the cell below.
- Open an XLSX, XLSM, XLSB, ODS, CSV, TSV or BDESK file from the computer: double-click it, or right-click it and choose Open with. The workbook you had is put aside first, and Recent brings it back. A program you already use for these files stays the one that opens them.
- Use File for New, Open, Info, Save, Save as, Print, Share, Export and Options. New and Open put the document you had aside, and Recent brings it back. The newest 50 are kept on this computer.
- Print from File or with Ctrl+P. Choose the printer, copies, pages, one or both sides, collating, direction, paper size, margins, pages per sheet and colour, with a preview of the real paper. Choose Save as PDF instead of a printer to keep a file.
- **Help with printing**, next to the Print button, explains the Print page and what to do when a printer is paused, offline or not taking jobs. It works offline and in every language of the window. A PDF that is saved from the Print page replaces an older one only when it is complete.
- The Print page starts with the default printer of the computer and says when a printer is paused or offline. It leaves out colour or two-sided printing when the printer has said it cannot do them, takes margins of your own in centimetres, and opens the printer settings of the computer to add a printer. What comes out of the printer is the same paper as the preview.
- Print the active sheet, the selection or the entire workbook. Every template fits the width of one page. The fit, and row and column headings on paper (View, Paper), are kept with the sheet and in Excel files. The preview can also fit its width. A printer that refuses jobs is named, nothing is said to be sent to it, and a job for a paused or offline printer is said to wait. The state under the printer's name follows the printer after each job, and a printer that is gone says "Not found".
- **Print scaling**: no scaling, fit the sheet on one page, or fit all columns on one page. A sheet is only ever made smaller.
- Printed columns are as wide as on screen. Without scaling, columns that do not fit across the page go on pages of their own, as in Excel, and title columns come back on each of them.
- **Insert and delete rows and columns**: formulas on every sheet, styles, filters and tables follow their cells. **Show formulas**, strikethrough, and **keyboard shortcuts** for moving, choosing, filling and number formats, with the whole list under F1.
- **More keyboard shortcuts**: Alt and a letter opens a tab, choose to the edge of a block, go round the corners of the chosen cells and email the sheet, F12 for Save as or export, Ctrl+W to close, and Alt+` to start dictation.
- Print the active sheet or only the chosen cells.
- Email the chosen cells as text, or save a PDF to attach. Sheets opens your own email program; you choose who it goes to and press Send.
- Find and replace across the sheet, and drag across cells or click a heading to choose them.
- Copy/cut/paste cell ranges using tab/newline clipboard data, fill ranges down/right, and undo/redo supported workbook edits.
- Create named structured tables with Brightdesk green header/banded-row styling; rename or convert supported tables back to ranges.
- Filter worksheet columns with searchable multi-select filter menus, including blanks and combined criteria, and sort records while keeping supported formulas and formatting attached to their data.
- **478 functions**, with XLOOKUP, FILTER, SORT, UNIQUE, LET and LAMBDA. Lists of answers fill the cells below by themselves. Fixed references such as `$A$1` turn with F4, and Shift+F3 opens a searchable list of functions.
- **Charts**: column, stacked column, bar, line, area, pie, doughnut and scatter. They follow their cells, can be moved, resized, saved as a picture and printed, and are saved as real Excel charts.
- **Charts with columns and a line**, and trend lines: straight, exponential, logarithmic, power, curved and moving average, with the equation when you want it. Excel workbooks keep them.
- **Radar, stock, treemap, sunburst, funnel, waterfall, histogram and box charts.** Excel workbooks keep them as charts of their own kind. The last six need Excel 2016 or newer, and other programs show a note in their place.
- **Icons in colour rules**: arrows, traffic lights, flags and more in front of the numbers, with your own limits. Excel workbooks keep them.
- **Pictures** on a sheet: move, resize, describe, print and save in Excel workbooks. Large pictures are made smaller, and all pictures in one workbook can be about 3 MB together.
- **Slicers**: a button for everything in a column, to filter a list that has its headings in row 1. An Excel workbook keeps the filter button, not the slicer.
- **Remove duplicates**, **Text to columns** and **Goal Seek** on the Data tab.
- **Solver** finds the best numbers within the limits you set, such as the most money from the wood and the hours there are. It knows whole numbers, and formulas that are not straight lines.
- **Scenarios** keep several sets of numbers under a name and compare their answers on one sheet. **Data tables** show one answer for many values of one or two cells.
- **Forecast sheet** carries a list of dates and numbers on into the future, finds seasons by itself, and shows how sure it is, with a chart.
- **Advanced filter** with conditions in cells, **subtotals** for each group, and **Consolidate** to add up lists from several sheets.
- **Watch window** keeps cells in sight while you work somewhere else, and **Step by step** shows how a formula gets its answer.
- **Tick boxes** in cells: click, or press Space. Formulas read TRUE or FALSE. Excel workbooks get the TRUE and FALSE.
- **Recommended charts** shows charts that suit the chosen cells, the best first. **PivotCharts** follow their PivotTable when you refresh it.
- **Page breaks** on the View tab shows where each printed page ends. Drag a line, or begin a new page at any row or column. Each sheet keeps its own paper, and Excel workbooks keep the breaks.
- **Headers and footers**: words, the date, the name of the workbook and page numbers on every printed page. **Title rows and columns** come back on every page. **Print area** (View) prints only the cells you chose, with the charts, pictures and shapes on them, until you choose the whole sheet again. Excel workbooks keep all three. An Excel sheet with several print areas is printed whole.
- **Split** shows two parts of one sheet, one above the other or side by side.
- **Group rows and columns** up to seven deep and fold them away with − and +. Alt+Shift+Right groups rows, and Alt+Shift+Left takes the group away. Excel workbooks keep the groups.
- **Names for cells**: type a name in the Name Box, or use the Name manager (Ctrl+F3). Names work in formulas, follow inserted rows and columns, and are kept in Excel workbooks.
- **Formula arrows** show the cells a formula uses (Ctrl+[) and the formulas that use a cell (Ctrl+]), one step further each time, and find where a mistake such as #DIV/0! starts.
- **Shapes, text boxes and diagrams** on a sheet: more than 150 shapes drawn for Brightdesk, words written right in them, and 11 kinds of diagram from a list of words. They go to Excel workbooks as real shapes and come back.
- **Controls** on a sheet: buttons, spinners, sliders, tick boxes, choices and drop-down lists that change a cell, so formulas follow. They never run code. Excel workbooks leave them out and keep the cells.
- **Timelines** for PivotTables: click years, quarters, months or days to see only those dates. Excel workbooks keep the finished table, not the timeline.
- **Themes**: eight sets of colours, some with their own font, for charts, headings, tables and shapes in the whole workbook. Colours you chose yourself stay. Excel workbooks keep the theme.
- **Data analysis** on the Data tab: descriptive statistics, histogram, rank, correlation, covariance, regression, moving average, smoothing, t-tests, z-test, F-test, analysis of variance, Fourier analysis, sampling and random numbers. Each answer goes on a new sheet and does not change by itself. The results were checked against SciPy.
- **Join tables** makes one table out of two sheets or files (Excel, ODS, CSV or Brightdesk): side by side through the columns they have in common, or under each other, with a preview. Files are read on this computer only.
- **Links in cells** (Ctrl+K): to a web page, an email address, or a cell, sheet or name in the workbook. Ctrl+click opens one, and a small card below the cell opens, changes or removes it. Web pages open in your own browser, only when you choose the link. Links follow inserted rows and renamed sheets, are kept in Excel workbooks, and =HYPERLINK works too.
- **Error checking** lists formulas with a mistake, formulas unlike their neighbours, numbers typed over a formula, sums that leave out a number beside them, and amounts that are only words. Each comes with a reason, and most with a button that puts it right.
- **Accessibility check** finds pictures without a description, charts without a title, merged cells, pale words, links called "here", cells with only icons and sheets without a real name, on every sheet.
- **Saved views** keep the filter, hidden rows, groups, frozen lines, zoom, page settings and chosen cell of a sheet under a name. They are kept in Brightdesk files; Excel workbooks leave them out.
- **Files with a password**: save a locked copy as an Excel workbook or a Brightdesk file, and open locked Excel workbooks. The locking happens on this computer. Nobody can open the file without the password, and it cannot be found again.
- **Get data from a file**: text, CSV, JSON and XML. Choose and rename columns, set dates and numbers, leave out empty or repeated rows, keep only some rows and sort, with a preview. Update repeats the same steps with a newer file you choose. Files are read on this computer only.
- **Templates with real pictures**: 24 ready-made workbooks (among them a budget, expenses, savings, a loan, an invoice, a sales report, stock, a timeline, timesheets, a roster, a to-do list, habits, a calendar and grades) with working formulas and charts, on the Home and New pages. Search or choose a group, look at a large picture, then press Create. The pictures are taken from Brightdesk Sheets itself, in light and dark, so they show what opens. They come with the product and work offline. Some carry words or figures from ArtCraft's open-source GridCraft, under the MIT licence; `THIRD_PARTY_NOTICES.md` has the credit.
- **Opens on Home, like Word**: the window starts on the Home page, with a blank file, the template pictures and recent work. Back or Esc goes straight to your work, and File > Options > Start up turns this off. A workbook that you start or open has its chosen cell ready, so you can type straight away. `tests/start-on-home.test.js`, `tests/save-button-look.test.js` and `tests/start-typing.e2e.test.js` cover it.
- **A real picture of the empty file**: on Home and New, the empty file has its own **Start new** row above the templates, with a large picture of what opens, taken from the product itself. The templates follow below it. `npm run templates:pictures blank` takes the picture again.
- **Light pictures, templates that follow your mode**: the template pictures you click on are always the light version, in light and dark mode alike. Once opened, a template follows your mode, so in dark mode it shows dark. Every template also has a dark picture (`-dark.webp`), taken from the product in dark mode by `npm run templates:pictures`. `npm run test:dark` (with `BRIGHTDESK_DARK_E2E=1`) opens a template in the real window in light and dark and checks the cell grid shows dark, the gallery pictures stay light, printing keeps the light look and the saved workbook does not change.
- **Your own templates**: import a template downloaded from Microsoft, Google, Canva or any other site (.xlsx, .xltx, .xlsm or .xltm). It is checked first: the file must really be what its name says, nothing inside may try to escape the file or swell to a huge size, and files holding programs are refused. Macros, ActiveX controls and objects from other programs are removed, and links that would fetch something are dropped. The computer's own virus scanner checks it too where one can be used (Microsoft Defender on Windows, ClamAV on Linux; macOS has none a program can call). A file that fails is moved to a quarantine folder and never opened. Imported templates appear under **Your templates** on the New page with a preview, open as new work and can be removed. They are kept in this product's user-data folder (`Templates/Imported`), apart from the built-in templates, so updates and reinstalling leave them in place, and they work offline. **Find templates online** opens template websites in your web browser; Brightdesk downloads nothing itself. Every installer build checks that an imported template is still there after installing again, after uninstalling and after installing fresh, on Windows, macOS and Linux. The reasons for refusing or changing a template are shown in every language Brightdesk speaks.
- **Options** (Ctrl+comma, or Command+comma on a Mac) is a tab of File that is the same on Windows, macOS and Linux, in light and in dark. It opens with every page as a picture, in groups, and the same pages are in a list on the left, in the order of Word. **Back**, **Forward** and **Show all** are at the top with a search over all the settings. A change is seen at once: **OK** keeps it and **Cancel** puts everything back. **General options** can leave out the tips of buttons, and **Accessibility** can leave keyboard shortcuts out of them, stop animations and play a quiet sound when a button is pressed.
- **Ribbon and toolbar**: under File, Options, **Customise the ribbon** has two lists, as in Word. **Choose commands from** has every button, with the same picture as on the ribbon, and **Your ribbon** has the tabs. A tick shows or hides a tab (Home always stays), the arrows change the order, and **New tab**, **New group**, **Add**, **Remove** and **Rename** make up to 10 tabs of your own. A button on your own tab presses the real one, even when its usual tab is hidden (`tests/own-ribbon.test.js`, `tests/own-ribbon.e2e.test.js`). **Quick Access Toolbar** has two lists, as in Word: **Add** puts a button in the title bar, **Remove** takes it away and the arrows change the order, with room for 20. **Show below the ribbon** moves the toolbar there. **Import/Export** keeps it in a file, and **Reset** brings Save, Undo and Redo back. The three dots next to the toolbar go straight there. The choices are kept on this computer (`tests/two-lists.test.js`, `tests/ribbon-page.test.js`).
- **Controls on the Developer tab**: buttons, spinners, sliders, tick boxes, choices and drop-down lists each have a button there. **Use relative references** makes a new macro start from the chosen cell.
- **Macros**: The macro buttons are on the **Developer** tab. It is hidden until **Developer** is ticked under File, Options, Customise the ribbon or Macros, and then stays on the ribbon until the tick is taken away. Choose **Record macro**, do the steps once, then choose **Stop recording**. **Pause recording** leaves out what you do until you choose **Resume recording**. **Macros** (Alt+F8) runs, changes and deletes them: every step can be moved or removed, and a macro can have a shortcut from Alt+Shift+1 to Alt+Shift+9. It records cells, chosen cells, sheets, ribbon buttons and menus, and the right-click menu of a cell with its small bar. With **Start from the chosen cell**, the same steps are done from wherever you are, and formulas follow. Undo while recording takes the last step out of the macro too, with Ctrl+Z or Cmd+Z, just as it does in the sheet. Undo takes a whole macro back at once, and a step that cannot be done, such as on a protected sheet, stops the macro and says which step it was. A macro is a list of steps, never a program, so it can do nothing that somebody could not do by hand. Macros are kept on this computer and work in every file, and never use the internet. They are not saved in files, and macros inside Office files (VBA) are never run. The names of the macro buttons and messages are in every display language, English (Singapore) too. A step that opens a window waits until the window is closed: what is filled in there is not recorded.
- **Open ODS and XLSB workbooks** with their values, formulas, cell looks, merged cells, groups, names and hidden sheets. Charts and pictures in those files are left out, and a notice says so. They are saved again as Excel or Brightdesk files.
- **Colour rules**, drop-down lists, merged cells, frozen rows and columns, comments and sheet protection. Excel workbooks keep them. Protection stops changes by accident; it is not a password.
- The font boxes change with the rest of the window when you switch between light and dark.
- **A dark workbook in dark mode.** In dark mode the sheet shows dark on screen, with light text, and its colours keep their shade (light and dark swap, like a dark page in Word). Photos keep their real colours. The template pictures you click on stay light, and printing, PDFs and saved files are never changed.
- **Readable filled cells.** Text on a filled cell is dark on a pale fill and white on a deep one, in light and dark mode. This covers formatted tables. A text colour you choose yourself is kept.
- **PivotTables** on a new sheet, small charts inside cells and Flash Fill. An Excel workbook gets the answers of a PivotTable, not a live one, and leaves out the small charts.
- Formula-library groundwork now preserves workbook named ranges and reusable custom functions grouped into local formula modules. The calculation engine can expand these definitions offline. Names have their own manager; an editor for the custom functions is not yet available.
- Save and reopen multi-worksheet Brightdesk projects locally. Import/export multiple worksheets, supported cell styles, named tables and standard AutoFilter ranges through XLSX. CSV remains a single-sheet data exchange.
- When reopening a saved project, restore the workbook's supported cell styles, AutoFilter settings and named-table metadata along with its worksheets. If an import reports unsupported or skipped content, show the user a bounded list of import notices instead of silently treating the import as complete.

The print preview uses PDF.js 6.5.438 from Mozilla (Apache License 2.0), kept in `src/frame/pdfjs/` with its licence. The Print page is the shared one of [Brightdesk-Printing](https://github.com/conz20/Brightdesk-Printing/blob/main/docs/print-page.md), copied into `src/vendor/brightdesk-printing/` and never edited here. On 22 December 2026 real jobs were printed through a Linux print queue and the finished pages were compared with the preview. It has not been tried on Windows or macOS or on a physical printer yet.

**Known boundaries:** This is not full Excel compatibility. VBA macros from Excel, live Excel PivotTables, a customer-facing formula-library editor, data validation other than lists, complex workbook fidelity and complete PowerPoint/Excel round-trip compatibility are not promised. Clipboard paste transfers values/formula text, not cell formatting, and formula adjustment is limited to the supported A1-style subset. CSV does not preserve formatting, multiple worksheets, tables or filter settings.

## Download

The latest desktop installers are published from this repository’s verified release workflow when a release is approved.

| Platform | Installer |
| --- | --- |
| Windows | Windows x64 installer (.exe) |
| macOS | Universal installer (.dmg), package (.pkg) and archive (.zip) |
| Linux | x64 AppImage and Debian package (.deb) |

The complete ten-product desktop suite remains available from [Brightdesk-suite](https://github.com/conz20/Brightdesk-suite).

### Brightdesk Sheets on a Mac

The Mac installers are offered to customers once Apple has approved them and one has opened with no warning on a real Mac. Nobody is asked to change a security setting. macOS asks once for the microphone the first time you dictate. The last screen of the Mac installer appears in the language your Mac uses; any language Brightdesk Sheets does not offer shows English.

A check for updates sends nothing about you, your work or your computer: `tests/update-privacy.test.js` checks this.

## Run from source

Use Node.js **26.15.1**.

The desktop shell uses Electron **45.8.3**. Run `npm ci` to install the exact dependency versions recorded in the lockfile. The lockfile also pins ExcelJS's nested `unzipper` dependency to the patched **0.12.5** release.

    npm ci
    npm start

To build an installer on its native operating system:

    npm run dist:product:mac
    npm run verify:product:mac

Use win on Windows or linux on Linux instead of mac.

## Project structure

- src/ — Brightdesk desktop renderer and product modules.
- `assets/icons/sheets.svg` — original Brightdesk Sheets application icon.
- `assets/previews/sheets-workspace.svg` — vector drawing of the real window.
- scripts/ — build and release verification tools.
- tests/ — automated product and shared-engine tests.

## Related project

[Brightdesk Office Suite](https://github.com/conz20/Brightdesk-suite) brings all ten approved Brightdesk products together in one desktop installer.

## Project identity

Brightdesk is independent and is not affiliated with Microsoft. It uses original product names, code, interface design and artwork.

## CI and installer build cadence

Pull requests and pushes to `main` run the product validation job. Markdown-only changes are excluded from this test workflow because they do not change executable product code; the README freshness check remains responsible for documentation changes.

A scheduled maintenance validation runs every **Monday at 04:17 UTC**. The scheduled run performs product validation on Brightdesk's private macOS ARM64 runner, including release preflight and dependency audit; it does not create desktop installers.

The Windows, macOS and Linux installer matrix remains available through a manual workflow dispatch with `build_installers: true`. Publishing remains a separate opt-in action with `publish_release: true`. This keeps routine checks lighter without removing any operating-system build target or reducing cross-platform release coverage.

The macOS installer is universal: it runs on Apple-chip and Intel Macs. After the installer matrix, a GitHub-hosted Intel Mac (`macos-15-intel`) takes the same macOS installer, checks that its Rust native engine loads there, and installs it, uses it without internet, installs it again and uninstalls it. Each installer also gets a SHA-256 checksum: it is written and checked on the machine that built it, checked again on the Intel Mac, and checked once more before an approved release, which then attaches only the installers and one `SHA256SUMS.txt` file.

## Spreadsheet reference study

The [GridCraft reference study and Brightdesk Sheets roadmap](docs/GRIDCRAFT_REFERENCE_AND_SHEETS_ROADMAP.md) records feature research, the current verified first-use scope, proposed priorities, acceptance evidence and implementation boundaries. It is a development roadmap, not a claim of GridCraft or Excel parity.

The [GridCraft source integration plan](docs/GRIDCRAFT_BRIGHTDESK_INTEGRATION_PLAN.md) records the pinned source, preserved legal notices, selected calculation-engine candidates and the checks required before any imported code is used in the product.

## Documentation freshness

The root README is maintained alongside the product, not as an end-of-project task. Every pull request that changes application code, tests, UI, design assets, screenshots, icons, configuration, dependencies, packaging, or build/release workflows must also update this README in the same pull request. Keep feature status, screenshots and visual references, application icons, setup/build instructions, platform compatibility, and repository links aligned with the latest verified implementation. Describe planned or untested functionality as planned, never as completed. The **README freshness** GitHub Actions check requires a root `README.md` update whenever a pull request or direct push to `main` changes a non-Markdown file; a passing check confirms inclusion, while reviewers remain responsible for checking factual accuracy and current visuals. Dependabot pull requests that only change dependency and workflow files (`package.json`, `package-lock.json`, `Cargo.toml`, `Cargo.lock` and `.github/workflows`) are let through, because Dependabot cannot edit this README; anything else added to them still needs a README update.


## Customer network policy

Once installed, this product uses the internet for two things: to check for, download and install official Brightdesk updates, and to load or download a free font marked with a cloud and arrow when you choose it or open your own work that uses it. Fonts come from the publisher's public files, no account is needed, and nothing you write is sent. A link in a cell opens in your own browser or email program, and only when you choose it. The product does not provide separate in-product installer downloads, customer accounts, passwords, profiles, subscriptions, cloud storage or online services. Normal product work remains local and available offline. Initial installer distribution takes place outside the running product. Spelling checks run locally. Already-installed, integrity-verified dictionaries remain available offline. Entries that are not included in this build are catalogue information only and cannot be downloaded in-product. Future dictionary pack discovery, download and updates must use verified official Brightdesk resources; automatic hybrid fallback and the complete pack catalogue are still pending for this product.

## Shared local JSON storage

The renderer uses the Brightdesk Common-Libs JSON storage helper from a checked-in local copy at `src/vendor/brightdesk-common-libs/json-storage.js`. The helper is loaded before `app.js`, is included in the normal packaged source tree, and makes no network request. Its exact upstream commit and Git blob SHA are recorded in `src/vendor/brightdesk-common-libs/UPSTREAM.json`.

The migration keeps the existing `brightdesk-docs-v3`, legacy `brightdesk-docs-v2` and `brightdesk-app-setup-v1` storage keys. Existing local data is not moved or deleted. The consumer contract tests verify the vendor pin, provenance, script order, compatibility with legacy documents and preservation of malformed stored data for recovery.

## Private CI runner

Pull-request product tests and README checks run on Brightdesk's private macOS ARM64 runner. Routine pull-request verification does not use GitHub-hosted paid runners. Installer matrix builds and release publishing are separate manual workflow actions and are not run by pull-request checks.

## Application identity

The Electron main process validates the configured product ID against the shared ten-product catalogue exported by `src/standalone-downloads.js`. The startup import is covered by `tests/main-product-catalog.test.js`, which guards the approved product list so unsupported IDs cannot enter the product launch path.

## Test discovery

`npm test` uses Node.js 24's built-in automatic test discovery (`node --test`). It runs discovered test files under `tests/`, including newly added regression tests, without maintaining a manually curated file list. Platform-specific installer acceptance must still be run on the relevant native operating system; a macOS test run does not verify Windows or Linux installer behaviour.


### Product folder tests and build output

`npm run repositories:prepare` and its tests copy the repository into product folders. They leave out `rust/target` and the built `native/*.node`, which git never keeps. After `npm run rust:check` the Rust build folder is about 270 MB, and copying it ten times made the tests run past the 15-minute CI limit on 28 December 2026. The Pages check now prepares only the Pages folder (`appIds: ['pages']`).

## Local image preview fallbacks

App Centre preview cards now use a shared Brightdesk placeholder when a local preview image cannot be loaded. The browser component, stylesheet and eight original SVG placeholder files are bundled locally under `src/vendor/brightdesk-design-system/`; they do not use a CDN, remote image service or runtime network request. The `UPSTREAM.json` file records the exact Design System source commit and file hashes. The fallback is for unavailable preview media and is not a verified product screenshot.


## Current development runtime

The Brightdesk Sheets development and release-check runtime is **Node.js 26.15.1 LTS**, aligned across the package, lockfile, runtime setup and GitHub Actions. Customers do not need Node.js installed to use the desktop application.

The desktop application uses Electron **45.8.3** (stable) and electron-builder **26.18.1**. Electron bundles Node.js **24.24.0** internally; that embedded runtime is separate from the Node.js 26.15.1 development runtime. Customers do not need Node.js installed to use the desktop application. Word import previews use Mammoth **1.13.1**. Word export uses the docx library **9.18.0**.

## Imported Microsoft source code

This repository preserves selected original source files from Microsoft's MIT-licensed Fluent UI Web Components library under `src/vendor/microsoft/fluentui-web-components/`. They are being held for engineering review and are not yet loaded by the Brightdesk runtime. Before use, the complete FAST and Fluent UI dependency set must be bundled locally, Brightdesk styling and accessibility reviewed, and product tests passed. See [the Microsoft source import map](docs/MICROSOFT_SOURCE_IMPORT_MAP.md).

For Sheets, selected C# package classes from Microsoft's MIT-licensed Open XML SDK are also preserved under `src/vendor/microsoft/open-xml-sdk/` with the upstream `LICENSE` and `NOTICE`. These are not compiled or integrated into the Electron runtime; the full upstream SDK and its .NET dependencies are larger than the selected source files.

Brightdesk is an independent product; these source imports do not imply Microsoft affiliation.

## Brightdesk Suite launch registration

The standalone installer uses the native identifiers expected by Brightdesk Suite: macOS bundle ID: `org.brightdesk.sheets`, Windows Start Menu shortcut `Programs/Brightdesk/Brightdesk Sheets.lnk`, and Linux desktop entry `org.brightdesk.sheets.desktop`. Native installation and open/close verification is still required on each operating system; configuration alone does not prove an installed application is registered correctly.

## Installer build script

`scripts/build-app.js` starts electron-builder's own CLI with the running Node.js binary rather than `npx` through a shell, so installer builds on Windows also work from folders whose paths contain spaces or shell characters. `tests/build-app-invocation.test.js` covers this.

The installer builder uses `tar` 8.2.3, which fixes the high-severity `tar` notices of December 2026, including those published late in the month. `tar` is a build tool only and is not part of the installed app.

## Offline acceptance

`tests/offline-acceptance.e2e.test.js` opens the real Sheets three times with the network turned off, using a new, empty profile each time. While it runs, `tests/offline/network-recorder.js` blocks every connection the main process or any window tries to make, and records each attempt. Brightdesk Pages and Brightdesk Notes use the same recorder. The Sheets-specific steps are in `tests/offline/product-steps.js`: typing into the next empty cell, and using Find and replace. The test checks that:

- the first-start agreement works without a connection;
- a value typed into a cell is saved without a connection;
- a bundled language pack installs without a connection;
- typing still saves while an update check fails, and the check can be tried again without restarting;
- after closing and reopening Sheets, every value is still there and Find locates it;
- no request carries the workbook, and nothing tries to reach anywhere except the official update locations. In the current run, Sheets made no network attempts at all.

The test needs a display, so `npm test` skips it. To run it on Windows or macOS, use `BRIGHTDESK_OFFLINE_E2E=1 npm run test:offline`. On Linux, put `xvfb-run -a` in front of that command. To keep the evidence files, set `BRIGHTDESK_OFFLINE_REPORT` to a folder. `.github/workflows/offline-acceptance.yml` runs the test on Windows, macOS and Linux for every change to Sheets, and keeps the evidence for 30 days.

The test runs Sheets from its source code.

### Offline acceptance on the installed program

`scripts/verify-installed-acceptance.js` runs the cases of the Brightdesk offline-first test matrix on the program the installer puts in place. `scripts/verify-installer.js` calls it for every installed form (Windows installer, macOS disk image and package, Linux deb package and AppImage), and the installer workflow keeps a report of every case for 30 days (the `Brightdesk-Sheets-offline-evidence-<platform>` files of each run, with `mac-intel` for the Intel Mac). The internet is replaced by a stand-in that refuses requests, or later lets a secure connection begin and hangs up, and keeps the first bytes of each request. Every cell, name, file and folder carries a unique marker word. It checks:

- OF-003: a workbook is typed into the grid. `SUM` and `AVERAGE` formulas show their answers; the heading cell is made bold, given a bundled font and a larger size from the Home ribbon; column A is sorted A to Z with **Sort & filter** and the `SUM` stays the same; **Format as table** makes a named table; the Insert ribbon draws a chart from the cells; column C is filtered to one value with the grid's own filter button; the sheet is renamed; Ctrl+S saves; Find finds the marker. Dictation is started with the bundled speech model on one second of generated sound: it ran and stopped without any network request and gave no words, as expected for a tone. Speech recognition itself is **not verified**, because the test computers have no microphone;
- OF-002 and OF-003 after a sudden stop: the program is ended without warning and opened again, and the name, sheet name, sorted rows, formatting, table, chart, filter and formulas are all still there;
- OF-004: a CSV file is brought in with **Data > From a file**. The test answers the file field in place of the system's Open window, and the product's own "Get data" window puts the rows on a new sheet; a formula over them calculates and Find finds them. "OF-004 export file" then presses Export in the installed program, answers the system's Save window inside the program's main process (reached with `--inspect`, nothing in Sheets changed for the test) and reads the `.xlsx` back from disk with an Excel reader; if the main process cannot be reached, that case is recorded as **not run**;
- OF-005: a change typed 2.5 seconds before the program is ended without warning is still there (Sheets asks for saved work to be written every second), and a template import stopped half way (a `.staging` folder, and a template folder whose description is cut short) is not offered. Sheets keeps workbooks in Chromium's local storage, whose own journal cannot be stopped at a chosen byte from outside. "OF-005 complete template" then imports a whole Excel template through File > New > Import a template, answering the system's Open window the same way, and checks that it is kept while the half-imported one is still not offered;
- OF-005 saving to a file: every Sheets save and export to a file (Brightdesk, Excel, CSV, Word, PowerPoint, web page, text and PDF from File) writes a new file beside the old one, flushes it to the disk and only then gives it the old file's name. `tests/interrupted-save.test.js` stops a save when the file is opened, half way through writing, at the flush and at the rename, and checks each time that the last saved file is unchanged and no unfinished copy is left. Before this, every one of these saves wrote straight over the old file. The PDF made from the Print page still writes directly; it comes from the shared print code of all ten products and will change there;
- OF-007 and OF-008: an optional font download and the update check fail cleanly offline while typing in a cell still saves; after reconnecting, nothing is repeated by itself and asking for new fonts works again without a restart;
- OF-010: the marker words in cells, names, the CSV file name and the customer folders appear in no request, and only the update and Brightdesk-Fonts addresses are asked for;
- OF-011: bundled fonts and language packs work offline and a language that is not provided gives only its own message. A wrong word typed in a text box gets a correction from the right-click menu;
- OF-012: a workbook in the earlier one-sheet storage format opens as a workbook with sheets offline, its formula calculates, and it is saved in the current format. A move stopped half way is not tested: it happens in memory and is written only by the next save.

`tests/installed-acceptance.test.js` proves the stand-in internet catches customer words in an address, a header or the start of a secure connection, and that the answers the check expects are what Sheets' own formula, sort, filter and table code gives. The update check is not yet configured in these builds, so a real update feed failing has not been tested, and the offline-first status stays **In progress**.

The check ends the program at once, like a power cut, and waits until it has really ended. Windows can report an error when a part of the program has just closed by itself; that alone no longer fails the check. `tests/installed-check-clean-up.test.js` proves this, and that a program still running after 15 seconds does fail it.

## Local dependency folder

The `.gitignore` file keeps the locally installed `node_modules/` folder out of the repository, so dependency installs never show up as untracked changes.

### Windows uninstaller patch

`scripts/patch-electron-builder-nsis.js` now expects electron-builder 26.18.1, the version that this repository installs. It previously expected 26.18.0 and stopped the Docker installer build. `tests/nsis-uninstaller-patch.test.js` fails if the two versions differ again.

### Page start-up check

The window stopped loading part-way because several page scripts declared the same names in one shared scope, and part of the Forms markup was missing. Each shared script now keeps its names to itself. `tests/page-startup.test.js` loads every page script from `src/index.html` together, the way the window does, and fails if one script stops another, if a script looks up an element the page lacks, or if the Forms markup is left unclosed. Focus mode no longer stops with an error.

Every label that the window asks for now has English text. Some ribbon labels showed their internal code before, and the start-up test fails if that happens again.

### Spelling dictionaries and the network

On Windows and Linux, Electron's built-in spell checker used to download dictionaries from a Google server when the program opened. `src/spellcheck-network.js` stops that. English word lists (Australia, Canada, United Kingdom and United States) come with Brightdesk Sheets in `src/spelling/` instead, and `src/bundled-spelling.js` puts them where the checker looks. Spelling follows the English of the computer. Windows uses its own list where it has one. macOS uses its own spell checker.

Wrong words are underlined in red while somebody types. A right click in a text box offers up to five corrections, with Cut, Copy and Paste (`src/spelling-menu.js`). There is no "add to dictionary" yet. There are also lists for French, German, Spanish, Italian, Russian, Turkish, Dutch, Swedish, Greek, Persian, Hebrew, Romanian, Danish, Czech, Indonesian, Korean, Norwegian, Polish, Brazilian Portuguese, Slovak, Ukrainian and Vietnamese. Windows checks other languages where it has them. Linux does not. `tests/spelling.e2e.test.js` checks this in the real program, with the offline checks.

The word lists are the files Electron publishes with version 45.8.3 (`src/spelling/files.json` has their SHA-256). The English ones are made from SCOWL. Their licences are beside them.

The lists for French, Italian, Russian, Dutch, Swedish, Persian and Romanian are also the files Electron publishes. Those for German, Spanish, Turkish, Greek, Hebrew and Danish are made from the makers' own files with Chromium's converter, and so are those for Czech, Indonesian, Korean, Norwegian, Polish, Brazilian Portuguese, Slovak, Ukrainian and Vietnamese, from the packages of Ubuntu 24.04. `src/spelling/more-languages.json` has their SHA-256 and licences, `README-more-languages.txt` has the notes of their makers, and the source files are in Brightdesk-Localization. `src/more-spelling.js` puts a list where the checker looks when its language is chosen.

Arabic, Filipino, Finnish, Hungarian, Malay and Urdu are checked by `src/own-spelling.js` on Windows and Linux, because the built-in checker has no good list for them. It runs Hunspell, the engine LibreOffice and Firefox use, in a thread of its own on this computer. `src/own-spelling/` has the engine, the lists and their licences, and each file's SHA-256 is checked before use. With these, 37 of the 60 languages have spelling.

### Saved work after a sudden stop

`src/storage-durability.js` writes saved work to disk every second. Before this, work shown as saved could be lost if the program was forced to stop within a few seconds. Changes from the last second or so can still be lost.

### Long sheets

A sheet of more than 400 rows has every row in its place, but only the rows near the screen have their cells, so it opens and scrolls quickly. Shorter sheets, the page view and the split window draw every cell. `npm run test:offline` checks this in the real window with 10,000 rows.

### A window that stops

If the Sheets window stops working, `src/frame/window-recovery.js` says so and offers **Restart** and **Close**. Before this, the window stayed blank without a word. Restart opens the window again with the saved work. Changes that had not been saved, with AutoSave off, may be lost, and the message says so. After three stops within two minutes, it also says what else to try. The message is in the language chosen for the menus, and in English if those words cannot be read. Nothing is sent anywhere.

`tests/window-recovery.e2e.test.js` stops the real window by force and looks for the saved work afterwards. It runs with the offline acceptance tests.

When a save fails, closing the window says so and keeps it open until the work is saved or the person chooses otherwise.

Saved work that cannot be read is never written over. Brightdesk Sheets keeps the damaged copy on this computer, starts without it, says so in the chosen language and offers to save the copy as a file. The next damaged copy takes its place.

### Language files after an update

The program used to refuse to start when the language file on the computer differed from its own, which every update with new wording would have caused. `src/language-pack-store.js` now replaces that file with the copy inside the program. A changed file is never used.

### Mac install window and Linux software centres

The `.dmg` opens a window in the colours of the Brightdesk Sheets icon. `scripts/make-mac-window.js` draws only the background, from `installer/mac-window/layout.js`; the icon in the window is the product's own. The window still needs to be looked at on a real Mac.

`installer/linux/org.brightdesk.sheets.metainfo.xml` is what Linux software centres show about Brightdesk Sheets. The `.deb` puts it in place. Screenshots and the release date are added when the first version is published.

### Installer icon

The Windows, macOS and Linux installers use the icon files in `installer/icons/`, made from `assets/icons/sheets.svg`. Sizes up to 48 pixels use a simpler drawing, so the icon stays clear on a taskbar. The finished installers still need to be looked at on a real Windows, macOS and Linux computer. The small Brightdesk logo, `src/assets/brand/brightdesk-mark.svg`, matches the new Brightdesk Office Suite icon: the same four panels on a deep ink tile. The 16 and 32 pixel Mac icons are stored in macOS's classic colour and mask form, because macOS can misread PNG pictures at those sizes. `tests/installer-icon.test.js` checks this, and the daily Mac job asks macOS itself to open every size.

### Files opened from the computer

`src/open-from-computer.js` lists the kinds of file Brightdesk Sheets offers to open, and keeps the file that was asked for until the window is ready. Windows and Linux name the file when the program starts; macOS sends it to the program. While Brightdesk Sheets is open, a second file goes to the open window. The window is told only that a file is waiting, so it cannot ask for a file by name.

The installers offer Brightdesk Sheets under Open with and never take a kind of file away from another program: `installer/file-types.nsh` does this on Windows, and `electron-builder.app.config.js` on macOS and Linux. This was tried with the installed program on Linux, from the `.deb` and the AppImage. `scripts/verify-open-file.js` tries it again in the installer checks on Windows, macOS and Linux.

### Recent work

The Files page of the Brightdesk Suite lists what was worked on last. For that, `src/recent-work.js` keeps the title and the time of up to 20 changed pieces of work in the folder `Brightdesk Recent Work`, beside this program's own data folder. The work itself is not copied and nothing leaves the computer. Deleted work is taken off the list.

Opening the program while it is already open now shows the open window. Two copies at once could not both save their work.

### The Sheets window

`src/frame/` holds the shared Brightdesk window: title bar, AutoSave, menus, email, dictation and the question before closing. `src/sheets-window.js` adds the Sheets ribbon, grid and bottom bar. The other Brightdesk products will use the same shared folder.

Dictation uses `sherpa-onnx` 2.0.4 and the Moonshine Tiny English model, a Thai Zipformer model for Thai, and the multilingual Whisper base model for 17 other languages. `scripts/prepare-speech-model.js` fetches the models when Sheets is packaged and refuses anything that does not match the pinned SHA-256 values; Sheets itself never downloads them. On the three real Thai recordings supplied with the Thai model, it got 14% of characters wrong and Whisper base got 78% wrong. That is a small test, and those recordings may favour the Thai model. Dictation has been checked on Linux only, with a recording played through a pretend microphone. Real microphones, Windows, macOS and Australian accents are still to be tested.

If Sheets' own speech files cannot start, Brightdesk Voice takes over for English. It runs the Moonshine model in its own native host, which the installer carries in `native-host/dictation`, and hears the microphone itself, on this computer. `src/frame/speech-backup.js` decides when Voice may help: only for English, and not when the microphone is missing or not allowed. Copies without that folder, such as Intel Macs, keep Sheets' own dictation only. Voice dictation was checked in Brightdesk Voice's own CI on Linux, Windows x64 and Apple Silicon macOS with synthetic speech; it has not been tried inside an installed Sheets yet.


### Readable text

The hint in an empty box follows the colours of the window, so it can be read in light and dark mode (a contrast of at least 4.5 to 1). `tests/readable-text.test.js` checks this.

### Mac microphone permission

A signed Mac build blocks the microphone unless the installer declares it. `installer/entitlements.mac.plist` now does, so dictation and local voice conversion can ask for permission once the installers are signed. This has not been tested in a signed build, because signing credentials are not set up yet.

## Local voice conversion

Brightdesk Sheets opens the shared Brightdesk Voice conversion manager from its own Electron shell. The manager imports compatible local VFRM model packages, records the user's licence and source-voice permission confirmations on this device, selects input/output devices, and starts or stops the native local conversion session. Dictation remains a separate speech-to-text feature.

The installer builds the pinned local RVC CPU host and matching oneDNN THREADPOOL runtime and packages them as native resources. No model weights or voice samples are bundled. Imported model assets have their own licences and consent requirements.

**Rollout status:** part of the current source, not yet in a released installer. Automated checks build the installers with the Voice engine inside on Windows x64, macOS universal and Linux x64. Converting a real voice with a licensed model, microphone and speakers has not been tested yet.

## The former Suite

Brightdesk Sheets is a product of its own. The former Suite's welcome page, product list and product centre have been removed. If saved settings cannot be read, Sheets still opens.

## While the window opens

Nothing is drawn until the Brightdesk Sheets window has started. Before this, the page the window is built from showed for a moment each time the window opened.

## When the Mac checks run

## When the checks run

Every check runs on every change to Brightdesk Sheets, on Windows, on macOS (Apple silicon and an Intel Mac) and on Linux: the tests, and the installers, which are built, installed and used offline, with their voice parts. The same checks also run once a day, early in the morning Sydney time, and in runs started by hand. A release builds and checks its own installers and their voice parts before anything is published. The owner asked for no check to be skipped, so a change can wait longer for GitHub's machines.

### macOS installed-app acceptance

The installed-app acceptance check uses the visible Brightdesk font and size pickers, just as a customer does. It verifies the resulting workbook formatting and sheet rename before proceeding to save and sudden-stop/reopen checks. The named `fix/macos-font-picker-acceptance-2026-12-31` pull request temporarily includes the macOS installer runner so this interaction can be verified on the actual installed macOS build; ordinary pull requests keep the normal Windows/Linux matrix, and scheduled or manually started runs keep all three supported desktop platforms.

### Dependency security note

The build-time `js-yaml` dependency is locked to patched version `4.3.3` to address GHSA-2xrw-5p2q-h55j. Electron Builder remains pinned at `26.18.1`. This is a dependency and lockfile security update only; it does not change the product UI, customer data formats or application workflows.

## Ready to type in straight away

Brightdesk Sheets shows your work before the computer has finished listing its fonts, which can take many seconds. What you type meanwhile stays when the fonts arrive. A file you open by double-clicking it does not wait for the fonts either. `tests/slow-start.e2e.test.js` covers it in the real product. A font list that is open stays open, and a font you have just picked is kept; `tests/font-at-cursor.e2e.test.js` covers that.


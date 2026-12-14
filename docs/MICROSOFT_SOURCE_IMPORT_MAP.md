# Microsoft source import map — Brightdesk Sheets

This document records the Microsoft-published source material being acquired for Brightdesk Sheets. It distinguishes reusable source code from documentation, Office-hosted samples and cloud APIs that are not compatible with Brightdesk's offline desktop requirements.

## Microsoft-first shared source

- Fluent UI Web Components: https://github.com/microsoft/fluentui/tree/master/packages/web-components (MIT; the source snapshot in `src/vendor/microsoft/fluentui-web-components/button/SOURCE_SNAPSHOT.md` contains copied button implementation files and the full licence notice).
- Open XML SDK: https://github.com/dotnet/Open-XML-SDK (MIT; Word, Excel and PowerPoint Open XML processing source; .NET/C#, so not wired into this Electron/Node runtime yet).
- Office Add-in samples: https://github.com/OfficeDev/Office-Add-in-samples (published JavaScript examples, but many require the actual Microsoft Office host).
- Microsoft Office technical specifications: https://learn.microsoft.com/en-us/openspecs/office_standards/ (format and protocol specifications, not proprietary application source code).

## Product-specific source assessment

### Brightdesk Pages
Microsoft Open XML SDK (WordprocessingML / OPC) and OfficeDev Word OOXML sample code. The SDK is MIT-licensed and its C# implementation can be evaluated for a local helper or later port; Office add-in samples require a Word host and are reference-only for Brightdesk.

### Brightdesk Sheets
Microsoft Open XML SDK (SpreadsheetML / OPC) and OfficeDev Excel samples. Use the published source/specifications for workbook, worksheet, styles, shared strings and relationships; do not rely on Office.js or Microsoft Graph at runtime.

### Brightdesk Decks
Microsoft Open XML SDK (PresentationML / OPC) and OfficeDev PowerPoint samples. Use the document-format code and examples as references for slides, layouts, themes and relationships; Office-hosted add-in samples are not standalone runtime code.

### Brightdesk Notes
Microsoft OneNote has published API samples, but the older OneNote sample repository is archived and the service examples require Microsoft account/cloud access. Preserve the Fluent UI source only; do not add cloud sign-in or OneNote service dependencies to Brightdesk Notes.

### Brightdesk Database
Microsoft has not published the complete Access desktop database engine source. Access documentation and format/API references can inform compatibility, but Microsoft does not provide an engine to copy into Brightdesk Database. Keep any future local database engine offline and independently licensed.

### Brightdesk Forms
Microsoft does not publish the complete Microsoft Forms application source. Graph/Forms APIs are remote service interfaces, not an offline form-builder engine. Use Fluent UI controls as reusable building blocks; do not add Microsoft account or cloud dependencies.

### Brightdesk Lists
Microsoft Lists/SharePoint examples and Graph APIs are tied to hosted Microsoft services. They are not a local/offline list application source. Use Fluent UI controls as UI building blocks and build local list storage and filtering without Graph or SharePoint dependencies.

### Brightdesk Planner
Microsoft Planner examples and Graph APIs operate against the Planner service and require network authentication. They cannot be used as the offline Brightdesk Planner engine. Keep them as reference-only; use the copied Fluent UI controls as local UI building blocks.

### Brightdesk To-Do
Microsoft To Do samples and Graph APIs are service-backed and require Microsoft account/cloud connectivity. They are not the source code for a local task manager. Preserve the offline product boundary and use Fluent UI components only as local UI building blocks.

### Brightdesk Workspace
Microsoft Fluent UI Web Components is the most direct reusable Microsoft source for this product: a framework-agnostic component library for web interfaces. The copied button source is a starting snapshot; complete FAST dependencies and integration tests are still required.

## Integration safeguards

- Keep all Brightdesk products fully local/offline. Do not add Microsoft Graph, SharePoint, OneNote service calls, account sign-in, Microsoft-hosted CDNs or telemetry.
- Preserve upstream MIT copyright and licence notices with every copied source file.
- Do not copy Microsoft's proprietary Word, Excel, PowerPoint, Access, OneNote or other unreleased application source. Microsoft's complete proprietary desktop application source is not publicly available.
- Do not copy Microsoft trademarks, product icons, fonts or proprietary assets into Brightdesk branding.
- The Fluent UI source preserved on this repository's main branch is a preserved upstream snapshot only. It is not yet wired into the renderer. FAST dependencies, local bundling, Brightdesk theming, accessibility checks and tests must be completed before runtime use.
- The Open XML SDK is a separate .NET codebase. It must not be added as an untested runtime dependency or bundled with these Electron products without a compatible local integration and full licence review.


## Source files preserved in this repository

The following Microsoft Fluent UI Web Components source families are copied as original files under `src/vendor/microsoft/fluentui-web-components/`:

- **Button:** base class, component class, options, CSS styles and HTML template.
- **Checkbox:** base class, component class, options, CSS styles and HTML template.
- **Dialog:** component class, options, CSS styles, HTML template and definition.
- **Menu:** component class, options, CSS styles, HTML template and definition.
- **Menu item:** component class, options, CSS styles, HTML template and definition required by the menu.
- **Text input:** base class, component class, options, CSS styles and HTML template.
- The shared `LICENSE` file carries Microsoft's MIT licence. Component-level `SOURCE_IMPORT.md` / `UPSTREAM.md` notes point to the upstream source and record dependency and integration constraints.

The following Open XML SDK source is also preserved:

- Open XML SDK: `Packaging/SpreadsheetDocument.cs` and `SpreadsheetDocument.FlatOpc.cs` (selected C# source).

The matching upstream MIT `LICENSE` and `NOTICE` are stored alongside it.

**Integration status:** These imported source files are not wired into Brightdesk's runtime. Fluent UI components require FAST and additional shared patterns/tokens. The selected Open XML classes require the rest of the .NET SDK and are not directly usable by the current Electron/JavaScript runtime. No cloud APIs, CDNs or Microsoft accounts were added. These source acquisitions are merged into Brightdesk Sheets main but remain disconnected from the customer runtime until their full dependency and integration checks are completed.

## Additional Microsoft repositories screened

### Advanced Formula Environment and Excel Labs

- [Advanced Formula Environment](https://github.com/microsoft/advanced-formula-environment) is MIT-licensed, but its repository states that it contains documentation and examples only. Its sample `excel-json.ts` is written for Excel ScriptLab custom functions, returns Excel-specific data types and performs HTTP GET/POST requests. It is not a standalone spreadsheet engine or a reusable Brightdesk runtime.
- [Excel Labs](https://github.com/microsoft/Excel-Labs) is also MIT-licensed, but it is an Office add-in project. Its Advanced Formula Environment depends on the Excel host; its generative-AI function and Agent Mode require external model/Excel service capabilities. Those parts are not included in Brightdesk.
- The reusable concepts were implemented as Brightdesk-owned offline code instead: named ranges, formula modules and reusable custom formula functions. The implementation is in `src/formula-library.js`, is connected to the existing `src/formula.js` calculation engine, is preserved in the workbook model, and has regression tests in `tests/formula-library.test.js`. This is not a copy of Microsoft's proprietary Excel implementation. A customer-facing formula-library editor and full formula-language coverage remain future work.

### Connected Workbooks

- [Microsoft Connected Workbooks](https://github.com/microsoft/connected-workbooks) is an MIT-licensed TypeScript library with real source code for turning HTML tables and data grids into XLSX workbooks and filling pre-existing workbook templates.
- Its online-opening helper uploads the generated file to an Excel-for-the-web endpoint. Its Power Query workbook generation adds Microsoft Data Mashup and query-refresh parts. Those hosted Excel and external-query workflows are excluded from Brightdesk's offline product.
- The remaining grid/header and table-writing helpers overlap with Brightdesk Sheets' existing ExcelJS-based workbook import/export and table code. Copying a second XLSX writer would duplicate functionality and add XML/ZIP dependencies without a demonstrated benefit, so no Connected Workbooks source was added.

### Other screened projects

- [Python in Excel](https://github.com/microsoft/python-in-excel) runs Python calculations in Microsoft's cloud and Anaconda-hosted environment; it is not suitable for offline customer formula evaluation.
- [Data Science Editor for Excel](https://github.com/microsoft/data-science-editor-excel) is an Office add-in that hosts an external editor. It is not a standalone desktop editor.
- [PowerPoint Generator](https://github.com/microsoft/IF-PowerPoint-Generator) and [Presentations](https://github.com/microsoft/presentations) depend on Azure/cloud AI services or hosted infrastructure; they are not reusable offline slide-editor source.
- [PPT-Eval](https://github.com/microsoft/ppteval) is a benchmark that requires OneDrive/PowerPoint Online and external model endpoints, not a customer presentation engine.
- [Monaco Editor](https://github.com/microsoft/monaco-editor) is MIT-licensed browser code-editor source. It may be relevant if Brightdesk later adds an actual code/query editing surface, but the current Sheets, Database and Workspace product scopes do not require a separate code editor. It was not added as an unnecessary dependency.
- [OfficeDev Open XML PowerTools](https://github.com/OfficeDev/Open-Xml-PowerTools) is an archived MIT-licensed codebase. The selected spreadsheet modules were already preserved in the Sheets source-import branch.

## Current repository status

The Fluent UI Web Components snapshot, selected Open XML SDK SpreadsheetML sources and notices are now merged into **Brightdesk Sheets main**. They remain preserved source acquisitions, not runtime integrations. The Brightdesk formula-library implementation is also on main; named-range and custom-function tests pass, the lockfile and release preflight pass, and the high-severity npm audit passes after pinning ExcelJS's nested `unzipper` dependency to `0.12.5`.

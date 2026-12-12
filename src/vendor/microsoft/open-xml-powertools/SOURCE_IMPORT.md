# Microsoft Open XML PowerTools source import — Brightdesk Sheets

Selected original C# source files copied from Microsoft's archived Open-Xml-PowerTools repository.

- Upstream: https://github.com/OfficeDev/Open-Xml-PowerTools/tree/vNext
- Upstream status: archived by Microsoft and no longer maintained; retain as a historical source snapshot and review carefully before use.
- Licence: MIT. The upstream LICENSE is included unchanged in this directory.
- Copied modules: ExcelFormula, SSFormula, SmlDataRetriever, SmlCellFormatter, SmlToHtmlConverter, SpreadsheetWriter, WorksheetAccessor and XlsxTables.
- Product purpose: spreadsheet formula-related helpers, formatted cell/data retrieval, spreadsheet-to-HTML conversion, XLSX writing, worksheet access and table handling.
- Source branch/version: vNext; imported 2026-12-12.

## Integration status

These files are C# source and are not connected to the Electron/JavaScript runtime. They depend on Open XML SDK types and other PowerTools helpers; the copied files are not a standalone spreadsheet engine and do not replace a full calculation engine. Use as actual source material for a future local/offline .NET helper or carefully ported implementation. Do not claim the features are working until the full dependency closure is imported, licence-checked, built and tested.

No Microsoft account, Microsoft Graph, OneDrive, SharePoint, cloud storage, sync, CDN or remote service code is included. Brightdesk's own name, UI, fonts, icons and artwork remain separate.

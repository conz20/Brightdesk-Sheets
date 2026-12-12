# Microsoft Power Fx source intake — Brightdesk Sheets

Upstream: https://github.com/microsoft/Power-Fx/tree/main  
Licence: MIT; the original upstream LICENSE is included in this directory.  
Source snapshot date: 2026-12-12.

Copied original C# source files: Core Engine, TexlParser, DType, TexlFunctionSet, BuiltinFunctionsCore, Interpreter RecalcEngine, EvalVisitor, ParsedExpression, RecalcEngineWorker and RecalcFormulaInfo.

Power Fx is Microsoft's open-source, spreadsheet-like formula language. This source is a candidate for an additional local/offline formula-expression engine; it is not the Excel calculation engine and does not by itself provide Excel's complete formula compatibility. These C# files are source snapshots only and are not connected to Brightdesk Sheets' JavaScript runtime. The project has a broader dependency graph; full dependency closure, local .NET integration, licence review and formula tests are required before use.

No Microsoft account, Power Apps service, Graph, cloud endpoint, OneDrive, SharePoint, file syncing, CDN or remote service code is included. Preserve Brightdesk branding and run any future integration offline.

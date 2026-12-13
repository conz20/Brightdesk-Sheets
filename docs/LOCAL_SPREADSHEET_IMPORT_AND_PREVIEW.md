# Local spreadsheet import and preview

> **Status:** Product implementation brief. It does not assert that these workflows are complete.

## Scope

Brightdesk Sheets owns workbook structure, cell values, formulas, chart data and import/export behaviour. Shared local processing may support file inspection, image previews and recoverable bulk operations.

## Required behaviour

- Import only from a user-selected local file or an explicit local open action.
- Detect file type from content signatures and validate archive/container structure, entry count, size and decompression limits before parsing.
- Keep the original workbook untouched until the import is validated and the user accepts the result.
- Process large imports and exports away from the renderer's main thread; report stages and progress.
- Make long operations cancellable when the current stage can be safely abandoned.
- Use bounded preview resources for embedded images and charts; do not fetch external images or linked data automatically.
- Preserve formulas, formatting, hidden data and supported workbook structures according to the product's documented compatibility rules.
- On failure, retain the previous workbook and provide a clear recovery path.

## Ownership

Sheets owns its workbook model, formula engine, migration rules, supported formats and user-facing status. Common Libraries owns only reusable, product-neutral contracts. Engine may provide native file-signature inspection and local image resizing.

## Acceptance checks

Test corrupt and misleading inputs, large archives, formula preservation, unsupported features, image-size limits, bulk cancellation, progress accuracy, failed import rollback and export portability.
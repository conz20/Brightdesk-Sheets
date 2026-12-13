# Formatting colour palette integration

Brightdesk Design System provides an optional, local formatting palette in `css/formatting-palette.css`. It supplies 242 swatches in 22 hue families for workbook content, not workspace or product branding.

Canonical source: [Brightdesk Design System formatting palette](https://github.com/conz20/Brightdesk-Design-System/blob/main/css/formatting-palette.css).
Reference: [palette API and usage guide](https://github.com/conz20/Brightdesk-Design-System/blob/main/docs/FORMATTING_COLOR_PALETTE.md).

## Sheets use cases

- Cell font colour and fill colour.
- Cell borders and table formatting.
- Chart series and data-point colours.
- Conditional-formatting choices where the user explicitly selects a colour.

## Product rules

- Keep the palette optional; do not replace the application theme or product accent tokens.
- Preserve the selected cell style in the workbook model and supported import/export formats.
- Keep semantic warning, success, error and selection states under product-owned semantic tokens; do not map those states directly to arbitrary formatting colours.
- Provide accessible names and contrast checks for cell foreground/background pairs.
- Do not silently rewrite existing workbook colours when the palette is made available.

This is an integration reference only. It does not claim the colour picker, cell formatting toolbar or chart styling UI has been changed by this documentation update.
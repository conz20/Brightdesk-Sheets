// The right-click menu of a cell, as in Excel: the spelling menu's corrections and Cut, Copy and Paste, then
// inserting and deleting rows and columns, clearing, sorting, filtering, a comment and a link, with the small
// formatting bar just above the menu. Every choice is a command the ribbon already has, so both do the same.
/* global SHEET_TOOLS, SHEET_CARE, sheetNavigation, SHEETS_SIZES, SHEETS_FILLS, SHEETS_COLOURS, sheetRange, sheetWrap, state, activeDoc,
   chooseSheetsRange, changeSheetLines, sortSheetColumn, toggleSheetAutoFilter, applySelectedCellStyle, selectedCellStyle,
   clearSelectedCellStyle, currentSheetRange, recordSheetHistory, persist, refreshSheetAfterFilterableEdit,
   renderToolbar, updateSheetFormulaBar, setStatus, selectedRangeStatus */
(function attachSheetsCellMenu(root, factory) {
  const cellMenu = factory();
  if (typeof module === "object" && module.exports) module.exports = cellMenu;
  if (root) root.BrightdeskSheetsCellMenu = cellMenu;
})(
  typeof globalThis === "object" ? globalThis : this,
  function createSheetsCellMenu() {
    /**
     * The choices after Cut, Copy and Paste, in Excel's order, as [caption, command name] with null for a line
     * between groups. Pure, so it is tested without a window. The words of Filter and New comment follow what
     * the cell has now, as the ribbon's do.
     */
    function choices({
      filterOn = false,
      hasComment = false,
      hasLink = false,
    } = {}) {
      return [
        null,
        ["Insert rows above", "insertRows"],
        ["Insert columns on the left", "insertColumns"],
        ["Delete rows", "deleteRows"],
        ["Delete columns", "deleteColumns"],
        ["Clear contents", "clearContents"],
        ["Clear formats", "clearFormats"],
        null,
        ["Sort A to Z", "sortAscending"],
        ["Sort Z to A", "sortDescending"],
        [filterOn ? "Turn filters off" : "Filter", "filter"],
        null,
        [hasComment ? "Change comment" : "New comment", "comment"],
        [hasLink ? "Change the link" : "Link", "link"],
      ];
    }

    // Empties the chosen cells as Cut does, without touching the clipboard, and can be undone.
    function clearContents() {
      const range = currentSheetRange();
      recordSheetHistory();
      activeDoc().cells = sheetRange.clearRangeValues(
        activeDoc().cells || [],
        range,
      );
      persist();
      refreshSheetAfterFilterableEdit();
      renderToolbar();
      updateSheetFormulaBar();
      setStatus(selectedRangeStatus("Cleared", range));
    }

    const commands = {
      insertRows: () => changeSheetLines("insert", "row"),
      insertColumns: () => changeSheetLines("insert", "column"),
      deleteRows: () => changeSheetLines("delete", "row"),
      deleteColumns: () => changeSheetLines("delete", "column"),
      clearContents: () => clearContents(),
      clearFormats: () => clearSelectedCellStyle(),
      sortAscending: () => sortSheetColumn(false),
      sortDescending: () => sortSheetColumn(true),
      filter: () => toggleSheetAutoFilter(),
      comment: () => SHEET_TOOLS.writeComment(),
      link: () => SHEET_CARE.linkDialog(),
    };

    // What the clicked cell has now, for the words of Filter, New comment and Link.
    function cellState() {
      const { row, col } = state.selectedCell || {};
      // The same lookups as the ribbon's Review and Insert tabs, so the words always match theirs.
      const address = sheetNavigation.formatCellAddress(row, col);
      return {
        filterOn: Boolean(activeDoc().autoFilter?.enabled),
        hasComment: Boolean(activeDoc().extras?.comments?.[address]),
        hasLink: Boolean(SHEET_CARE.linkAt?.(row, col)),
      };
    }

    // As in Excel, a right click outside the chosen cells chooses the clicked cell, so the menu never works on
    // cells somewhere else. Inside them, all of them stay chosen.
    function chooseClicked(cell) {
      const row = Number(cell.dataset.row);
      const col = Number(cell.dataset.col);
      const { top, left, bottom, right } = currentSheetRange();
      if (row >= top && row <= bottom && col >= left && col <= right) return;
      chooseSheetsRange({ top: row, left: col, bottom: row, right: col });
    }

    /**
     * The choices the right-click menu adds for a cell of the grid, or none when the click was elsewhere.
     * Each is { caption, run } or { divider: true }.
     */
    function items(target) {
      if (typeof document === "undefined" || !target?.closest?.(".grid-cell"))
        return [];
      if (!target.closest("#sheet-wrap")) return [];
      chooseClicked(target.closest(".grid-cell"));
      startBar();
      return choices(cellState()).map((entry) =>
        entry
          ? { caption: entry[0], run: commands[entry[1]] }
          : { divider: true },
      );
    }

    // The formatting bar above the menu: Excel's quick choices, made with the frame's tool like the ribbon's.
    function fillBar(bar) {
      const { tool, menu } = window.BrightdeskFrame;
      const style = selectedCellStyle();
      const step = (direction) => {
        const now = selectedCellStyle().fontSize || 11;
        const next =
          direction > 0
            ? SHEETS_SIZES.find((value) => value > now)
            : SHEETS_SIZES.findLast((value) => value < now);
        if (next) applySelectedCellStyle({ fontSize: next });
      };
      tool(bar, { mark: "A+", caption: "Larger text", action: () => step(1) });
      tool(bar, {
        mark: "A−",
        markClass: "is-small",
        caption: "Smaller text",
        action: () => step(-1),
      });
      for (const [mark, caption, value] of [
        ["$", "Currency", "currency"],
        ["%", "Percentage", "percent"],
        [",", "Number with commas", "number"],
      ])
        tool(bar, {
          mark,
          caption,
          pressed: style.numberFormat === value,
          action: () =>
            applySelectedCellStyle({
              numberFormat:
                selectedCellStyle().numberFormat === value ? "general" : value,
            }),
        });
      for (const [mark, caption, key] of [
        ["B", "Bold", "bold"],
        ["I", "Italic", "italic"],
        ["U", "Underline", "underline"],
      ])
        tool(bar, {
          mark,
          markClass: `is-${key}`,
          caption,
          pressed: style[key] === true,
          action: () =>
            applySelectedCellStyle({ [key]: !selectedCellStyle()[key] }),
        });
      tool(bar, {
        icon: "borders",
        caption: "Borders",
        pressed: style.border === "all",
        action: () =>
          applySelectedCellStyle({
            border: selectedCellStyle().border ? null : "all",
          }),
      });
      const paint = (caption, colours, key) => (button) =>
        menu(
          button,
          caption,
          colours.map(([name, value]) => ({
            caption: name,
            swatch: value,
            pick: () => applySelectedCellStyle({ [key]: value }),
          })),
          "bd-menu-colours",
        );
      tool(bar, {
        icon: "fill",
        caption: "Fill colour",
        action: paint("Fill colour", SHEETS_FILLS, "fill"),
      });
      tool(bar, {
        mark: "A",
        markClass: "is-coloured",
        caption: "Text colour",
        action: paint("Text colour", SHEETS_COLOURS, "color"),
      });
    }

    // Starts the bar on the grid the first time a cell is right-clicked: app.js, which makes the grid, loads
    // last. The bar shows only from the right-click menu, never on its own, because choosing cells is not
    // choosing words.
    let barStarted = false;
    function startBar() {
      if (
        barStarted ||
        typeof sheetWrap === "undefined" ||
        !window.BrightdeskMiniToolbar
      )
        return;
      barStarted = true;
      window.BrightdeskMiniToolbar.start({
        editor: sheetWrap,
        fill: fillBar,
        chosenBox: () => null,
      });
    }

    return Object.freeze({ choices, items, fillBar });
  },
);

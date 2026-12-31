"use strict";
// Why a file could not be opened, in one of a few plain sentences that every language has.
// The exact technical reason is for the log only: some of them come from the zip and Excel readers.
const PROBLEMS = Object.freeze({
  size: "The file is over the 50 MB limit.",
  cells:
    "This file holds more than 250,000 cells, which is the most a workbook can hold.",
  sheets:
    "This file has more than 256 sheets.",
  kind: "This kind of file cannot be opened. Choose an XLSX, XLSM, XLSB, ODS, CSV, TSV, SYLK or BDESK file.",
  locked:
    "This file is locked with a password or saved in an old format. Open it in its own program, remove the password and save it again, then import it.",
  damaged: "The file is damaged or incomplete.",
  other: "This file could not be imported.",
});

function fileProblem(error) {
  const reason = String(error?.message ?? "");
  // The computer could not read it: it was moved, it is in use, or this person may not open it.
  if (/^E[A-Z]+$/.test(error?.code ?? "")) return PROBLEMS.other;
  if (
    error?.code === "UNKNOWN_LOCK" ||
    /^This ODS file has a password/.test(reason)
  )
    return PROBLEMS.locked;
  if (/^Brightdesk cannot open /.test(reason)) return PROBLEMS.kind;
  if (/250,000-cell/.test(reason)) return PROBLEMS.cells;
  if (/256-worksheet/.test(reason)) return PROBLEMS.sheets;
  if (/\b50 MB\b/.test(reason)) return PROBLEMS.size;
  if (
    /damaged|invalid|not valid|not an? |duplicate|central directory|corrupted|end of data/i.test(
      reason,
    )
  )
    return PROBLEMS.damaged;
  return PROBLEMS.other;
}

module.exports = { PROBLEMS, fileProblem };

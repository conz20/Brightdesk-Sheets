"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const css = fs.readFileSync(
  path.join(__dirname, "..", "src", "sheets-window.css"),
  "utf8",
);

// The block of CSS inside the first "@media screen { ... }", which turns the workbook dark.
const screenBlock = () => {
  const start = css.indexOf("@media screen {");
  assert.notEqual(
    start,
    -1,
    "the dark workbook rules must sit inside @media screen",
  );
  let depth = 0;
  for (let i = css.indexOf("{", start); i < css.length; i += 1) {
    if (css[i] === "{") depth += 1;
    if (css[i] === "}" && --depth === 0) return css.slice(start, i + 1);
  }
  throw new Error("unclosed @media screen block");
};

test("dark mode shows the workbook dark on screen", () => {
  assert.match(
    screenBlock(),
    /html\.bd-sheets\.bd-dark \.sheet-wrap \{ filter: invert\(\.9\) hue-rotate\(180deg\); \}/,
  );
});

test("pictures in a dark workbook are swapped back so photos keep their colours", () => {
  assert.match(
    screenBlock(),
    /bd-dark \.sheet-wrap :is\(img, video, picture\) \{ filter: invert\(1\) hue-rotate\(180deg\); \}/,
  );
});

test("light mode, printing and PDFs never get the dark filter", () => {
  const outside = css.replace(screenBlock(), "");
  assert.doesNotMatch(
    outside,
    /\.sheet-wrap[^{]*\{[^}]*filter:\s*invert/,
    "the workbook may only be inverted inside @media screen",
  );
});

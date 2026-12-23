"use strict";

// Every template has a light and a dark picture, taken from the product itself in each mode.
// The gallery shows the light ones; the dark ones show how the template looks once opened in dark mode.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const settings = require("../scripts/template-picture-settings");
const { pictureName } = require("../src/frame/template-gallery");

const FOLDER = path.join(__dirname, "../src/template-pictures");

test("the pictures are taken in light and in dark", () => {
  assert.deepEqual(settings.themes, ["light", "dark"]);
});

test("the dark pictures choose dark the way the product does", () => {
  for (const theme of ["light", "dark"]) {
    const stored = {};
    const marks = new Set(theme === "light" ? ["bd-dark"] : []);
    const context = {
      localStorage: { setItem: (key, value) => (stored[key] = value) },
      document: {
        documentElement: {
          classList: {
            toggle: (name, on) => (on ? marks.add(name) : marks.delete(name)),
          },
        },
      },
    };
    vm.runInNewContext(settings.theme(theme), context);
    assert.equal(stored["brightdesk-window-theme"], theme);
    assert.equal(marks.has("bd-dark"), theme === "dark");
  }
});

test("every template and the empty workbook have a -dark.webp picture", () => {
  const ids = [...settings.items, { id: "blank" }];
  for (const item of ids) {
    for (let number = 1; number <= (item.pictures || 1); number += 1) {
      const name = pictureName(item, { number, dark: true });
      assert.ok(fs.existsSync(path.join(FOLDER, name)), `${name} is missing`);
    }
  }
});

test("the gallery always shows the light picture", () => {
  assert.equal(pictureName({ id: "invoice" }), "invoice.webp");
  const gallery = fs.readFileSync(
    path.join(__dirname, "../src/frame/template-gallery.js"),
    "utf8",
  );
  const create = gallery.slice(gallery.indexOf("function create("));
  assert.doesNotMatch(
    create,
    /pictureName\([^)]*dark\s*:/,
    "the gallery must not pick a dark picture",
  );
});

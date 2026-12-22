#!/usr/bin/env node
"use strict";

// Starts the packaged program itself, without a window, and has it load the Rust engine through the product's own
// loader. This proves the module in the package, its place, its architecture and Electron all fit together.
// The fixtures are made up, and nothing uses the network.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const root = path.resolve(__dirname, "..");
const { brightdeskAppId: APP_ID } = require("../package.json");

const search = (engine) => {
  assert.deepEqual(
    Array.from(
      engine.searchTextMatchesPacked(
        "report",
        "Prepare REPORT\0review notes\0report due",
      ),
    ),
    [0, 2],
  );
};
const parse = (engine) => {
  assert.deepEqual(
    engine.parseDelimited(
      'Name,Note\r\nAda,"hello, world"\r\nSam,"said ""hi"""',
      ",",
    ),
    [
      ["Name", "Note"],
      ["Ada", "hello, world"],
      ["Sam", 'said "hi"'],
    ],
  );
};
const PRODUCTS = {
  sheets: { name: "Brightdesk Sheets", check: parse },
  database: { name: "Brightdesk Database", check: parse },
  forms: {
    name: "Brightdesk Forms",
    check: (engine) =>
      assert.equal(
        engine
          .encodeCsvFile([
            ["Name", "Note"],
            ["Ada", "=1,2"],
          ])
          .toString("utf8"),
        '\uFEFFName,Note\r\nAda,"\'=1,2"',
      ),
  },
  lists: { name: "Brightdesk Lists", check: search },
  planner: { name: "Brightdesk Planner", check: search },
  todo: { name: "Brightdesk To Do", check: search },
  loop: { name: "Brightdesk Workspace", check: search },
};

function onlyFile(directory, matches, what) {
  const found = fs
    .readdirSync(directory)
    .filter((name) => matches(name, path.join(directory, name)));
  if (found.length !== 1)
    throw new Error(
      `Expected one ${what} in ${directory}, found ${found.length}.`,
    );
  return path.join(directory, found[0]);
}

function packagedProgram(
  platform,
  appId = APP_ID,
  output = path.join(root, "release", "apps", appId),
) {
  const product = PRODUCTS[appId];
  if (!product) throw new Error("The product identity is missing.");
  if (platform === "mac") {
    const contents = path.join(
      output,
      "mac-universal",
      `${product.name}.app`,
      "Contents",
    );
    return {
      program: path.join(contents, "MacOS", product.name),
      resources: path.join(contents, "Resources"),
    };
  }
  if (platform === "win") {
    const directory = path.join(output, "win-unpacked");
    return {
      program: path.join(directory, `${product.name}.exe`),
      resources: path.join(directory, "resources"),
    };
  }
  if (platform === "linux") {
    const directory = path.join(output, "linux-unpacked");
    // Electron's own program is by far the largest file that can be started.
    const program = onlyFile(
      directory,
      (name, file) => {
        const stat = fs.statSync(file);
        return (
          stat.isFile() &&
          !name.includes(".") &&
          (stat.mode & 0o111) !== 0 &&
          stat.size > 50 * 1024 * 1024
        );
      },
      "Linux program",
    );
    return { program, resources: path.join(directory, "resources") };
  }
  throw new Error("Choose win, mac or linux.");
}

// Runs inside the packaged program.
function checkInside(resources, report) {
  const engine = require(
    path.join(resources, "app.asar", "src", "rust-engine.js"),
  );
  const info = engine.engineInfo();
  const native =
    typeof info === "string" ? engine.available === true : info.native === true;
  assert.equal(native, true, "The packaged product fell back to JavaScript.");
  PRODUCTS[APP_ID].check(engine);
  fs.writeFileSync(
    report,
    JSON.stringify({
      info,
      electron: process.versions.electron,
      arch: process.arch,
      platform: process.platform,
    }),
  );
}

function verifyPackagedNativeEngine(platform) {
  const { program, resources } = packagedProgram(platform);
  for (const file of [
    program,
    path.join(resources, "app.asar"),
    path.join(
      resources,
      "app.asar.unpacked",
      "native",
      "brightdesk_engine.node",
    ),
  ]) {
    if (!fs.existsSync(file))
      throw new Error(
        `The packaged ${PRODUCTS[APP_ID].name} is missing: ${file}`,
      );
  }
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "brightdesk-packaged-"));
  const report = path.join(folder, "report.json");
  try {
    const run = spawnSync(
      program,
      [__filename, "--inside", resources, report],
      {
        cwd: folder,
        encoding: "utf8",
        timeout: 120_000,
        env: {
          ...process.env,
          ELECTRON_RUN_AS_NODE: "1",
          BRIGHTDESK_REQUIRE_NATIVE_ENGINE: "1",
        },
      },
    );
    if (run.error) throw run.error;
    if (run.status !== 0 || !fs.existsSync(report)) {
      throw new Error(
        `The packaged ${PRODUCTS[APP_ID].name} could not use its Rust engine (exit ${run.status}).\n${run.stdout}\n${run.stderr}`,
      );
    }
    const result = JSON.parse(fs.readFileSync(report, "utf8"));
    assert.ok(
      result.electron,
      "The check must run inside the packaged Electron program.",
    );
    console.log(
      `Verified the Rust engine inside the packaged ${PRODUCTS[APP_ID].name} on ${platform}: ${JSON.stringify(result)}`,
    );
    return result;
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
}

if (require.main === module) {
  try {
    if (process.argv[2] === "--inside")
      checkInside(process.argv[3], process.argv[4]);
    else verifyPackagedNativeEngine(process.argv[2]);
  } catch (error) {
    console.error(error.stack || error.message);
    process.exitCode = 1;
  }
}

module.exports = { packagedProgram, verifyPackagedNativeEngine };

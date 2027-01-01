'use strict';

// Macros in a real Brightdesk Sheets window, with real typing and clicks and with the network off
// (tests/macros/driver.js does the work).
// It needs a display, so it runs with the offline acceptance checks:
//   BRIGHTDESK_OFFLINE_E2E=1 npm run test:offline        (Windows, macOS)
//   BRIGHTDESK_OFFLINE_E2E=1 xvfb-run -a npm run test:offline   (Linux)

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const enabled = process.env.BRIGHTDESK_OFFLINE_E2E === '1';

test('a macro is recorded and does the same work again, offline', { skip: !enabled && 'set BRIGHTDESK_OFFLINE_E2E=1 to run it in a real window' }, () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'sheets-macros-'));
  try {
    const profile = path.join(folder, 'profile');
    fs.mkdirSync(profile);
    const resultFile = path.join(folder, 'result.json');
    const args = ['--disable-gpu', path.join(__dirname, 'macros', 'driver.js')];
    if (process.platform === 'linux' && process.getuid?.() === 0) args.unshift('--no-sandbox');
    const run = spawnSync(require('electron'), args, {
      encoding: 'utf8',
      timeout: 180000,
      env: {
        ...process.env,
        HOME: profile,
        BRIGHTDESK_MACROS_PROFILE: profile,
        BRIGHTDESK_MACROS_RESULT: resultFile
      }
    });
    assert.ok(
      fs.existsSync(resultFile),
      `Sheets did not finish (exit ${run.status}, signal ${run.signal}).\n${(run.stderr || '').split('\n').slice(-15).join('\n')}`
    );
    const { error, problems, requests, steps } = JSON.parse(fs.readFileSync(resultFile, 'utf8'));
    assert.equal(error, undefined, error);
    assert.deepEqual(problems, []);
    assert.deepEqual(requests, [], 'nothing leaves this computer');
    // The Developer tab is hidden until it is turned on, stays after a restart, and goes when it is turned off.
    assert.equal(steps.tabsAtFirst.includes('Developer'), false);
    const at = steps.tabsOn.indexOf('Developer');
    assert.deepEqual([steps.tabsOn[at - 1], steps.tabsOn[at + 1]], ['View', 'Help']);
    assert.deepEqual(steps.tabsAfterRestart, steps.tabsOn);
    assert.deepEqual(steps.developerTools.slice(0, 3), [
      ['Macros', false],
      ['Record macro', false],
      ['Pause recording', true]
    ]);
    assert.equal(steps.tabsOff.includes('Developer'), false);
    assert.equal(steps.listWhileHidden, 'Macros', 'Alt+F8 opens the list while the tab is hidden');
    assert.equal(steps.isRelative, true, 'a new macro starts from the chosen cell');
    assert.deepEqual(steps.controls, [
      ['button', 'Button'],
      ['spinner', 'Spinner (up and down)'],
      ['slider', 'Slider'],
      ['tick', 'Tick box'],
      ['choices', 'Choose one'],
      ['list', 'Drop-down list']
    ]);
    assert.deepEqual(
      steps.paused.steps.map(step => [step.do, step.col, step.value]),
      [
        ['cell', 0, 'kept'],
        ['cell', 2, 'also']
      ]
    );
    const rows = (cells, count) => cells.slice(0, count).map(row => row[0]);
    const work = ['Sales', '5', '=A2*2'];
    assert.deepEqual(rows(steps.recorded.cells, 3), work);
    // The shortcut writes the cells and gives A1 its looks, and one Undo takes all of it back.
    assert.deepEqual(rows(steps.ran.cells, 3), work);
    assert.deepEqual([steps.ran.styles.A1.bold, steps.ran.styles.A1.fill], [true, '#B7DFC8']);
    assert.equal(steps.ran.shown, 'Done');
    assert.deepEqual([steps.undone.cells.flat().filter(Boolean), steps.undone.styles], [[], {}]);
    assert.deepEqual(rows(steps.redone.cells, 3), work);
    // Bold makes a cell bold. A second run does not take it away.
    assert.equal(steps.again.styles.A1.bold, true);
    // From the chosen cell, C5, the formula follows.
    assert.deepEqual([steps.relative.cells[4][2], steps.relative.cells[5][2]], ['7', '=C5*2']);
    assert.deepEqual(steps.shown, ['Cell A1: Sales', 'Cell A2: 5', 'Cell A3: =A2*2', 'Go to A1', 'Bold ✓', 'Fill colour › Green']);
    assert.deepEqual(
      steps.changed.macros.map(macro => macro.name),
      ['Title row']
    );
    // What was undone while recording is not in the macro.
    assert.deepEqual(steps.careful.steps, [{ do: 'cell', row: 8, col: 0, value: 'right' }]);
    // A locked sheet stops the macro and keeps its words.
    assert.equal(steps.locked.cells[0][0], 'mine');
    assert.equal(steps.locked.shown, 'Title row stopped at step 1');
    // The right-click menu and its small bar are recorded too, and the macro does all of it again.
    const { steps: menuSteps } = steps.menu.macros.find(macro => macro.name === 'Menu');
    assert.deepEqual(
      menuSteps.filter(step => step.do !== 'cells').map(step => [step.do, step.name, step.item ?? step.on]),
      [
        ['press', 'Bold', true],
        ['pick', 'Fill colour', 'Green'],
        ['key', 'Clear contents', undefined],
        ['pick', 'Insert', 'Insert rows above']
      ]
    );
    // C3 was chosen before each right click. The menu works on the cell that was clicked and leaves C3 alone.
    for (const done of [steps.menu, steps.menuRan]) {
      assert.deepEqual(
        done.cells.slice(0, 4).map(row => [0, 1, 2].map(at => row[at] || '')),
        [
          ['one', '', ''],
          ['', '', ''],
          ['three', 'four', ''],
          ['', '', 'keep']
        ]
      );
      assert.deepEqual([done.styles.A1.bold, done.styles.A1.fill], [true, '#B7DFC8']);
    }
    assert.equal(steps.menuRan.shown, 'Done');
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
});

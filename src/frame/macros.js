// Macros for a Brightdesk window: record what somebody does, then do it again. Sheets, Pages and Decks use this same file.
// A macro is a list of steps, never a program. A step presses a button the window already has, writes words, or chooses a
// place, so a macro can do nothing its owner could not do by hand. Macros are kept on this computer, never in a document,
// so a file from somebody else cannot bring one along.
((root, factory) => {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BrightdeskMacros = api;
})(typeof window === 'undefined' ? globalThis : window, () => {
  'use strict';

  /* ---------- the list of macros, without the window ---------- */
  const LIMITS = Object.freeze({
    macros: 200,
    steps: 2000,
    name: 60,
    words: 20000,
    size: 1048576
  });
  const KEYS = Object.freeze(Array.from({ length: 9 }, (_, at) => `Alt+Shift+${at + 1}`));

  const isText = (value, longest) => typeof value === 'string' && value.length <= longest;
  const isName = value => isText(value, 200) && value.trim() !== '';
  const isCount = value => Number.isInteger(value) && value >= 0 && value <= LIMITS.size;
  const isTimes = value => isCount(value) && value > 0;
  const isButton = step => isText(step.tab, 60) && isName(step.name) && isCount(step.nth);
  // What a step of each kind must hold. Anything else in a saved list is left out when it is read.
  const KINDS = Object.freeze({
    press: step => isButton(step) && (step.on === undefined || typeof step.on === 'boolean'),
    pick: step => isButton(step) && isText(step.item, 200) && isCount(step.at),
    set: step => isButton(step) && (typeof step.value === 'boolean' || isText(step.value, 500)),
    key: step => isName(step.name),
    cells: step => [step.top, step.left, step.bottom, step.right].every(isCount) && step.top <= step.bottom && step.left <= step.right,
    cell: step => isCount(step.row) && isCount(step.col) && isText(step.value, LIMITS.words),
    sheet: step => isName(step.name),
    write: step => isText(step.text, LIMITS.words) && step.text !== '',
    erase: step => ['character', 'word'].includes(step.by) && typeof step.back === 'boolean' && isTimes(step.times),
    move: step =>
      ['character', 'word', 'line', 'lineboundary', 'documentboundary', 'all'].includes(step.by) &&
      typeof step.back === 'boolean' &&
      typeof step.extend === 'boolean' &&
      isTimes(step.times),
    slide: step => Number.isInteger(step.by) && step.by !== 0 && Math.abs(step.by) <= LIMITS.size,
    objects: step => Array.isArray(step.list) && step.list.length <= 500 && step.list.every(isCount),
    part: step => ['title', 'body', 'notes'].includes(step.part) && isText(step.text, LIMITS.words),
    words: step => isCount(step.at) && isText(step.text, LIMITS.words)
  });
  const isStep = step => Boolean(step) && typeof step === 'object' && Object.hasOwn(KINDS, step.do) && KINDS[step.do](step) === true;
  const cleanName = value => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, LIMITS.name) : '');
  const sameName = (one, other) => one.toLocaleLowerCase() === other.toLocaleLowerCase();

  // Reads the saved list. A macro with a step that is not known is left out whole: half a macro could do harm.
  function read(raw) {
    let saved;
    try {
      saved = typeof raw === 'string' ? JSON.parse(raw) : raw;
    } catch {
      return [];
    }
    if (saved?.version !== 1 || !Array.isArray(saved.macros)) return [];
    const list = [];
    for (const item of saved.macros) {
      if (list.length >= LIMITS.macros) break;
      const name = cleanName(item?.name);
      if (!name || list.some(other => sameName(other.name, name))) continue;
      if (!Array.isArray(item.steps) || !item.steps.length || item.steps.length > LIMITS.steps || !item.steps.every(isStep)) continue;
      const start = isCount(item.start?.row) && isCount(item.start?.col) ? { row: item.start.row, col: item.start.col } : null;
      const keys = KEYS.includes(item.keys) && !list.some(other => other.keys === item.keys) ? item.keys : '';
      list.push({ name, keys, start, steps: item.steps });
    }
    return list;
  }
  const write = list => JSON.stringify({ version: 1, macros: list });

  function freeName(list, word) {
    for (let number = 1; ; number += 1) if (!list.some(item => sameName(item.name, `${word} ${number}`))) return `${word} ${number}`;
  }
  // What is wrong with a name, or nothing. `now` is the macro that is being renamed.
  function nameProblem(list, value, now = null) {
    const name = cleanName(value);
    if (!name) return 'Write a name.';
    return list.some(item => item !== now && sameName(item.name, name)) ? 'There is already something with that name.' : '';
  }

  // Adds a step. Letters typed one after the other are one step, and so are the same key presses.
  function addStep(steps, step) {
    const last = steps.at(-1);
    if (last?.do === step.do) {
      if (step.do === 'write' && last.text.length + step.text.length <= LIMITS.words) {
        last.text += step.text;
        return;
      }
      if (step.do === 'erase' && last.by === step.by && last.back === step.back) {
        last.times += step.times;
        return;
      }
      if (step.do === 'move' && step.by !== 'all' && last.by === step.by && last.back === step.back && last.extend === step.extend) {
        last.times += step.times;
        return;
      }
      // The words of one part of a slide are written down whole, so only the last of them count.
      if (['cells', 'sheet', 'objects'].includes(step.do) || (step.do === 'part' && last.part === step.part) || (step.do === 'words' && last.at === step.at)) {
        steps[steps.length - 1] = step;
        return;
      }
      if (step.do === 'slide') {
        last.by += step.by;
        if (!last.by) steps.pop();
        return;
      }
    }
    steps.push(step);
  }
  const isPlace = step => ['cells', 'sheet', 'objects', 'slide', 'move'].includes(step.do);
  // Undo while recording takes back the last thing that was done, and gives it back for Redo.
  function takeBack(steps) {
    const at = steps.findLastIndex(step => !isPlace(step));
    return at < 0 ? null : steps.splice(at, 1)[0];
  }
  // The same keys as the sheet's own Undo and Redo: Ctrl or Cmd with Z or Y, on every computer.
  function historyKey(event) {
    if (!(event.ctrlKey || event.metaKey) || event.altKey) return '';
    const key = String(event.key || '').toLowerCase();
    if (key === 'z') return event.shiftKey ? 'redo' : 'undo';
    return key === 'y' ? 'redo' : '';
  }

  /* ---------- the window ---------- */
  const OWN = ['Macros', 'Record macro', 'Stop recording', 'Pause recording', 'Resume recording', 'Use relative references'];
  const CLIPBOARD = { Paste: 'paste', Cut: 'cut', Copy: 'copy' };
  const MENUS = '.bd-menu, .pages-menu';
  // A button needs no word in front of its name. The rest begin with what they do.
  const LABELS = {
    cells: 'Go to',
    cell: 'Cell',
    sheet: 'Go to',
    write: 'Text',
    erase: 'Delete',
    move: 'Go to',
    slide: 'Go to',
    objects: 'Go to',
    part: 'Text',
    words: 'Text'
  };
  const STYLES = `
.bd-macro-pill { position: fixed; z-index: 60; left: 50%; bottom: 2px; display: flex; align-items: center; gap: 8px; padding: 2px 3px 2px 11px; color: #fff; background: #26262b; border-radius: 14px; font: 12.5px/1.2 Inter, system-ui, sans-serif; transform: translateX(-50%); }
.bd-macro-pill::before { width: 9px; height: 9px; border-radius: 50%; background: #ff5a4f; content: ''; }
.bd-macro-pill.is-paused::before { box-sizing: border-box; background: none; border: 2px solid #ff8f87; }
.bd-macro-pill button { height: 22px; padding: 0 11px; color: #26262b; background: #fff; border: 0; border-radius: 11px; font: inherit; font-weight: 600; white-space: nowrap; cursor: pointer; }
.bd-macro-pill button:hover { background: #e9e9ee; }
.bd-macro-pill button:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
html:is(.bd-window, .pages-window) dialog.bd-macros { width: min(600px, 92vw); }
.bd-macros-list { max-height: min(380px, 52vh); margin: 0 0 12px; padding: 0; overflow: hidden auto; list-style: none; }
.bd-macros-list li { display: flex; align-items: center; gap: 7px; min-height: 42px; padding: 0 2px; border-bottom: 1px solid color-mix(in srgb, currentColor 14%, transparent); }
.bd-macros-list li > span:first-of-type { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.bd-macros-list b { font-weight: 600; }
.bd-macros-list ol, .bd-macros-list small { color: inherit; opacity: .72; font-size: 12.5px; }
.bd-macros-list kbd { padding: 2px 7px; border: 1px solid color-mix(in srgb, currentColor 24%, transparent); border-radius: 4px; font: 12px/1.5 Inter, system-ui, sans-serif; white-space: nowrap; }
html:is(.bd-window, .pages-window) dialog.bd-macros .bd-macros-list button { min-width: 0; height: 28px; padding: 0 10px; }
.bd-macros p { margin: 0 0 10px; line-height: 1.45; }
html:is(.bd-window, .pages-window) dialog.bd-macros label.bd-macros-tick { display: flex; align-items: center; gap: 8px; }
html:is(.bd-window, .pages-window) dialog.bd-macros label.bd-macros-tick input { flex: none; width: 16px; height: 16px; margin: 0; }
html:is(.bd-window, .pages-window) dialog.bd-macros select { box-sizing: border-box; display: block; width: 100%; height: 32px; margin-top: 4px; padding: 0 9px; color: inherit; background: transparent; border: 1px solid color-mix(in srgb, currentColor 35%, transparent); border-radius: 5px; font: inherit; }
html:is(.bd-window, .pages-window) dialog.bd-macros select option { color: #1f1f24; background: #fff; }`;

  let own = null;
  let list = [];
  let recording = null;
  let playing = null;
  // Whether a macro starts from the chosen cell. It stays as somebody set it until the window closes.
  let isRelative = false;
  // Something the window does by itself after a button was pressed is part of that button, not a step of its own.
  let busy = 0;

  const wait = (time = 0) => new Promise(resolve => setTimeout(resolve, time));
  const isOpenDialog = () => Boolean(document.querySelector('dialog[open]'));
  const nameOf = part => window.BrightdeskWindowWords.nameOf(part);
  // A caption stands beside a sign such as B or A+, so it is read on its own.
  const captionOf = button => nameOf((!button.hasAttribute('aria-label') && button.querySelector('.bd-caption, .tool-caption')) || button);
  const fieldName = field => (field.hasAttribute('aria-label') ? nameOf(field) : field.title || field.closest('label')?.firstChild?.textContent.trim() || '');
  const buttons = () =>
    [...document.querySelectorAll('#toolbar button')].filter(
      button => !button.matches('.bd-ribbon-fold, .pages-ribbon-fold, .bd-own-command') && !button.closest('.bd-font-menu')
    );
  const fields = () => [...document.querySelectorAll('#toolbar :is(select, input)')].filter(field => !field.closest('.bd-font-menu'));
  const isSame = (step, part, name) => name(part) === step.name;

  function make(tag, { text, ...properties } = {}, children = []) {
    const part = Object.assign(document.createElement(tag), properties);
    if (text !== undefined) part.textContent = text;
    part.append(...children);
    return part;
  }
  // Words that somebody typed are never translated.
  function ownWords(tag, text) {
    const part = make(tag, { text });
    part.dataset.ownWords = '';
    return part;
  }

  function keep() {
    try {
      localStorage.setItem(own.store, write(list));
      return true;
    } catch (error) {
      console.warn('The macros could not be saved.', error);
      own.say('This could not be saved.');
      return false;
    }
  }

  /* ---------- recording ---------- */
  const isListening = () => recording !== null && !recording.isPaused && !busy && !playing && !isOpenDialog();
  const whileBusy = () => {
    busy += 1;
    setTimeout(() => {
      busy -= 1;
      if (recording && !busy) recording.place = own.place?.();
    });
  };
  // The steps since the last pause. Older ones stay as they are: work done in the pause stands between them.
  function sinceThePause(work) {
    const { steps, before } = recording;
    const since = steps.splice(before);
    const result = work(since);
    steps.push(...since);
    return result;
  }
  function add(step) {
    // Undone steps cannot come back once something else is done.
    recording.undone = [];
    if (recording.steps.length < LIMITS.steps) sinceThePause(since => addStep(since, step));
    else stop();
  }
  // Writes down where the person went since the last step: another sheet, other cells, another slide.
  function followPlace() {
    if (!own.place) return;
    const now = own.place();
    own.placeSteps(recording.place, now).forEach(add);
    recording.place = now;
  }
  // The window calls this for something that has no button, such as a cell that was filled in.
  function note(step) {
    if (!isListening()) return;
    if (step.do === 'cell') {
      const now = own.place();
      own.placeSteps(recording.place, { ...now, cells: null }).forEach(add);
      add(step);
      recording.place = own.placeAfterCell(now, step);
      return;
    }
    followPlace();
    add(step);
  }
  // A shortcut that has a command of its own instead of a button.
  function ran(name) {
    if (!isListening() || OWN.includes(name)) return;
    if (own.isMove?.(name)) return;
    followPlace();
    add({ do: 'key', name });
    whileBusy();
  }

  function describe(all, part, name) {
    const caption = name(part);
    return {
      tab: String(own.currentTab() ?? ''),
      name: caption,
      nth: Math.max(
        0,
        all.filter(other => name(other) === caption).findIndex(other => other === part)
      )
    };
  }
  function onClick(event) {
    if (!isListening()) return;
    const undo = event.target.closest?.(own.undoButtons);
    if (undo) return void (nameOf(undo) === 'Undo' ? undone() : redone());
    const choice = event.target.closest?.(`:is(${MENUS}) button`);
    if (choice) {
      const menu = choice.closest(MENUS);
      if (recording.opener?.menu !== menu) return;
      const all = [...menu.querySelectorAll('button')];
      add({
        tab: recording.opener.step.tab,
        name: recording.opener.step.name,
        nth: recording.opener.step.nth,
        do: 'pick',
        item: nameOf(choice).slice(0, 200),
        at: all.indexOf(choice)
      });
      recording.opener = null;
      whileBusy();
      return;
    }
    const button = event.target.closest?.('#toolbar button');
    const all = buttons();
    if (!button || !all.includes(button) || button.disabled || button.getAttribute('aria-disabled') === 'true') return;
    const step = { do: 'press', ...describe(all, button, captionOf) };
    // A button that stays pressed is written down by how it ends, so Bold makes words bold and never takes it away.
    if (['true', 'false'].includes(button.getAttribute('aria-pressed'))) step.on = button.getAttribute('aria-pressed') === 'false';
    if (!step.name || OWN.includes(step.name)) return;
    own.noteTyping?.();
    followPlace();
    const before = document.querySelector(MENUS);
    whileBusy();
    const { steps } = recording;
    add(step);
    // A button that opened a menu is not a step yet: what is picked from the menu is.
    setTimeout(() => {
      const menu = document.querySelector(MENUS);
      if (!recording || recording.steps !== steps || !menu || menu === before) return;
      if (steps.at(-1) === step) steps.pop();
      recording.opener = { menu, step };
    });
  }
  function onChange(event) {
    if (!isListening()) return;
    const all = fields();
    if (!all.includes(event.target)) return;
    const { target: field } = event;
    const step = {
      do: 'set',
      ...describe(all, field, fieldName),
      value: ['checkbox', 'radio'].includes(field.type) ? field.checked : field.value
    };
    if (!isStep(step)) return;
    followPlace();
    add(step);
    whileBusy();
  }
  function onClipboard(event) {
    if (!isListening() || !event.target.closest?.(own.work)) return;
    const name = Object.keys(CLIPBOARD).find(key => CLIPBOARD[key] === event.type);
    own.noteTyping?.();
    followPlace();
    add({ do: 'press', tab: 'home', name, nth: 0 });
    whileBusy();
  }
  function undone() {
    const step = sinceThePause(takeBack);
    if (step) recording.undone.push(step);
    whileBusy();
  }
  function redone() {
    const step = recording.undone.pop();
    if (step) recording.steps.push(step);
    whileBusy();
  }
  const MOVES = {
    ArrowLeft: ['character', true],
    ArrowRight: ['character', false],
    ArrowUp: ['line', true],
    ArrowDown: ['line', false],
    Home: ['lineboundary', true],
    End: ['lineboundary', false]
  };
  function onKey(event) {
    if (!isListening()) return;
    const { matches } = window.BrightdeskShortcuts;
    const isWork = Boolean(event.target.closest?.(own.work));
    if (isWork || event.target === document.body) {
      const history = historyKey(event);
      if (history === 'undo') return undone();
      if (history === 'redo') return redone();
    }
    if (!own.writes || !isWork || event.isComposing) return;
    if (matches(event, 'Mod+A'))
      return add({
        do: 'move',
        by: 'all',
        back: false,
        extend: false,
        times: 1
      });
    const move = MOVES[event.key];
    if (!move) return;
    // Ctrl goes by words, and to the start or end of the document. A Mac uses Option and Command for that.
    const isMac = /mac/i.test(navigator.platform);
    const byWord = isMac ? event.altKey : event.ctrlKey;
    const toEnd = isMac ? event.metaKey : event.ctrlKey;
    let [by] = move;
    if (by === 'character') by = byWord ? 'word' : isMac && event.metaKey ? 'lineboundary' : by;
    else if (toEnd && by === 'lineboundary') by = 'documentboundary';
    else if (by === 'line' && isMac && event.metaKey) by = 'documentboundary';
    else if (by === 'line' && (byWord || event.altKey)) return;
    add({ do: 'move', by, back: move[1], extend: event.shiftKey, times: 1 });
  }
  // Words that are typed in a document. Cells have a step of their own.
  const ERASES = {
    deleteContentBackward: ['character', true],
    deleteContentForward: ['character', false],
    deleteWordBackward: ['word', true],
    deleteWordForward: ['word', false]
  };
  function onWrite(event) {
    if (!own.writes || !event.isTrusted || !isListening() || !event.target.closest?.(own.work)) return;
    const { inputType: type, data } = event;
    if (type === 'insertText' && data) add({ do: 'write', text: data });
    else if (type === 'insertParagraph' || type === 'insertLineBreak') add({ do: 'write', text: type === 'insertParagraph' ? '\n' : '\v' });
    else if (ERASES[type])
      add({
        do: 'erase',
        by: ERASES[type][0],
        back: ERASES[type][1],
        times: 1
      });
  }
  function onComposed(event) {
    if (own.writes && isListening() && event.data && event.target.closest?.(own.work)) add({ do: 'write', text: event.data });
  }

  const LISTENERS = [
    ['click', onClick],
    ['change', onChange],
    ['paste', onClipboard],
    ['cut', onClipboard],
    ['copy', onClipboard],
    ['keydown', onKey],
    ['beforeinput', onWrite],
    ['compositionend', onComposed]
  ];

  function begin({ name, keys, here }) {
    const place = own.place?.();
    recording = {
      name,
      keys,
      start: here ? own.startOf(place) : null,
      steps: [],
      before: 0,
      isPaused: false,
      undone: [],
      place: here || !own.nowhere ? place : own.nowhere(place),
      opener: null,
      pill: null
    };
    LISTENERS.forEach(([type, listener]) => window.addEventListener(type, listener, true));
    const end = make('button', { type: 'button', text: 'Stop recording' });
    end.addEventListener('mousedown', event => event.preventDefault());
    end.addEventListener('click', () => stop());
    const pill = make('div', { className: 'bd-macro-pill' }, [end]);
    pill.setAttribute('role', 'status');
    document.body.append(pill);
    window.BrightdeskWindowWords.show(pill);
    recording.pill = pill;
    own.redraw();
    own.backToWork?.();
  }
  // What somebody does in a pause is not in the macro. It goes on from there when they choose Resume recording.
  function pause() {
    if (!recording) return;
    if (!recording.isPaused && !busy && !isOpenDialog()) own.finishTyping?.();
    recording.isPaused = !recording.isPaused;
    recording.before = recording.steps.length;
    recording.undone = [];
    recording.opener = null;
    recording.pill.classList.toggle('is-paused', recording.isPaused);
    own.redraw();
    own.backToWork?.();
  }
  function stop() {
    if (!recording) return;
    if (!busy && !isOpenDialog()) own.finishTyping?.();
    const { name, keys, start, steps, pill } = recording;
    recording = null;
    LISTENERS.forEach(([type, listener]) => window.removeEventListener(type, listener, true));
    pill.remove();
    own.redraw();
    // Going somewhere without doing anything there is not worth a step at the end.
    while (steps.length && isPlace(steps.at(-1)) && !own.writes) steps.pop();
    if (!steps.length || !steps.every(isStep)) return void own.say('Nothing was recorded.');
    if (keys) list = list.map(item => (item.keys === keys ? { ...item, keys: '' } : item));
    list = [...list, { name, keys, start, steps }];
    if (keep()) own.say('Saved on this device');
  }

  /* ---------- running ---------- */
  function openTab(tab) {
    if (!tab || String(own.currentTab()) === tab) return true;
    if (!own.tabs().map(String).includes(tab)) return false;
    own.openTab(tab);
    return true;
  }
  function partFor(step, all, name) {
    if (!openTab(step.tab)) return null;
    const found = all().filter(part => isSame(step, part, name));
    const part = found[step.nth] || found[0];
    return part && !part.disabled && part.getAttribute('aria-disabled') !== 'true' ? part : null;
  }
  // The clipboard answers a moment after its button. Whatever comes next has to wait for it.
  function afterClipboard(type) {
    return new Promise(resolve => {
      const done = () => {
        clearTimeout(late);
        document.removeEventListener(type, done, true);
        setTimeout(resolve, 30);
      };
      const late = setTimeout(done, 1500);
      document.addEventListener(type, done, true);
    });
  }
  async function settle() {
    await wait();
    // A window that asks something is for the person. The macro goes on when it is closed.
    while (isOpenDialog()) {
      const box = document.querySelector('dialog[open]');
      await new Promise(resolve => box.addEventListener('close', resolve, { once: true }));
      await wait();
    }
  }
  const RUN = {
    async press(step) {
      own.before?.();
      const button = partFor(step, buttons, captionOf);
      if (!button) return false;
      if (step.on !== undefined && button.getAttribute('aria-pressed') === String(step.on)) return true;
      const type = CLIPBOARD[step.name];
      const answered = type && afterClipboard(type);
      button.click();
      await answered;
      return true;
    },
    async pick(step) {
      own.before?.();
      const button = partFor(step, buttons, captionOf);
      if (!button) return false;
      document.querySelector(MENUS)?.remove();
      button.click();
      await wait();
      const menu = document.querySelector(MENUS);
      if (!menu) return false;
      const choices = [...menu.querySelectorAll('button')];
      const choice = step.item ? choices.find(item => nameOf(item) === step.item) : choices[step.at];
      if (!choice || choice.disabled) {
        menu.remove();
        return false;
      }
      choice.click();
      return true;
    },
    set(step) {
      own.before?.();
      const field = partFor(step, fields, fieldName);
      if (!field) return false;
      if (typeof step.value === 'boolean') field.checked = step.value;
      else {
        field.value = step.value;
        // A font or size that is not in the short list can still be chosen.
        if (field.value !== step.value && field.tagName === 'SELECT' && field.dataset.fontMenu) {
          field.append(make('option', { value: step.value, text: step.value }));
          field.value = step.value;
        }
        if (field.value !== step.value) return false;
      }
      field.dispatchEvent(new Event('input', { bubbles: true }));
      field.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    },
    key(step) {
      own.before?.();
      const entry = own.groups.flatMap(group => group.entries).find(item => item.does === step.name && item.run);
      if (!entry) return false;
      void entry.run();
      return true;
    }
  };

  async function run(macro) {
    if (playing || recording) return false;
    playing = { stopped: false };
    const halt = event => {
      if (event.key === 'Escape' && event.isTrusted && !isOpenDialog()) playing.stopped = true;
    };
    window.addEventListener('keydown', halt, true);
    const tab = own.currentTab();
    let failed = 0;
    try {
      own.finishTyping?.();
      const by = macro.start ? own.distance(macro.start) : null;
      const work = async () => {
        for (const [index, step] of macro.steps.entries()) {
          if (playing.stopped) return;
          let isDone;
          try {
            isDone = await (RUN[step.do] || own.steps[step.do])(by ? own.shift(step, by) : step);
          } catch (error) {
            console.warn('A step of the macro could not be done.', error);
            isDone = false;
          }
          if (isDone === false) {
            failed = index + 1;
            return;
          }
          await settle();
        }
      };
      await (own.asOne ? own.asOne(work) : work());
    } finally {
      window.removeEventListener('keydown', halt, true);
      openTab(String(tab ?? ''));
      const { stopped } = playing;
      playing = null;
      if (failed) own.say(`${macro.name} stopped at step ${failed}`);
      else own.say(stopped ? `${macro.name} was stopped` : 'Done');
    }
    return failed === 0;
  }

  /* ---------- the windows for macros ---------- */
  const shownKeys = keys => window.BrightdeskShortcuts.label(keys);
  function keysBox(value) {
    const select = make('select', {}, [make('option', { value: '', text: 'None' })]);
    KEYS.forEach(keys => {
      const option = ownWords('option', shownKeys(keys));
      option.value = keys;
      select.append(option);
    });
    select.value = value;
    return select;
  }
  function dialog(choices) {
    const box = own.dialog(choices);
    box.classList.add('bd-macros');
    return box;
  }

  function askToRecord() {
    const name = make('input', {
      type: 'text',
      value: freeName(list, window.BrightdeskWindowWords.say('Macro')),
      maxLength: LIMITS.name
    });
    const free = KEYS.filter(keys => !list.some(item => item.keys === keys));
    const keys = keysBox('');
    [...keys.options].forEach(option => {
      option.disabled = option.value !== '' && !free.includes(option.value);
    });
    const here = make('input', { type: 'checkbox', checked: isRelative });
    const tick = make('label', { className: 'bd-macros-tick' }, [here, 'Start from the chosen cell']);
    dialog({
      title: 'Record macro',
      content: [
        make('label', {}, ['Name', name]),
        make('label', {}, ['Keyboard shortcut', keys]),
        ...(own.startOf ? [tick] : []),
        make('p', { text: 'Do the steps once, then choose Stop recording.' })
      ],
      action: 'Record macro',
      onAction: () => {
        const problem = nameProblem(list, name.value) || (list.length >= LIMITS.macros ? 'This could not be saved.' : '');
        if (problem) return window.BrightdeskWindowWords.say(problem);
        // Starts when this window has gone, so closing it is not a step.
        setTimeout(() =>
          begin({
            name: cleanName(name.value),
            keys: keys.value,
            here: here.checked
          })
        );
        return undefined;
      }
    });
    name.focus();
    name.select();
  }

  // What a step says after its label. The names of buttons are translated; what somebody typed is not.
  function detailOf(step) {
    if (step.do === 'press' || step.do === 'key')
      return [make('b', { text: step.name }), ...(step.on === undefined ? [] : [ownWords('b', step.on ? ' ✓' : ' ✗')])];
    if (step.do === 'pick') return [make('b', { text: step.name }), ' › ', make('b', { text: step.item || `${step.at + 1}` })];
    if (step.do === 'set')
      return [make('b', { text: step.name }), ': ', ownWords('b', typeof step.value === 'boolean' ? (step.value ? '✓' : '✗') : step.value)];
    if (step.do === 'write') return [ownWords('b', step.text.replace(/[\n\v]/g, ' ↵ '))];
    if (step.do === 'erase') return [ownWords('b', `${step.back ? '⌫' : '⌦'} ${step.times}`)];
    if (step.do === 'move')
      return [ownWords('b', step.by === 'all' ? '↔' : `${step.by === 'line' ? (step.back ? '↑' : '↓') : step.back ? '←' : '→'} ${step.times}`)];
    if (step.do === 'part' || step.do === 'words') return [ownWords('b', step.text)];
    return [ownWords('b', own.detail(step))];
  }

  function showSteps(macro) {
    let steps = [...macro.steps];
    const lines = make('ol', { className: 'bd-macros-list' });
    const small = (text, label, action, disabled = false) => {
      const button = make('button', { type: 'button', text, disabled });
      button.setAttribute('aria-label', label);
      button.title = label;
      button.addEventListener('click', action);
      return button;
    };
    const change = next => {
      steps = next;
      draw();
    };
    const swap = (index, by) => {
      const next = [...steps];
      next.splice(index + by, 0, ...next.splice(index, 1));
      change(next);
      lines.children[index + by].querySelector('button:not(:disabled)')?.focus();
    };
    function draw() {
      lines.replaceChildren(
        ...steps.map((step, index) =>
          make('li', {}, [
            ownWords('small', `${index + 1}`),
            make('span', {}, [...(LABELS[step.do] ? [make('span', { text: LABELS[step.do] }), ' '] : []), ...detailOf(step)]),
            small('↑', 'Move up', () => swap(index, -1), index === 0),
            small('↓', 'Move down', () => swap(index, 1), index === steps.length - 1),
            small('✕', 'Remove', () => change(steps.filter((_, at) => at !== index)))
          ])
        )
      );
    }
    draw();
    const name = make('input', {
      type: 'text',
      value: macro.name,
      maxLength: LIMITS.name
    });
    const keys = keysBox(macro.keys);
    dialog({
      title: 'Change',
      content: [make('label', {}, ['Name', name]), make('label', {}, ['Keyboard shortcut', keys]), lines],
      action: 'Save',
      onAction: () => {
        const problem = nameProblem(list, name.value, macro) || (steps.length ? '' : 'Nothing was recorded.');
        if (problem) return window.BrightdeskWindowWords.say(problem);
        const next = {
          ...macro,
          name: cleanName(name.value),
          keys: keys.value,
          steps
        };
        list = list.map(item => (item === macro ? next : keys.value && item.keys === keys.value ? { ...item, keys: '' } : item));
        keep();
        setTimeout(showList);
        return undefined;
      }
    });
  }

  // The macros with what can be done with each one. `leave` closes what the list is in, and then goes on.
  function listOfMacros({ leave }) {
    const lines = make('ul', { className: 'bd-macros-list' });
    const none = make('p', {
      text: 'There are no macros yet.'
    });
    const button = (text, macro, action, className = '') => {
      const part = make('button', { type: 'button', text, className });
      part.addEventListener('click', () => action(macro));
      return part;
    };
    function draw() {
      none.hidden = list.length > 0;
      lines.hidden = !list.length;
      lines.replaceChildren(
        ...list.map(macro => {
          const title = make('span', {}, [ownWords('b', macro.name)]);
          title.title = macro.name;
          title.dataset.ownWords = '';
          const keys = macro.keys ? [ownWords('kbd', shownKeys(macro.keys))] : [];
          return make('li', {}, [
            title,
            ...keys,
            button(
              'Run',
              macro,
              item =>
                // The window goes away first, so the macro works in the document.
                leave(() => {
                  own.backToWork?.();
                  void run(item);
                }),
              'is-main'
            ),
            button('Change', macro, item => leave(() => showSteps(item))),
            button('Delete', macro, item => {
              if (!window.confirm(`Delete the macro “${item.name}”?`)) return;
              list = list.filter(other => other !== item);
              keep();
              draw();
            })
          ]);
        })
      );
    }
    draw();
    return [none, lines, make('p', { text: 'Macros stay on this computer and work in every file you open. Macros inside files never run.' })];
  }

  function showList() {
    if (recording) return;
    const box = dialog({
      title: 'Macros',
      content: listOfMacros({
        leave(action) {
          box.close();
          setTimeout(action);
        }
      }),
      action: list.length ? undefined : 'Record macro',
      onAction: () => void setTimeout(askToRecord)
    });
  }

  // The same list for the Options tab, with a button to record one.
  function listFor({ leave }) {
    const record = make('button', { type: 'button', text: 'Record macro', disabled: recording !== null });
    record.addEventListener('click', () => leave(askToRecord));
    return make('div', { className: 'bd-macros bd-macros-page' }, [make('div', { className: 'bd-options-more' }, [record]), ...listOfMacros({ leave })]);
  }

  function onMacroKeys(event) {
    if (event.isComposing || recording || playing || isOpenDialog() || document.querySelector('.bd-file-area')?.getClientRects().length) return;
    const macro = list.find(item => item.keys && window.BrightdeskShortcuts.matches(event, item.keys));
    if (!macro) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    void run(macro);
  }

  // `choices` is what each product knows about its own work: where the person is, and how to go there again.
  function start(choices) {
    own = choices;
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(STYLES);
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    list = read(localStorage.getItem(own.store));
    window.addEventListener('keydown', onMacroKeys, true);
  }
  // The buttons for macros on the Developer tab. `add` puts one large button in the group.
  function addTools(addTool) {
    addTool({
      icon: 'macros',
      caption: 'Macros',
      action: showList,
      disabled: recording !== null
    });
    if (recording)
      addTool({
        icon: 'stop',
        caption: 'Stop recording',
        action: () => stop()
      });
    else
      addTool({
        icon: 'record',
        caption: 'Record macro',
        action: askToRecord
      });
    addTool({
      icon: recording?.isPaused ? 'record' : 'pause',
      caption: recording?.isPaused ? 'Resume recording' : 'Pause recording',
      action: pause,
      disabled: recording === null
    });
    if (own.startOf)
      addTool({
        icon: 'relative',
        caption: 'Use relative references',
        hint: 'Start from the chosen cell',
        pressed: isRelative,
        action: () => {
          isRelative = !isRelative;
          own.redraw();
        },
        disabled: recording !== null
      });
  }

  return Object.freeze({
    LIMITS,
    KEYS,
    read,
    write,
    isStep,
    freeName,
    nameProblem,
    addStep,
    takeBack,
    historyKey,
    start,
    addTools,
    showList,
    list: listFor,
    note,
    ran,
    run,
    isRecording: () => recording !== null
  });
});

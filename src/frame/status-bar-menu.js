// Right-click the bottom bar to choose what it shows. The choice is remembered on this device.
((root, factory) => {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BrightdeskStatusMenu = api;
})(typeof window === 'undefined' ? globalThis : window, () => {
  'use strict';

  const HIDDEN = 'bd-status-off';
  let attached = null;

  // The colours come from the window the bar is in, so light and dark both follow it.
  const STYLES = `
@media screen {
.bd-status-off { display: none !important; }
.bd-status-menu {
  --menu-ink: var(--bd-ink2, var(--pl-ink));
  --menu-quiet: var(--bd-quiet, var(--pl-muted));
  --menu-line: var(--bd-rule, var(--pl-line));
  --menu-hover: var(--bd-hover, var(--pl-hover));
  --menu-accent: var(--bd-accent2, var(--pl-accent));
  position: fixed; inset: auto; box-sizing: border-box; min-width: 280px; max-height: calc(100vh - 12px);
  margin: 0; padding: 0 0 5px; overflow-y: auto; color: var(--menu-ink); background: var(--bd-ribbon, var(--pl-ribbon));
  border: 1px solid var(--menu-line); border-radius: 7px; box-shadow: 0 8px 24px rgba(0, 0, 0, .22); font-size: 13px;
}
.bd-status-menu b { display: block; margin: 0 0 4px; padding: 7px 12px; background: var(--bd-bar, var(--pl-bar)); border-bottom: 1px solid var(--menu-line); font-weight: 600; }
.bd-status-menu hr { height: 1px; margin: 4px 0 4px 34px; background: var(--menu-line); border: 0; }
.bd-status-menu button {
  position: relative; display: flex; justify-content: space-between; gap: 28px; width: 100%; min-height: 0; margin: 0; padding: 5px 12px 5px 34px;
  color: inherit; background: transparent; border: 0; border-radius: 0; box-shadow: none; font: inherit; text-align: left; cursor: pointer;
}
.bd-status-menu button span { color: var(--menu-quiet); }
.bd-status-menu button:is(:hover, :focus-visible) { background: var(--menu-hover); }
.bd-status-menu button:focus-visible { outline: 2px solid var(--menu-accent); outline-offset: -2px; }
.bd-status-menu button[aria-checked="true"]::before {
  content: ""; position: absolute; left: 14px; top: 8px; width: 5px; height: 9px;
  border: solid var(--menu-accent); border-width: 0 2px 2px 0; transform: rotate(45deg);
}
}`;

  function addStyles() {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(STYLES);
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  }

  // Saved choices win. Everything else starts as the product asks.
  function readChoices(text, items) {
    let saved = {};
    try {
      saved = JSON.parse(text) || {};
    } catch {
      saved = {};
    }
    return Object.fromEntries(items.filter(item => item.id).map(({ id, off }) => [id, typeof saved[id] === 'boolean' ? saved[id] : off !== true]));
  }

  function attach({ bar, key, items, locksAfter }) {
    const storageKey = `brightdesk-status-bar-${key}`;
    const choices = readChoices(localStorage.getItem(storageKey), items);
    const locks = new Map();
    addStyles();

    const show = () =>
      items.forEach(item => {
        if (!item.id) return;
        const parts = item.lock ? [locks.get(item.lock).place] : item.parts;
        parts.forEach(part => part.classList.toggle(HIDDEN, !choices[item.id] || (item.lock !== undefined && !locks.get(item.lock).on)));
      });

    items
      .filter(item => item.lock)
      .reverse()
      .forEach(item => {
        const place = document.createElement('span');
        place.className = 'bd-status-lock';
        place.textContent = item.caption;
        locksAfter.after(place);
        locks.set(item.lock, { place, on: false });
      });
    const readLocks = event => {
      if (!event.getModifierState) return;
      let changed = false;
      locks.forEach((lock, name) => {
        const on = event.getModifierState(name);
        changed ||= on !== lock.on;
        lock.on = on;
      });
      if (changed) show();
    };
    if (locks.size) ['keydown', 'keyup', 'pointerdown'].forEach(name => document.addEventListener(name, readLocks, true));

    const turn = item => {
      choices[item.id] = !choices[item.id];
      localStorage.setItem(storageKey, JSON.stringify(choices));
      show();
    };
    // The same choices for the Options window.
    attached = () => items.filter(item => item.id).map(item => ({ caption: item.caption, current: () => choices[item.id], pick: () => turn(item) }));
    const valueOf = item => (item.lock ? (locks.get(item.lock).on ? 'On' : 'Off') : item.value?.() || '');

    function open(x) {
      document.querySelector('.bd-status-menu')?.remove();
      const list = document.createElement('div');
      list.className = 'bd-status-menu';
      list.popover = 'auto';
      list.setAttribute('role', 'menu');
      list.setAttribute('aria-label', 'Customise status bar');
      const title = document.createElement('b');
      title.textContent = 'Customise status bar';
      title.setAttribute('aria-hidden', 'true');
      list.append(title);
      items.forEach(item => {
        if (!item.id) {
          const line = document.createElement('hr');
          line.setAttribute('role', 'separator');
          list.append(line);
          return;
        }
        const button = document.createElement('button');
        button.type = 'button';
        button.setAttribute('role', 'menuitemcheckbox');
        button.setAttribute('aria-checked', String(choices[item.id]));
        const value = document.createElement('span');
        value.textContent = valueOf(item);
        button.append(item.caption, value);
        // The menu stays open, so several things can be changed in one go.
        button.addEventListener('click', () => {
          turn(item);
          button.setAttribute('aria-checked', String(choices[item.id]));
        });
        list.append(button);
      });
      list.addEventListener('keydown', event => {
        const buttons = [...list.querySelectorAll('button')];
        const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
        if (!step) return;
        event.preventDefault();
        buttons[(buttons.indexOf(document.activeElement) + step + buttons.length) % buttons.length].focus();
      });
      list.addEventListener('toggle', event => {
        if (event.newState === 'closed') list.remove();
      });
      document.body.append(list);
      list.showPopover();
      list.style.left = `${Math.max(6, Math.min(x, window.innerWidth - list.offsetWidth - 6))}px`;
      list.style.top = `${Math.max(6, bar.getBoundingClientRect().top - list.offsetHeight - 2)}px`;
      list.querySelector('button').focus();
    }

    bar.addEventListener('contextmenu', event => {
      event.preventDefault();
      // The keyboard menu key has no pointer place, so the menu opens at the start of the bar.
      open(event.clientX || bar.getBoundingClientRect().left + 8);
    });
    show();
    return { open, refresh: show };
  }

  return Object.freeze({ attach, readChoices, settings: () => attached?.() || [] });
});

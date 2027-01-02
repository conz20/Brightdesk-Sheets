// The Developer tab holds the macro buttons. It is not on the ribbon until somebody turns it on under File, Options.
// From then on it stays there, also after a restart, until they turn it off again.
((root, factory) => {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BrightdeskDeveloperTab = api;
})(typeof window === 'undefined' ? globalThis : window, () => {
  'use strict';

  const ID = 'developer';
  const NAME = 'Developer';
  const idOf = tab => (Array.isArray(tab) ? tab[0] : tab);

  // `store` is where this product keeps the choice. `changed` draws the ribbon again.
  function create({ storage, store, changed }) {
    let on = false;
    try {
      on = storage.getItem(store) === 'on';
    } catch {
      // The choice cannot be read here, so the tab stays off.
    }
    const set = wanted => {
      on = Boolean(wanted);
      try {
        storage.setItem(store, on ? 'on' : 'off');
      } catch {
        // The choice still holds until the window closes.
      }
      changed(on);
    };
    return Object.freeze({
      isOn: () => on,
      set,
      // The tabs with this one before Help, or without it while it is off.
      among(tabs, entry) {
        const usual = tabs.filter(tab => idOf(tab) !== ID);
        if (!on) return usual;
        const help = usual.findIndex(tab => idOf(tab) === 'help');
        return help < 0 ? [...usual, entry] : [...usual.slice(0, help), entry, ...usual.slice(help)];
      },
      // The choice on the Options page.
      setting: () => ({
        title: 'Ribbon and toolbar',
        group: 'Display',
        drawing: 'ribbon',
        items: [{ caption: 'Show the Developer tab', isInList: true, current: () => on, pick: () => set(!on) }]
      })
    });
  }

  return Object.freeze({ ID, NAME, create });
});

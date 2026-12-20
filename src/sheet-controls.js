// Buttons, spinners, sliders, tick boxes, choices and lists that stand on a sheet and change a cell. They never run code.
((root, factory) => {
  const inNode = typeof module === 'object' && module.exports;
  const api = factory(inNode ? require('./sheet-references.js') : root.BrightdeskSheetReferences);
  if (inNode) module.exports = api;
  else root.BrightdeskSheetControls = api;
})(typeof window === 'undefined' ? globalThis : window, references => {
  'use strict';

  const KINDS = [
    ['button', 'Button'],
    ['spinner', 'Spinner (up and down)'],
    ['slider', 'Slider'],
    ['tick', 'Tick box'],
    ['choices', 'Choose one'],
    ['list', 'Drop-down list']
  ];
  const ACTIONS = [
    ['add', 'Add to the cell'],
    ['set', 'Put something in the cell'],
    ['date', "Put today's date in the cell"],
    ['clear', 'Empty the cells'],
    ['go', 'Go to the cell']
  ];
  const ONE = /^([A-Z]{1,3})([1-9]\d{0,6})$/;
  const SEVERAL = /^([A-Z]{1,3})([1-9]\d{0,6}):([A-Z]{1,3})([1-9]\d{0,6})$/;
  const MOST_CLEARED = 10000;
  const isWords = (value, most) => typeof value === 'string' && value.length <= most;
  const knows = (list, id) => list.some(item => item[0] === id);

  function clean(item) {
    if (!knows(KINDS, item?.kind) || !isWords(item.link, 30)) return null;
    const isButton = item.kind === 'button';
    if (isButton && !knows(ACTIONS, item.action)) return null;
    // An empty link is left when its cell was deleted.
    if (item.link !== '' && !ONE.test(item.link) && !(isButton && item.action === 'clear' && SEVERAL.test(item.link))) return null;
    const base = {
      kind: item.kind,
      caption: isWords(item.caption, 100) ? item.caption : '',
      link: item.link
    };
    if (isButton)
      return {
        ...base,
        action: item.action,
        ...(item.action === 'add' ? { step: Number.isFinite(item.step) ? item.step : 1 } : {}),
        ...(item.action === 'set' ? { value: isWords(item.value, 1000) ? item.value : '' } : {})
      };
    if (['spinner', 'slider'].includes(item.kind)) {
      const [low, high] = [item.low, item.high].every(Number.isFinite) && item.high > item.low ? [item.low, item.high] : [0, 100];
      return {
        ...base,
        low,
        high,
        step: Number.isFinite(item.step) && item.step > 0 ? item.step : 1
      };
    }
    if (item.kind === 'tick') return base;
    const choices = (Array.isArray(item.choices) ? item.choices : []).filter(choice => isWords(choice, 255) && choice.trim()).slice(0, 200);
    return choices.length ? { ...base, choices } : null;
  }
  // 0.1 + 0.2 is 0.3 here.
  const exact = value => Number(value.toPrecision(12));
  function step({ low, high, step: size }, now, way) {
    if (typeof now !== 'number') return low;
    return Math.min(high, Math.max(low, exact(now + way * size)));
  }
  const pad = number => String(number).padStart(2, '0');
  // What pressing a button writes, as pairs of a cell and its new words. `valueAt` gives the answer of a cell.
  function press({ action, link, step: size, value }, valueAt, moment) {
    if (!link || action === 'go') return [];
    if (action === 'add') {
      const now = valueAt(link);
      return [[link, String(exact((typeof now === 'number' ? now : 0) + size))]];
    }
    if (action === 'set') return [[link, value]];
    if (action === 'date') return [[link, `${moment.getFullYear()}-${pad(moment.getMonth() + 1)}-${pad(moment.getDate())}`]];
    const several = SEVERAL.exec(link);
    if (!several) return [[link, '']];
    const [left, right] = [several[1], several[3]].map(references.toIndex).sort((a, b) => a - b);
    const [top, bottom] = [Number(several[2]), Number(several[4])].sort((a, b) => a - b);
    if ((right - left + 1) * (bottom - top + 1) > MOST_CLEARED) throw new Error('These are too many cells for one button.');
    return Array.from({ length: bottom - top + 1 }, (_, down) =>
      Array.from({ length: right - left + 1 }, (__, across) => [references.toLetters(left + across) + (top + down), ''])
    ).flat();
  }

  return Object.freeze({ KINDS, ACTIONS, clean, step, press });
});

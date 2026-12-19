// Groups of rows and columns that open and close.
((root, factory) => {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BrightdeskSheetGroups = api;
})(typeof window === 'undefined' ? globalThis : window, () => {
  'use strict';

  const MOST_LEVELS = 7;
  const holds = (group, kind, line) => group.kind === kind && line >= group.from && line <= group.to;
  const levelAt = (groups, kind, line) => (groups || []).filter(group => holds(group, kind, line)).length;
  const isHidden = (groups, kind, line) => (groups || []).some(group => group.closed && holds(group, kind, line));
  const isInside = (inner, outer) => inner.from >= outer.from && inner.to <= outer.to;
  const deepest = (groups, kind) => (groups || []).filter(group => group.kind === kind).reduce((most, group) => Math.max(most, depth(groups, group)), 0);
  // How many groups this one is in, with itself.
  function depth(groups, group) {
    return groups.filter(other => other.kind === group.kind && isInside(group, other)).length;
  }

  function add(groups, { kind, from, to }) {
    const list = groups || [];
    const fresh = { kind, from, to };
    for (const other of list.filter(group => group.kind === kind)) {
      if (other.from === from && other.to === to) throw new Error('These lines are already a group.');
      const apart = to < other.from || from > other.to;
      if (!apart && !isInside(fresh, other) && !isInside(other, fresh)) throw new Error('Groups cannot cross. Choose lines inside a group, or all of it.');
    }
    const next = [...list, fresh];
    if (deepest(next, kind) > MOST_LEVELS) throw new Error(`Groups can be ${MOST_LEVELS} deep.`);
    return next;
  }
  // Takes away the smallest groups these lines are in.
  function remove(groups, kind, from, to) {
    const touching = (groups || []).filter(group => group.kind === kind && group.from <= to && group.to >= from);
    const inner = touching.filter(group => !touching.some(other => other !== group && isInside(other, group)));
    return (groups || []).filter(group => !inner.includes(group));
  }
  const put = (group, closed) => {
    const { closed: _, ...rest } = group;
    return closed ? { ...rest, closed: true } : rest;
  };
  const toggle = (groups, kind, from, to) =>
    groups.map(group => (group.kind === kind && group.from === from && group.to === to ? put(group, !group.closed) : group));
  // Level 1 shows only the lines outside groups, level 2 also the first groups, and so on.
  const showLevel = (groups, kind, level) => groups.map(group => (group.kind === kind ? put(group, depth(groups, group) >= level) : group));
  const setWithin = (groups, kind, from, to, closed) => {
    const touching = groups.filter(group => group.kind === kind && group.from <= to && group.to >= from);
    const inner = touching.filter(group => !touching.some(other => other !== group && isInside(other, group)));
    return groups.map(group => ((closed ? inner.includes(group) : touching.includes(group)) ? put(group, closed) : group));
  };

  // `lines` holds { level, hidden } for every row or column, as other programs keep them.
  function fromLevels(kind, lines) {
    const groups = [];
    const most = lines.reduce((high, line) => Math.max(high, line?.level || 0), 0);
    for (let level = 1; level <= Math.min(most, MOST_LEVELS); level += 1) {
      for (let at = 0; at < lines.length; at += 1) {
        if ((lines[at]?.level || 0) < level) continue;
        const from = at;
        while (at + 1 < lines.length && (lines[at + 1]?.level || 0) >= level) at += 1;
        const own = lines.slice(from, at + 1).filter(line => line.level === level);
        const closed = (own.length ? own : lines.slice(from, at + 1)).every(line => line.hidden);
        if (!groups.some(group => group.from === from && group.to === at))
          groups.push({
            kind,
            from,
            to: at,
            ...(closed ? { closed: true } : {})
          });
      }
    }
    return groups;
  }

  return Object.freeze({
    levelAt,
    isHidden,
    deepest,
    depth,
    add,
    remove,
    toggle,
    showLevel,
    setWithin,
    fromLevels
  });
});

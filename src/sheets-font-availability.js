(function exposePagesFontAvailability(root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.BrightdeskSheetsFontAvailability = api;
}(typeof globalThis === 'undefined' ? null : globalThis, function createPagesFontAvailability() {
  'use strict';

  const APTOS_FONT_FAMILIES = Object.freeze([
    'Aptos',
    'Aptos Display',
    'Aptos Mono',
    'Aptos Narrow',
    'Aptos Serif'
  ]);
  const PROVIDERS = Object.freeze({
    windows: 'windows-directwrite',
    macos: 'macos-coretext',
    linux: 'linux-fontconfig'
  });
  const APTOS_LOOKUP = new Map(APTOS_FONT_FAMILIES.map(name => [name.toLocaleLowerCase('en-US'), name]));

  function isRecord(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  }

  function isInstalledFace(face) {
    if (!isRecord(face)) return false;
    const allowed = new Set(['faceName', 'postScriptName', 'style', 'weight', 'italic', 'oblique', 'axes', 'scripts', 'languages']);
    if (Object.keys(face).some(key => !allowed.has(key))) return false;
    if (typeof face.faceName !== 'string' || !face.faceName.trim()) return false;
    if (face.postScriptName !== undefined && (typeof face.postScriptName !== 'string' || !face.postScriptName.trim())) return false;
    if (!['normal', 'italic', 'oblique'].includes(face.style)) return false;
    if (!Number.isInteger(face.weight) || face.weight < 1 || face.weight > 1000) return false;
    if (typeof face.italic !== 'boolean' || typeof face.oblique !== 'boolean' || !Array.isArray(face.axes)) return false;
    if ((face.style === 'normal' && (face.italic || face.oblique))
      || (face.style === 'italic' && (!face.italic || face.oblique))
      || (face.style === 'oblique' && (face.italic || !face.oblique))) return false;
    if (face.scripts !== undefined && (!Array.isArray(face.scripts) || !face.scripts.every(item => typeof item === 'string' && item.trim()))) return false;
    if (face.languages !== undefined && (!Array.isArray(face.languages) || !face.languages.every(item => typeof item === 'string' && item.trim()))) return false;
    const axisTags = new Set();
    return face.axes.every(axis => isRecord(axis)
      && Object.keys(axis).every(key => ['tag', 'min', 'default', 'max'].includes(key))
      && typeof axis.tag === 'string'
      && /^[A-Za-z0-9]{4}$/.test(axis.tag)
      && !axisTags.has(axis.tag)
      && Number.isFinite(axis.min)
      && Number.isFinite(axis.default)
      && Number.isFinite(axis.max)
      && axis.min <= axis.default
      && axis.default <= axis.max
      && (axisTags.add(axis.tag), true));
  }

  function getInstalledAptosFamilies(collection) {
    if (!isRecord(collection)
      || Object.keys(collection).sort().join(',') !== 'available,families,platform,provider,source,status'
      || collection.available !== true
      || collection.status !== 'available'
      || collection.source !== 'system'
      || typeof collection.platform !== 'string'
      || collection.provider !== PROVIDERS[collection.platform]
      || !Array.isArray(collection.families)) {
      return [];
    }

    const found = new Set();
    for (const family of collection.families) {
      if (!isRecord(family)) continue;
      const familyKeys = Object.keys(family).sort();
      if (familyKeys.length !== 2 || familyKeys[0] !== 'faces' || familyKeys[1] !== 'familyName') continue;
      if (typeof family.familyName !== 'string' || !family.familyName.trim() || !Array.isArray(family.faces) || family.faces.length === 0) continue;
      if (!family.faces.every(isInstalledFace)) continue;

      const canonicalName = APTOS_LOOKUP.get(family.familyName.trim().toLocaleLowerCase('en-US'));
      if (canonicalName) found.add(canonicalName);
    }

    return APTOS_FONT_FAMILIES.filter(name => found.has(name));
  }

  function getSelectableFontEntries(fontMap, collection) {
    if (!isRecord(fontMap)) return [];
    const installed = new Set(getInstalledAptosFamilies(collection));
    return Object.entries(fontMap).filter(([name]) => (
      !APTOS_LOOKUP.has(name.toLocaleLowerCase('en-US')) || installed.has(name)
    ));
  }

  function getDisplayFallbackFamily(familyName, installedAptosFamilies = []) {
    if (typeof familyName !== 'string') return 'Inter';
    const canonicalName = APTOS_LOOKUP.get(familyName.trim().toLocaleLowerCase('en-US'));
    if (!canonicalName) return familyName;
    return Array.isArray(installedAptosFamilies) && installedAptosFamilies.includes(canonicalName)
      ? canonicalName
      : 'Inter';
  }

  function isSelectableFont(name, fontMap, installedAptosFamilies = []) {
    if (typeof name !== 'string' || !isRecord(fontMap) || !Object.hasOwn(fontMap, name)) return false;
    const canonicalName = APTOS_LOOKUP.get(name.toLocaleLowerCase('en-US'));
    if (!canonicalName) return true;
    return Array.isArray(installedAptosFamilies) && installedAptosFamilies.includes(canonicalName);
  }

  return Object.freeze({
    APTOS_FONT_FAMILIES,
    getInstalledAptosFamilies,
    getSelectableFontEntries,
    getDisplayFallbackFamily,
    isSelectableFont
  });
}));

(function attachBrightdeskSheetsFontPicker(root) {
  'use strict';

  const required = ['BrightdeskFontPicker', 'BrightdeskTypePreview', 'BrightdeskFontsCatalogue'];
  for (const name of required) {
    if (!root[name]) throw new Error('Brightdesk Sheets font foundation was not loaded: ' + name);
  }

  const APTOS_FONT_FAMILIES = Object.freeze([
    'Aptos',
    'Aptos Display',
    'Aptos Mono',
    'Aptos Narrow',
    'Aptos Serif'
  ]);
  const SYSTEM_FONT_PROVIDERS = Object.freeze({
    windows: 'windows-directwrite',
    macos: 'macos-coretext',
    linux: 'linux-fontconfig'
  });
  const installedPackageIds = Object.freeze([
    'inter',
    'roboto',
    'opensans',
    'ibmplexsans',
    'playfairdisplay',
    'archivo',
    'geist-mono',
    'carter-one'
  ]);

  let normalizedSystemFonts = null;

  function isRecord(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  }

  function normalizeDiscoveredSystemFonts(discovery) {
    if (!isRecord(discovery)
      || Object.keys(discovery).sort().join(',') !== 'available,families,platform,provider,source,status'
      || discovery.available !== true
      || discovery.status !== 'available'
      || discovery.source !== 'system'
      || typeof discovery.platform !== 'string'
      || discovery.provider !== SYSTEM_FONT_PROVIDERS[discovery.platform]
      || !Array.isArray(discovery.families)) {
      return null;
    }

    // The native collector result has already been validated by the trusted
    // main-process Type Preview adapter. Pass only the catalogue API fields;
    // the UI never receives native helper paths, URLs or font-file metadata.
    return {
      source: 'system',
      platform: discovery.platform,
      provider: discovery.provider,
      families: discovery.families
    };
  }

  function createCollection() {
    const base = root.BrightdeskTypePreview.createFontCatalogueCollection({
      catalogue: root.BrightdeskFontsCatalogue.catalogue,
      details: root.BrightdeskFontsCatalogue.details,
      installedPackageIds,
      ...(normalizedSystemFonts ? { systemFonts: normalizedSystemFonts } : {})
    });

    const systemFamilyNames = new Set((normalizedSystemFonts?.families || []).map(family => family.familyName));
    const catalogueFamilies = base.families.map(family => {
      if (!systemFamilyNames.has(family.familyName)) return family;
      return {
        ...family,
        category: family.category || 'System Fonts',
        collections: [...new Set([...(family.collections || []), 'System Fonts'])]
      };
    });

    // A family without an installed OS face remains discoverable. Its only
    // action is the user-initiated publisher handoff, never a Brightdesk file
    // download. The shared normalizer merges installed system Aptos faces
    // over this placeholder when the operating system reports them.
    const publisherEntries = APTOS_FONT_FAMILIES.map(familyName => ({
      familyName,
      category: 'System Fonts',
      collections: ['Microsoft Compatibility', 'System Fonts'],
      availability: 'publisher-source-required',
      publisherName: 'Microsoft',
      publisherSourceId: 'microsoft-aptos',
      faces: []
    }));

    const combined = {
      ...base,
      families: [...catalogueFamilies, ...publisherEntries]
    };

    return {
      ...combined,
      families: root.BrightdeskFontPicker.normalizeFontFamilies(combined)
    };
  }

  let collection = createCollection();

  const api = {
    get collection() {
      return collection;
    },

    setSystemFonts(discovery) {
      normalizedSystemFonts = normalizeDiscoveredSystemFonts(discovery);
      collection = createCollection();
      return collection;
    },

    create(options = {}) {
      return root.BrightdeskFontPicker.createFontPicker({
        document: options.document || root.document,
        collection,
        initialValue: options.initialValue || {},
        onChange: options.onChange,
        onDownload: options.onDownload,
        onRefresh: options.onRefresh,
        onOpenSource: options.onOpenSource,
        connectionMode: options.connectionMode === 'online' ? 'online' : 'offline'
      });
    }
  };

  root.BrightdeskSheetsFontPicker = Object.freeze(api);
})(typeof window === 'object' ? window : globalThis);

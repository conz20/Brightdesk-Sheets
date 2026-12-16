(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.BrightdeskSheetPrintSettings = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  function createPrintRequest(settings, pageLayout) {
    if (!pageLayout ||
        typeof pageLayout.normalizePageLayout !== 'function' ||
        !pageLayout.PAGE_MARGINS) {
      throw new TypeError('The Brightdesk page layout helper is required to prepare print settings.');
    }

    const layout = pageLayout.normalizePageLayout(settings || {});
    const margin = pageLayout.PAGE_MARGINS[layout.margin];

    return {
      pageSize: layout.size,
      orientation: layout.orientation,
      margins: {
        marginType: 'custom',
        top: margin,
        bottom: margin,
        left: margin,
        right: margin
      },
      printBackground: true
    };
  }

  return { createPrintRequest };
});

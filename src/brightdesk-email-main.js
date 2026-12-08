'use strict';

const { buildDefaultMailto } = require('./brightdesk-email-mailto');

function failure(code, message) {
  return { ok: false, code, message };
}

/**
 * Create a narrow main-process bridge for opening a validated draft in the OS mail app.
 *
 * The caller must supply the existing main-window sender check and a Pages-only product
 * check. This helper never sends a message or exposes provider credentials.
 */
function createDefaultMailHandoff(options = {}) {
  if (!options || typeof options !== 'object' || Array.isArray(options)) {
    throw new TypeError('Default mail handoff options must be an object.');
  }
  if (typeof options.openExternal !== 'function') {
    throw new TypeError('openExternal must be a function.');
  }
  if (typeof options.isTrustedSender !== 'function') {
    throw new TypeError('isTrustedSender must be a function.');
  }
  if (typeof options.isProductApp !== 'function') {
    throw new TypeError('isProductApp must be a function.');
  }
  const buildMailto = options.buildMailto || buildDefaultMailto;
  if (typeof buildMailto !== 'function') {
    throw new TypeError('buildMailto must be a function.');
  }

  return async function openDefaultMailApp(event, payload) {
    try {
      if (options.isTrustedSender(event) !== true) {
        return failure('EMAIL_UNTRUSTED_SENDER', 'This email action can only be opened from the the Brightdesk product window.');
      }
      if (options.isProductApp() !== true) {
        return failure('EMAIL_PRODUCT_ONLY', 'The default-mail handoff is available only in the Brightdesk product.');
      }

      const result = buildMailto(payload);
      if (!result || result.ok !== true || typeof result.url !== 'string' || !result.url.startsWith('mailto:')) {
        return result && result.ok === false
          ? result
          : failure('EMAIL_INVALID_DRAFT', 'The email draft could not be prepared safely.');
      }

      try {
        await options.openExternal(result.url);
      } catch {
        return failure('EMAIL_OPEN_FAILED', 'Could not open your default mail app. Check that an email application is installed and configured.');
      }

      const attachmentsRequireManualAdd = result.attachmentsRequireManualAdd === true;
      return {
        ok: true,
        attachmentsRequireManualAdd,
        message: attachmentsRequireManualAdd
          ? 'The email draft opened in your default mail app. Add the selected attachments manually, review the message and send when ready.'
          : 'The email draft opened in your default mail app. Review the message there and send when ready.'
      };
    } catch {
      return failure('EMAIL_HANDOFF_FAILED', 'The default mail handoff could not be completed.');
    }
  };
}

module.exports = { createDefaultMailHandoff };

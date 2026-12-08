'use strict';

const MAX_RECIPIENTS = 10;
const MAX_SUBJECT_LENGTH = 255;
const MAX_BODY_LENGTH = 5000;
const MAX_MAILTO_LENGTH = 1800;
const RECIPIENT_GROUPS = Object.freeze(['to', 'cc', 'bcc']);
const PAYLOAD_KEYS = Object.freeze(['to', 'cc', 'bcc', 'subject', 'textBody', 'attachments']);
const ATTACHMENT_KEYS = Object.freeze(['attachmentId', 'fileName', 'contentType', 'sizeBytes']);
const EMAIL_PATTERN = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;

function failure(code, message) {
  return { ok: false, code, message };
}

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function hasC0C1Control(value) {
  for (const character of value) {
    const code = character.codePointAt(0);
    if (code < 32 || (code >= 127 && code <= 159)) return true;
  }
  return false;
}

function isValidAddress(address) {
  if (typeof address !== 'string' || address.length > 254
    || address.trim() !== address || hasC0C1Control(address)
    || !EMAIL_PATTERN.test(address)) {
    return false;
  }
  const separator = address.lastIndexOf('@');
  const local = address.slice(0, separator);
  const domain = address.slice(separator + 1);
  if (!local || local.length > 64 || !domain || domain.length > 253
    || local.startsWith('.') || local.endsWith('.') || local.includes('..')) {
    return false;
  }
  return domain.split('.').every(label =>
    label.length >= 1 && label.length <= 63
  );
}

function encodeMailtoAddress(address) {
  const separator = address.lastIndexOf('@');
  const local = address.slice(0, separator);
  const domain = address.slice(separator + 1);
  return encodeURIComponent(local) + '@' + domain;
}

function normaliseRecipientList(value, group) {
  if (value === undefined) return { ok: true, addresses: [] };
  if (!Array.isArray(value)) return failure('EMAIL_INVALID_RECIPIENTS', group + ' recipients must be a list.');
  const addresses = [];
  for (const recipient of value) {
    const address = typeof recipient === 'string'
      ? recipient
      : isPlainObject(recipient) && typeof recipient.address === 'string'
        ? recipient.address
        : '';
    if (!isValidAddress(address)) {
      return failure('EMAIL_INVALID_ADDRESS', 'Check the email address in ' + group + '.');
    }
    addresses.push(address);
  }
  return { ok: true, addresses };
}

function validateAttachments(value) {
  if (value === undefined) return { ok: true, count: 0 };
  if (!Array.isArray(value) || value.length > 20) {
    return failure('EMAIL_INVALID_ATTACHMENTS', 'Attachment metadata is invalid.');
  }
  for (const attachment of value) {
    if (!isPlainObject(attachment) || Object.keys(attachment).some(key => !ATTACHMENT_KEYS.includes(key))) {
      return failure('EMAIL_INVALID_ATTACHMENTS', 'Only safe attachment display metadata is accepted.');
    }
    if (typeof attachment.attachmentId !== 'string'
      || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(attachment.attachmentId)
      || typeof attachment.fileName !== 'string'
      || !attachment.fileName
      || attachment.fileName.length > 255
      || /[\\/]/.test(attachment.fileName)
      || hasC0C1Control(attachment.fileName)
      || typeof attachment.contentType !== 'string'
      || attachment.contentType.length > 127
      || !/^[A-Za-z0-9][A-Za-z0-9!#$&^_.+-]*\/[A-Za-z0-9][A-Za-z0-9!#$&^_.+-]*$/.test(attachment.contentType)
      || !Number.isSafeInteger(attachment.sizeBytes)
      || attachment.sizeBytes < 0) {
      return failure('EMAIL_INVALID_ATTACHMENTS', 'Attachment display metadata is invalid.');
    }
  }
  return { ok: true, count: value.length };
}

/**
 * Build a bounded mailto URI for the operating system's configured email application.
 *
 * This helper never reads files, attaches bytes, opens a provider connection or sends
 * a message. Attachments are deliberately omitted from the URI and must be added by
 * the user in the external mail application.
 */
function buildDefaultMailto(payload) {
  if (!isPlainObject(payload)) {
    return failure('EMAIL_INVALID_DRAFT', 'The email draft is invalid.');
  }
  if (Object.keys(payload).some(key => !PAYLOAD_KEYS.includes(key))) {
    return failure('EMAIL_UNSUPPORTED_FIELD', 'This email draft contains a field that cannot be handed to the mail application.');
  }

  const groups = {};
  for (const group of RECIPIENT_GROUPS) {
    const result = normaliseRecipientList(payload[group], group);
    if (!result.ok) return result;
    groups[group] = result.addresses;
  }

  const recipientCount = RECIPIENT_GROUPS.reduce((count, group) => count + groups[group].length, 0);
  if (groups.to.length === 0) {
    return failure('EMAIL_RECIPIENT_REQUIRED', 'Add at least one To recipient.');
  }
  if (recipientCount > MAX_RECIPIENTS) {
    return failure('EMAIL_RECIPIENT_LIMIT', 'This mail application handoff supports up to ' + MAX_RECIPIENTS + ' recipients.');
  }

  const subject = payload.subject === undefined ? '' : payload.subject;
  if (typeof subject !== 'string' || subject.length > MAX_SUBJECT_LENGTH || hasC0C1Control(subject)) {
    return failure('EMAIL_INVALID_HEADER', 'The subject must be a single line without control characters.');
  }

  const rawBody = payload.textBody === undefined ? '' : payload.textBody;
  if (typeof rawBody !== 'string') {
    return failure('EMAIL_INVALID_BODY', 'The message body must be plain text.');
  }
  if (rawBody.length > MAX_BODY_LENGTH) {
    return failure('EMAIL_MESSAGE_TOO_LONG', 'The message body is too long for a safe default-mail handoff.');
  }
  if (/[\u0000-\u0008\u000b-\u000c\u000e-\u001f\u007f-\u009f]/.test(rawBody)) {
    return failure('EMAIL_INVALID_BODY', 'The message body contains unsupported control characters.');
  }
  const body = rawBody.replace(/\r\n|\r|\n/g, '\r\n');

  const attachmentResult = validateAttachments(payload.attachments);
  if (!attachmentResult.ok) return attachmentResult;

  const query = [];
  if (groups.cc.length) query.push('cc=' + encodeURIComponent(groups.cc.join(',')));
  if (groups.bcc.length) query.push('bcc=' + encodeURIComponent(groups.bcc.join(',')));
  if (subject) query.push('subject=' + encodeURIComponent(subject));
  if (body) query.push('body=' + encodeURIComponent(body));

  const url = 'mailto:' + groups.to.map(encodeMailtoAddress).join(',') + (query.length ? '?' + query.join('&') : '');
  if (url.length > MAX_MAILTO_LENGTH) {
    return failure('EMAIL_MAILTO_TOO_LONG', 'This message is too large to hand off safely to the default mail application. Shorten the recipients or message.');
  }

  return {
    ok: true,
    url,
    attachmentsRequireManualAdd: attachmentResult.count > 0
  };
}

module.exports = { buildDefaultMailto };

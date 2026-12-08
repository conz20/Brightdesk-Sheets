const RECIPIENT_GROUPS = Object.freeze(['to', 'cc', 'bcc']);
const DELIVERY_STATUS_TEXT = Object.freeze({
  accepted: 'Provider accepted the submission; inbox delivery is not confirmed.',
  rejected: 'The provider rejected the message.',
  unknown: 'We could not confirm the submission result. Do not resend automatically.',
  cancelled: 'The message was cancelled before submission.',
  partial: 'The batch was only partly completed.',
  submitted: 'The provider submission is in progress.'
});
const FORMAT_COMMANDS = Object.freeze(['bold', 'italic', 'underline', 'link']);
const MAX_RECIPIENTS_FOR_DISPLAY = 500;
const MAX_ATTACHMENTS_FOR_DISPLAY = 100;
let nextComponentId = 1;

function fail(message) {
  throw new TypeError('Brightdesk Email components: ' + message);
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function requireDocument(document) {
  if (!document || typeof document.createElement !== 'function') {
    fail('document with createElement() is required.');
  }
  return document;
}

function requireCallback(options, name) {
  if (options[name] !== undefined && typeof options[name] !== 'function') {
    fail(name + ' must be a function when provided.');
  }
}

function displayText(value, label, maximum = 2000) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') fail(label + ' must be a string.');
  const result = value.slice(0, maximum);
  return result;
}

function displayId(value, label) {
  if (typeof value !== 'string' || value.length === 0 || value.length > 128 ||
      /[\u0000-\u001f\u007f-\u009f]/.test(value)) {
    fail(label + ' must be a non-empty, bounded identifier.');
  }
  return value;
}

function createElement(document, tagName, className, controlName) {
  const element = document.createElement(tagName);
  if (className) element.className = className;
  if (controlName) element.dataset.control = controlName;
  return element;
}

function setLabel(document, text, control, className) {
  const label = createElement(document, 'label', className);
  const caption = createElement(document, 'span');
  caption.textContent = text;
  if (!control.id) control.id = 'bd-email-' + nextComponentId++;
  label.htmlFor = control.id;
  label.setAttribute('for', control.id);
  control.setAttribute('aria-label', text);
  label.append(caption, control);
  return label;
}

function safeSender(input, index) {
  if (!isRecord(input)) fail('senders[' + index + '] must be an object.');
  const id = displayId(input.id, 'senders[' + index + '].id');
  const emailAddress = displayText(input.emailAddress, 'sender email', 254).trim();
  if (!emailAddress || /[\u0000-\u001f\u007f-\u009f]/.test(emailAddress)) fail('sender email must not be empty or contain control characters.');
  const displayName = displayText(input.displayName, 'sender displayName', 120);
  if (/[\u0000-\u001f\u007f-\u009f]/.test(displayName)) fail('sender displayName must not contain control characters.');
  const connectionState = input.connectionState === undefined ? 'connected' : input.connectionState;
  if (!['connected', 'disconnected', 'needs-reconnect'].includes(connectionState)) {
    fail('sender connectionState is invalid.');
  }
  return {
    id,
    emailAddress,
    displayName,
    providerId: displayText(input.providerId, 'sender providerId', 64),
    connectionState
  };
}

function safeRecipient(input, label) {
  if (!isRecord(input)) fail(label + ' must be an object.');
  const address = displayText(input.address, label + '.address', 254).trim();
  if (!address || /[\u0000-\u001f\u007f-\u009f]/.test(address)) {
    fail(label + '.address must not be empty or contain control characters.');
  }
  const displayName = input.displayName
    ? displayText(input.displayName, label + '.displayName', 120)
    : '';
  if (/[\u0000-\u001f\u007f-\u009f]/.test(displayName)) {
    fail(label + '.displayName must not contain control characters.');
  }
  return { address, ...(displayName ? { displayName } : {}) };
}

function safeRecipients(input = {}) {
  if (!isRecord(input)) fail('recipients must be an object.');
  const output = {};
  let count = 0;
  for (const group of RECIPIENT_GROUPS) {
    const items = input[group] === undefined ? [] : input[group];
    if (!Array.isArray(items)) fail('recipients.' + group + ' must be an array.');
    count += items.length;
    if (count > MAX_RECIPIENTS_FOR_DISPLAY) fail('recipient display limit exceeded.');
    output[group] = items.map((item, index) => safeRecipient(item, 'recipients.' + group + '[' + index + ']'));
  }
  return output;
}

function safeAttachment(input, index) {
  if (!isRecord(input)) fail('attachments[' + index + '] must be an object.');
  const attachmentId = displayId(input.attachmentId, 'attachmentId');
  const fileName = displayText(input.fileName, 'attachment fileName', 255);
  if (!fileName || /[\\/\u0000-\u001f\u007f-\u009f]/.test(fileName)) {
    fail('attachment fileName must be a file name, not a path.');
  }
  const contentType = displayText(input.contentType, 'attachment contentType', 127);
  if (!contentType || !/^[A-Za-z0-9][A-Za-z0-9!#$&^_.+-]*\/[A-Za-z0-9][A-Za-z0-9!#$&^_.+-]*$/.test(contentType)) {
    fail('attachment contentType must be a MIME type.');
  }
  if (!Number.isSafeInteger(input.sizeBytes) || input.sizeBytes < 0) {
    fail('attachment sizeBytes must be a non-negative integer.');
  }
  return { attachmentId, fileName, contentType, sizeBytes: input.sizeBytes };
}

function safeAttachments(items = []) {
  if (!Array.isArray(items) || items.length > MAX_ATTACHMENTS_FOR_DISPLAY) {
    fail('attachments must be an array within the display limit.');
  }
  return items.map(safeAttachment);
}

function safeSignatures(items = []) {
  if (!Array.isArray(items) || items.length > 50) fail('signatures must be a bounded array.');
  return items.map((item, index) => {
    if (!isRecord(item)) fail('signatures[' + index + '] must be an object.');
    return {
      id: displayId(item.id, 'signature id'),
      label: displayText(item.label, 'signature label', 120),
      ...(item.text !== undefined ? { text: displayText(item.text, 'signature text', 5000) } : {})
    };
  });
}

function safeDraft(input = {}) {
  if (!isRecord(input)) fail('initialDraft must be an object.');
  const recipientInput = input.recipients || { to: input.to, cc: input.cc, bcc: input.bcc };
  const recipients = safeRecipients(recipientInput);
  const textBody = input.textBody === undefined ? input.body : input.textBody;
  return {
    draftId: input.draftId === undefined ? 'email-draft-' + nextComponentId++ : displayId(input.draftId, 'draftId'),
    senderId: input.senderId === undefined ? '' : displayText(input.senderId, 'senderId', 128),
    to: recipients.to,
    cc: recipients.cc,
    bcc: recipients.bcc,
    subject: displayText(input.subject, 'subject', 255),
    textBody: displayText(textBody, 'message body', 500_000),
    ...(input.htmlBody !== undefined ? { htmlBody: displayText(input.htmlBody, 'HTML body', 1_000_000) } : {}),
    signatureId: input.signatureId === undefined ? '' : displayText(input.signatureId, 'signatureId', 128),
    attachments: safeAttachments(input.attachments || [])
  };
}

function callChange(callback, draft) {
  if (callback) callback(draft);
}

function recipientSummary(recipients) {
  return RECIPIENT_GROUPS.flatMap(group => recipients[group]).map(item => item.address);
}

function formatSize(sizeBytes) {
  if (sizeBytes < 1024) return sizeBytes + ' B';
  if (sizeBytes < 1024 * 1024) return (sizeBytes / 1024).toFixed(1) + ' KB';
  return (sizeBytes / (1024 * 1024)).toFixed(1) + ' MB';
}

function recipientGroupLabel(group) {
  return ({ to: 'To', cc: 'Cc', bcc: 'Bcc' })[group] || group;
}

/**
 * Build the shared Brightdesk Email composer presentation.
 *
 * The component owns only UI and local draft display state. Sender authentication,
 * credential storage, file selection/reading, validation authority and message
 * submission remain in the trusted product process or shared runtime. All visible
 * message content is assigned with textContent; this module never renders HTML.
 */
export function createEmailComposer(options = {}) {
  if (!isRecord(options)) fail('options must be an object.');
  const document = requireDocument(options.document);
  for (const name of [
    'onChange', 'onPreview', 'onSend', 'onManageAccounts', 'onOpenMailApp',
    'onSelectAttachments', 'onRemoveAttachment', 'onFormat'
  ]) requireCallback(options, name);

  let senders = (options.senders || []).map(safeSender);
  const signatures = safeSignatures(options.signatures || []);
  let draft = safeDraft(options.initialDraft || {});
  let validation = { errors: [], warnings: [] };
  let previewed = false;
  let confirmed = false;
  let attachments = safeAttachments(options.attachments === undefined ? draft.attachments : options.attachments);
  draft.attachments = attachments.slice();

  const capabilities = isRecord(options.capabilities) ? options.capabilities : {};
  const supportsCc = capabilities.supportsCc !== false;
  const supportsBcc = capabilities.supportsBcc !== false;
  const supportsAttachments = capabilities.supportsAttachments !== false;
  const supportsRichText = options.supportsRichText === true && typeof options.onFormat === 'function';

  const root = createElement(document, 'section', 'bd-email-composer');
  root.setAttribute('aria-labelledby', 'bd-email-composer-title-' + nextComponentId);
  const title = createElement(document, 'h2', 'bd-email-composer__title');
  title.id = 'bd-email-composer-title-' + nextComponentId++;
  title.textContent = displayText(options.title, 'title', 120) || 'Email';
  const description = createElement(document, 'p', 'bd-email-composer__description');
  description.textContent = 'Review the sender, recipients and message before sending.';
  root.append(title, description);

  const status = createElement(document, 'p', 'bd-email-composer__status', 'email-status');
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  status.setAttribute('aria-atomic', 'true');

  const senderField = createElement(document, 'div', 'bd-email-composer__sender-field');
  const senderSelect = createElement(document, 'select', 'bd-email-composer__sender', 'sender');
  senderSelect.setAttribute('autocomplete', 'off');
  const senderLabel = setLabel(document, 'From', senderSelect, 'bd-email-composer__field');

  const accountActions = createElement(document, 'div', 'bd-email-composer__account-actions');
  const manageAccountsButton = createElement(document, 'button', 'bd-email-composer__secondary', 'manage-accounts');
  manageAccountsButton.type = 'button';
  manageAccountsButton.textContent = 'Manage email accounts';
  manageAccountsButton.disabled = typeof options.onManageAccounts !== 'function';
  manageAccountsButton.hidden = typeof options.onManageAccounts !== 'function';
  manageAccountsButton.addEventListener('click', () => {
    if (options.onManageAccounts) options.onManageAccounts();
  });
  accountActions.append(manageAccountsButton);

  const noAccountNotice = createElement(document, 'p', 'bd-email-composer__notice', 'no-account-notice');
  noAccountNotice.textContent = 'No email provider is connected inside Brightdesk. You can still create a draft in your default mail app below, then review and send it there.';
  noAccountNotice.hidden = senders.length > 0;

  const defaultMailNotice = createElement(document, 'p', 'bd-email-composer__notice');
  defaultMailNotice.textContent = 'Attachments may need to be added manually in your mail app. Mail merge is not available through this fallback.';
  defaultMailNotice.hidden = senders.length > 0 || typeof options.onOpenMailApp !== 'function';

  const defaultMailButton = createElement(document, 'button', 'bd-email-composer__secondary', 'open-default-mail');
  defaultMailButton.type = 'button';
  defaultMailButton.textContent = 'Open my default mail app';
  defaultMailButton.hidden = senders.length > 0 || typeof options.onOpenMailApp !== 'function';
  defaultMailButton.textContent = 'Review in default mail app';
  defaultMailButton.addEventListener('click', () => {
    if (options.onOpenMailApp) showPreview();
  });

  function renderSenders() {
    senderSelect.replaceChildren();
    const available = senders.filter(sender => sender.connectionState === 'connected');
    for (const sender of senders) {
      const option = createElement(document, 'option');
      option.value = sender.id;
      const name = sender.displayName ? sender.displayName + ' — ' : '';
      option.textContent = name + sender.emailAddress;
      if (sender.connectionState !== 'connected') option.disabled = true;
      senderSelect.append(option);
    }
    if (available.length === 0) {
      senderSelect.disabled = true;
      senderSelect.value = '';
      draft.senderId = '';
    } else {
      senderSelect.disabled = false;
      const selected = available.find(sender => sender.id === draft.senderId) || available[0];
      senderSelect.value = selected.id;
      draft.senderId = selected.id;
    }
    noAccountNotice.hidden = available.length > 0;
    defaultMailNotice.hidden = available.length > 0 || typeof options.onOpenMailApp !== 'function';
    defaultMailButton.hidden = available.length > 0 || typeof options.onOpenMailApp !== 'function';
  }

  senderSelect.addEventListener('change', () => {
    draft.senderId = senderSelect.value;
    markEdited();
  });
  senderField.append(senderLabel, accountActions);
  senderField.append(noAccountNotice, defaultMailNotice, defaultMailButton);

  const recipientFields = createElement(document, 'div', 'bd-email-composer__recipients');
  const recipientInputs = {};
  const recipientAddButtons = {};
  const recipientLists = {};
  const recipientSections = {};
  const recipientNotices = {};
  const recipientSupported = { to: true, cc: supportsCc, bcc: supportsBcc };

  function renderRecipientList(group) {
    const list = recipientLists[group];
    list.replaceChildren();
    draft[group].forEach((recipient, index) => {
      const item = createElement(document, 'li', 'bd-email-composer__recipient-chip');
      const address = createElement(document, 'span');
      address.textContent = recipient.displayName
        ? recipient.displayName + ' <' + recipient.address + '>'
        : recipient.address;
      const remove = createElement(document, 'button', 'bd-email-composer__remove', 'remove-recipient');
      remove.type = 'button';
      remove.textContent = 'Remove';
      remove.setAttribute('aria-label', 'Remove ' + recipient.address + ' from ' + recipientGroupLabel(group));
      remove.addEventListener('click', () => {
        draft[group].splice(index, 1);
        markEdited();
        renderRecipientList(group);
      });
      item.append(address, remove);
      list.append(item);
    });
    const unsupported = !recipientSupported[group];
    recipientSections[group].hidden = unsupported && draft[group].length === 0;
    recipientNotices[group].hidden = !unsupported || draft[group].length === 0;
  }

  function addRecipient(group) {
    const input = recipientInputs[group];
    const address = input.value.trim();
    if (!address) {
      status.textContent = 'Enter an email address before adding it.';
      input.focus();
      return;
    }
    if (/[\u0000-\u001f\u007f-\u009f]/.test(address)) {
      status.textContent = 'The recipient address contains unsupported control characters.';
      input.focus();
      return;
    }
    const duplicate = recipientSummary(draft).some(value => value.toLowerCase() === address.toLowerCase());
    draft[group].push({ address });
    input.value = '';
    markEdited();
    renderRecipientList(group);
    if (duplicate) status.textContent = 'This recipient is already listed. Please review the duplicate.';
  }

  for (const group of RECIPIENT_GROUPS) {
    const section = createElement(document, 'section', 'bd-email-composer__recipient-group');
    section.setAttribute('aria-label', recipientGroupLabel(group) + ' recipients');
    const input = createElement(document, 'input', 'bd-email-composer__recipient-input', 'recipient-' + group);
    input.type = 'email';
    input.autocomplete = 'email';
    const label = setLabel(document, recipientGroupLabel(group), input, 'bd-email-composer__field');
    const addButton = createElement(document, 'button', 'bd-email-composer__secondary', 'add-recipient-' + group);
    addButton.type = 'button';
    addButton.textContent = 'Add';
    addButton.addEventListener('click', () => addRecipient(group));
    input.addEventListener('keydown', event => {
      if (event.key === 'Enter') {
        event.preventDefault();
        addRecipient(group);
      }
    });
    const list = createElement(document, 'ul', 'bd-email-composer__recipient-list', 'recipient-list-' + group);
    list.setAttribute('role', 'list');
    list.setAttribute('aria-label', recipientGroupLabel(group) + ' recipients');
    const supported = recipientSupported[group];
    const notice = createElement(document, 'p', 'bd-email-composer__notice', 'recipient-capability-' + group);
    notice.textContent = group === 'to'
      ? ''
      : 'The connected sender does not support ' + recipientGroupLabel(group) + '. Remove these recipients before continuing.';
    notice.hidden = supported || draft[group].length === 0;
    input.disabled = !supported;
    addButton.disabled = !supported;
    section.append(label, input, addButton, list, notice);
    recipientFields.append(section);
    recipientInputs[group] = input;
    recipientAddButtons[group] = addButton;
    recipientLists[group] = list;
    recipientSections[group] = section;
    recipientNotices[group] = notice;
    renderRecipientList(group);
  }

  const subjectInput = createElement(document, 'input', 'bd-email-composer__subject', 'subject');
  subjectInput.type = 'text';
  subjectInput.maxLength = 255;
  subjectInput.value = draft.subject;
  const subjectField = setLabel(document, 'Subject', subjectInput, 'bd-email-composer__field');
  subjectInput.addEventListener('input', () => {
    draft.subject = subjectInput.value;
    markEdited();
  });

  const bodyInput = createElement(document, 'textarea', 'bd-email-composer__body', 'message-body');
  bodyInput.rows = 8;
  bodyInput.value = draft.textBody;
  const bodyField = setLabel(document, 'Message body', bodyInput, 'bd-email-composer__field');
  bodyInput.addEventListener('input', () => {
    draft.textBody = bodyInput.value; draft.htmlBody = '';
    markEdited();
  });

  const formatToolbar = createElement(document, 'div', 'bd-email-composer__format-toolbar', 'format-toolbar');
  formatToolbar.setAttribute('role', 'toolbar');
  formatToolbar.setAttribute('aria-label', 'Message formatting');
  formatToolbar.hidden = !supportsRichText;
  const formatButtons = {};
  if (supportsRichText) {
    for (const command of FORMAT_COMMANDS) {
      const button = createElement(document, 'button', 'bd-email-composer__format-button', 'format-' + command);
      button.type = 'button';
      button.textContent = command[0].toUpperCase() + command.slice(1);
      button.setAttribute('aria-label', command === 'link' ? 'Insert link' : command[0].toUpperCase() + command.slice(1));
      button.addEventListener('click', () => options.onFormat(command, bodyInput));
      formatToolbar.append(button);
      formatButtons[command] = button;
    }
  }

  const signatureSelect = createElement(document, 'select', 'bd-email-composer__signature', 'signature');
  const signatureField = createElement(document, 'div', 'bd-email-composer__signature-field');
  signatureField.hidden = signatures.length === 0;
  if (signatures.length > 0) {
    const blank = createElement(document, 'option');
    blank.value = '';
    blank.textContent = 'No signature';
    signatureSelect.append(blank);
    for (const signature of signatures) {
      const option = createElement(document, 'option');
      option.value = signature.id;
      option.textContent = signature.label;
      signatureSelect.append(option);
    }
    signatureSelect.value = draft.signatureId;
    signatureSelect.setAttribute('aria-label', 'Email signature');
    const label = setLabel(document, 'Signature', signatureSelect, 'bd-email-composer__field');
    signatureField.append(label);
    signatureSelect.addEventListener('change', () => {
      draft.signatureId = signatureSelect.value;
      markEdited();
    });
  }

  const attachmentsSection = createElement(document, 'section', 'bd-email-composer__attachments');
  const attachmentsHeading = createElement(document, 'h3');
  attachmentsHeading.textContent = 'Attachments';
  const attachmentList = createElement(document, 'ul', 'bd-email-composer__attachment-list', 'attachment-list');
  attachmentList.setAttribute('aria-label', 'Attachments');
  const selectAttachmentsButton = createElement(document, 'button', 'bd-email-composer__secondary', 'select-attachments');
  selectAttachmentsButton.type = 'button';
  selectAttachmentsButton.textContent = 'Add attachment';
  selectAttachmentsButton.disabled = !supportsAttachments || typeof options.onSelectAttachments !== 'function';
  selectAttachmentsButton.addEventListener('click', () => {
    if (options.onSelectAttachments && supportsAttachments) options.onSelectAttachments(getDraft());
  });

  function renderAttachments() {
    attachmentList.replaceChildren();
    attachments.forEach(attachment => {
      const item = createElement(document, 'li', 'bd-email-composer__attachment');
      const details = createElement(document, 'span');
      details.textContent = attachment.fileName + ' · ' + formatSize(attachment.sizeBytes);
      const remove = createElement(document, 'button', 'bd-email-composer__remove', 'remove-attachment');
      remove.type = 'button';
      remove.textContent = 'Remove';
      remove.setAttribute('aria-label', 'Remove attachment ' + attachment.fileName);
      remove.addEventListener('click', () => {
        if (options.onRemoveAttachment) options.onRemoveAttachment(attachment.attachmentId);
        attachments = attachments.filter(item => item.attachmentId !== attachment.attachmentId);
        draft.attachments = attachments.slice();
        markEdited();
        renderAttachments();
      });
      item.append(details, remove);
      attachmentList.append(item);
    });
  }
  attachmentsSection.append(attachmentsHeading, attachmentList, selectAttachmentsButton);

  const validationPanel = createElement(document, 'div', 'bd-email-composer__validation', 'validation');
  validationPanel.setAttribute('role', 'status');
  validationPanel.setAttribute('aria-live', 'polite');
  const actionBar = createElement(document, 'div', 'bd-email-composer__actions');
  const previewButton = createElement(document, 'button', 'bd-email-composer__primary', 'preview');
  previewButton.type = 'button';
  previewButton.textContent = 'Review and preview';
  previewButton.addEventListener('click', showPreview);
  actionBar.append(previewButton);

  const previewPanel = createElement(document, 'section', 'bd-email-composer__preview', 'preview-panel');
  previewPanel.hidden = true;
  previewPanel.setAttribute('aria-labelledby', 'bd-email-preview-title-' + nextComponentId);
  const previewHeading = createElement(document, 'h3');
  previewHeading.id = 'bd-email-preview-title-' + nextComponentId++;
  previewHeading.textContent = 'Review before sending';
  const previewDetails = createElement(document, 'dl', 'bd-email-composer__preview-details');
  const previewBody = createElement(document, 'pre', 'bd-email-composer__preview-body', 'preview-body');
  const previewAttachments = createElement(document, 'ul', 'bd-email-composer__preview-attachments');
  const previewConfirmLabel = createElement(document, 'label', 'bd-email-composer__confirm-label');
  const confirmCheckbox = createElement(document, 'input', 'bd-email-composer__confirm', 'confirm-send');
  confirmCheckbox.type = 'checkbox';
  confirmCheckbox.checked = false;
  const confirmText = createElement(document, 'span');
  confirmText.textContent = 'I have reviewed the sender, recipients, message and attachments.';
  previewConfirmLabel.append(confirmCheckbox, confirmText);
  const sendButton = createElement(document, 'button', 'bd-email-composer__send', 'send');
  sendButton.type = 'button';
  sendButton.textContent = 'Send message';
  sendButton.disabled = true;
  const cancelPreviewButton = createElement(document, 'button', 'bd-email-composer__secondary', 'cancel-preview');
  cancelPreviewButton.type = 'button';
  cancelPreviewButton.textContent = 'Back to edit';
  cancelPreviewButton.addEventListener('click', () => {
    previewed = false;
    confirmed = false;
    confirmCheckbox.checked = false;
    previewPanel.hidden = true;
    sendButton.disabled = true;
    status.textContent = 'Returned to the message editor.';
  });
  previewPanel.append(previewHeading, previewDetails, previewBody, previewAttachments, previewConfirmLabel, sendButton, cancelPreviewButton);

  function renderValidation() {
    validationPanel.replaceChildren();
    for (const error of validation.errors) {
      const item = createElement(document, 'p', 'bd-email-composer__error');
      item.textContent = displayText(error.message, 'validation error', 500);
      validationPanel.append(item);
    }
    for (const warning of validation.warnings) {
      const item = createElement(document, 'p', 'bd-email-composer__warning');
      item.textContent = displayText(warning.message, 'validation warning', 500);
      validationPanel.append(item);
    }
    validationPanel.hidden = validation.errors.length === 0 && validation.warnings.length === 0;
  }

  function renderPreview() {
    previewDetails.replaceChildren();
    const sender = senders.find(item => item.id === draft.senderId);
    const values = [
      ['From', sender ? sender.emailAddress : (options.onOpenMailApp ? 'Your default mail application' : 'No connected sender')],
      ['To', draft.to.map(item => item.address).join(', ') || 'None'],
      ['Cc', draft.cc.map(item => item.address).join(', ') || 'None'],
      ['Bcc', draft.bcc.map(item => item.address).join(', ') || 'None'],
      ['Subject', draft.subject || '(No subject)'],
      ['Signature', signatures.find(item => item.id === draft.signatureId)?.label || 'None']
    ];
    for (const [labelText, valueText] of values) {
      const term = createElement(document, 'dt');
      term.textContent = labelText;
      const detail = createElement(document, 'dd');
      detail.textContent = valueText;
      previewDetails.append(term, detail);
    }
    previewBody.textContent = composedTextBody();
    previewAttachments.replaceChildren();
    for (const attachment of attachments) {
      const item = createElement(document, 'li');
      item.textContent = attachment.fileName + ' · ' + formatSize(attachment.sizeBytes);
      previewAttachments.append(item);
    }
  }

  function showPreview() {
    const defaultMailFallback = !draft.senderId && typeof options.onOpenMailApp === 'function';
    if ((!supportsCc && draft.cc.length > 0) || (!supportsBcc && draft.bcc.length > 0)) {
      status.textContent = 'The connected sender does not support Cc or Bcc entries still in this message. Remove the unsupported recipients before previewing.';
      return;
    }
    if ((!draft.senderId && !defaultMailFallback) || validation.errors.length > 0 || draft.to.length === 0) {
      status.textContent = validation.errors.length
        ? 'Correct the validation errors before sending.'
        : 'Add at least one To recipient before previewing.';
      return;
    }
    previewed = true;
    confirmed = false;
    confirmCheckbox.checked = false;
    sendButton.textContent = defaultMailFallback ? 'Open default mail app' : 'Send message';
    sendButton.disabled = true;
    renderPreview();
    previewPanel.hidden = false;
    if (options.onPreview) options.onPreview(getDraft());
    status.textContent = defaultMailFallback
      ? 'Preview ready. Review the message and confirm before opening your default mail app.'
      : 'Preview ready. Review the message and confirm before sending.';
  }

  function openDefaultMail(draftSnapshot) {
    status.textContent = 'Opening your default mail app…';
    try {
      Promise.resolve(options.onOpenMailApp(draftSnapshot)).then(result => {
        if (result?.ok === false) {
          status.textContent = displayText(result.message, 'mail app status', 500)
            || 'Could not open your default mail app. Check that an email application is installed and configured.';
          return;
        }
        status.textContent = result?.attachmentsRequireManualAdd === true
          ? 'Your email draft opened. Add the selected document attachments manually, then review and send it in your mail app.'
          : 'Your email draft opened in your default mail app. Review it there and send when ready.';
        previewPanel.hidden = true;
        previewed = false;
        confirmed = false;
        confirmCheckbox.checked = false;
        sendButton.disabled = true;
      }).catch(() => {
        status.textContent = 'Could not open your default mail app. Check that an email application is installed and configured.';
      });
    } catch {
      status.textContent = 'Could not open your default mail app. Check that an email application is installed and configured.';
    }
  }

  confirmCheckbox.setAttribute('aria-label', 'Confirm that you reviewed the email before sending');
  confirmCheckbox.addEventListener('change', () => {
    confirmed = confirmCheckbox.checked === true;
    const defaultMailFallback = !draft.senderId && typeof options.onOpenMailApp === 'function';
    sendButton.disabled = !previewed || !confirmed || validation.errors.length > 0
      || (!defaultMailFallback && typeof options.onSend !== 'function');
  });

  sendButton.addEventListener('click', () => {
    if (!previewed || !confirmed || validation.errors.length > 0) return;
    const current = getDraft();
    if (!current.senderId && typeof options.onOpenMailApp === 'function') {
      openDefaultMail(current);
      return;
    }
    if (typeof options.onSend !== 'function') return;
    const confirmation = {
      confirmed: true,
      draftId: current.draftId,
      senderId: current.senderId,
      recipientCount: current.to.length + current.cc.length + current.bcc.length,
      attachmentCount: current.attachments.length
    };
    options.onSend(current, confirmation);
    status.textContent = 'Send request handed to Brightdesk. Waiting for the provider result.';
    previewPanel.hidden = true;
    previewed = false;
    confirmed = false;
    confirmCheckbox.checked = false;
    sendButton.disabled = true;
  });

  function composedTextBody() {
    const signature = signatures.find(item => item.id === draft.signatureId)?.text || '';
    if (!signature || draft.textBody.endsWith(signature)) return draft.textBody;
    return draft.textBody
      ? draft.textBody + '\n\n' + signature
      : signature;
  }

  function markEdited() {
    previewed = false;
    confirmed = false;
    confirmCheckbox.checked = false;
    sendButton.disabled = true;
    previewPanel.hidden = true;
    callChange(options.onChange, getDraft());
  }

  function getDraft() {
    const hasTextSignature = Boolean(signatures.find(item => item.id === draft.signatureId)?.text);
    return {
      draftId: draft.draftId,
      senderId: draft.senderId,
      to: draft.to.map(item => ({ ...item })),
      cc: draft.cc.map(item => ({ ...item })),
      bcc: draft.bcc.map(item => ({ ...item })),
      subject: draft.subject,
      textBody: composedTextBody(),
      ...(!hasTextSignature && draft.htmlBody ? { htmlBody: draft.htmlBody } : {}),
      attachments: safeAttachments(attachments)
    };
  }

  function setValidation(next) {
    if (!isRecord(next)) fail('validation must be an object.');
    const errors = next.errors === undefined ? [] : next.errors;
    const warnings = next.warnings === undefined ? [] : next.warnings;
    if (!Array.isArray(errors) || !Array.isArray(warnings)) fail('validation errors and warnings must be arrays.');
    validation = {
      errors: errors.map(item => ({ message: displayText(item?.message, 'validation error', 500) })),
      warnings: warnings.map(item => ({ message: displayText(item?.message, 'validation warning', 500) }))
    };
    renderValidation();
    sendButton.disabled = !previewed || !confirmed || validation.errors.length > 0 || typeof options.onSend !== 'function';
  }

  function setDeliveryResult(result) {
    if (!isRecord(result) || !Object.hasOwn(DELIVERY_STATUS_TEXT, result.status)) {
      fail('delivery result status is unsupported.');
    }
    status.textContent = DELIVERY_STATUS_TEXT[result.status];
  }

  function setAttachments(next) {
    attachments = safeAttachments(next);
    draft.attachments = attachments.slice();
    renderAttachments();
    markEdited();
  }

  function setSenders(next) {
    if (!Array.isArray(next)) fail('senders must be an array.');
    senders = next.map(safeSender);
    renderSenders();
    markEdited();
  }

  renderSenders();
  renderAttachments();
  renderValidation();
  root.append(senderField, recipientFields, subjectField, formatToolbar, bodyField, signatureField, attachmentsSection, validationPanel, actionBar, previewPanel, status);

  return {
    element: root,
    controls: {
      senderSelect, manageAccountsButton, defaultMailButton, recipientInputs,
      recipientAddButtons, recipientLists, recipientSections, recipientNotices, subjectInput, bodyInput,
      formatToolbar, formatButtons, signatureSelect, selectAttachmentsButton,
      attachmentList, previewButton, previewPanel, confirmCheckbox, sendButton,
      validation: validationPanel, status
    },
    getDraft,
    getSignatureId: () => draft.signatureId,
    setBody(value) {
      draft.textBody = displayText(value, 'message body', 500_000);
      draft.htmlBody = '';
      bodyInput.value = draft.textBody;
      markEdited();
      return getDraft();
    },
    setAttachments,
    setSenders,
    setValidation,
    setDeliveryResult
  };
}

/**
 * Build the shared, local-only batch review and progress presentation.
 * This component previews synthetic/display metadata and delegates all sending
 * and delivery control to callbacks supplied by the trusted product process.
 */
export function createEmailBatchReview(options = {}) {
  if (!isRecord(options)) fail('options must be an object.');
  const document = requireDocument(options.document);
  for (const name of ['onConfirm', 'onPause', 'onResume', 'onCancel']) requireCallback(options, name);
  if (!Array.isArray(options.messages) || options.messages.length === 0 ||
      options.messages.length > 500) {
    fail('messages must contain between 1 and 500 drafts.');
  }
  if (!isRecord(options.sender)) fail('sender display metadata is required.');

  const sender = safeSender(options.sender, 0);
  const capabilities = isRecord(options.capabilities) ? options.capabilities : {};
  const messages = options.messages.map((item, index) => {
    if (!isRecord(item)) fail('messages[' + index + '] must be an object.');
    const groups = safeRecipients({ to: item.to || [], cc: item.cc || [], bcc: item.bcc || [] });
    const textBody = item.textBody === undefined ? item.body : item.textBody;
    return {
      draftId: displayId(item.draftId, 'message draftId'),
      senderId: item.senderId === undefined ? sender.id : displayId(item.senderId, 'message senderId'),
      to: groups.to,
      cc: groups.cc,
      bcc: groups.bcc,
      subject: displayText(item.subject, 'message subject', 255),
      textBody: displayText(textBody, 'message body preview', 4000),
      attachments: safeAttachments(item.attachments || [])
    };
  });
  if (messages.some(message => message.senderId !== sender.id)) {
    fail('all messages in a batch must use the selected sender.');
  }
  if (capabilities.supportsCc === false && messages.some(message => message.cc.length > 0)) {
    fail('the selected sender does not support Cc.');
  }
  if (capabilities.supportsBcc === false && messages.some(message => message.bcc.length > 0)) {
    fail('the selected sender does not support Bcc.');
  }

  const root = createElement(document, 'section', 'bd-email-batch');
  const title = createElement(document, 'h2', 'bd-email-batch__title');
  title.textContent = displayText(options.title, 'batch title', 120) || 'Review email batch';
  const senderText = createElement(document, 'p', 'bd-email-batch__sender');
  senderText.textContent = 'From: ' + sender.emailAddress;
  const batchId = options.batchId === undefined ? 'email-batch-' + nextComponentId++ : displayId(options.batchId, 'batchId');
  const recipientCount = messages.reduce((count, item) => count + item.to.length + item.cc.length + item.bcc.length, 0);
  const summary = createElement(document, 'p', 'bd-email-batch__summary');
  summary.textContent = messages.length + ' messages for ' + recipientCount + ' recipients.';
  const limits = createElement(document, 'p', 'bd-email-batch__limits');
  limits.textContent = displayText(options.providerLimits, 'providerLimits', 1000);

  const messageList = createElement(document, 'ol', 'bd-email-batch__messages', 'batch-message-list');
  messageList.setAttribute('aria-label', 'Messages in this batch');
  const resultNodes = new Map();
  for (const message of messages) {
    const item = createElement(document, 'li', 'bd-email-batch__message');
    const subject = createElement(document, 'strong');
    subject.textContent = message.subject || '(No subject)';
    const recipients = createElement(document, 'span');
    const recipientGroups = [
      message.to.length ? 'To: ' + message.to.map(recipient => recipient.address).join(', ') : '',
      message.cc.length ? 'Cc: ' + message.cc.map(recipient => recipient.address).join(', ') : '',
      message.bcc.length ? 'Bcc: ' + message.bcc.map(recipient => recipient.address).join(', ') : ''
    ].filter(Boolean);
    recipients.textContent = recipientGroups.join(' · ') || 'No recipient';
    const state = createElement(document, 'span', 'bd-email-batch__message-status');
    state.textContent = 'Pending';
    state.dataset.messageStatus = message.draftId;
    item.append(subject, recipients, state);
    messageList.append(item);
    resultNodes.set(message.draftId, state);
  }

  const previewPanel = createElement(document, 'section', 'bd-email-batch__preview', 'batch-preview');
  previewPanel.setAttribute('aria-labelledby', 'bd-email-batch-preview-title-' + nextComponentId);
  const previewTitle = createElement(document, 'h3');
  previewTitle.id = 'bd-email-batch-preview-title-' + nextComponentId++;
  previewTitle.textContent = 'Message preview';
  const previewBody = createElement(document, 'pre');
  const previewSubject = createElement(document, 'p');
  const previewRecipient = createElement(document, 'p');
  const previewCc = createElement(document, 'p');
  const previewBcc = createElement(document, 'p');
  const previewAttachments = createElement(document, 'ul', 'bd-email-batch__preview-attachments');
  const previousButton = createElement(document, 'button', 'bd-email-batch__secondary', 'previous-message');
  previousButton.type = 'button';
  previousButton.textContent = 'Previous';
  const nextButton = createElement(document, 'button', 'bd-email-batch__secondary', 'next-message');
  nextButton.type = 'button';
  nextButton.textContent = 'Next';
  let currentIndex = 0;

  function renderMessagePreview() {
    const message = messages[currentIndex];
    previewSubject.textContent = message.subject || '(No subject)';
    previewRecipient.textContent = 'To: ' + (message.to.map(recipient => recipient.address).join(', ') || 'None');
    previewCc.textContent = message.cc.length ? 'Cc: ' + message.cc.map(recipient => recipient.address).join(', ') : 'Cc: None';
    previewBcc.textContent = message.bcc.length ? 'Bcc: ' + message.bcc.map(recipient => recipient.address).join(', ') : 'Bcc: None';
    previewBody.textContent = message.textBody;
    previewAttachments.replaceChildren();
    for (const attachment of message.attachments) {
      const item = createElement(document, 'li');
      item.textContent = attachment.fileName + ' · ' + formatSize(attachment.sizeBytes);
      previewAttachments.append(item);
    }
    previousButton.disabled = currentIndex === 0;
    nextButton.disabled = currentIndex >= messages.length - 1;
  }
  previousButton.addEventListener('click', () => {
    currentIndex = Math.max(0, currentIndex - 1);
    renderMessagePreview();
  });
  nextButton.addEventListener('click', () => {
    currentIndex = Math.min(messages.length - 1, currentIndex + 1);
    renderMessagePreview();
  });
  previewPanel.append(previewTitle, previewSubject, previewRecipient, previewCc, previewBcc, previewBody, previewAttachments, previousButton, nextButton);
  renderMessagePreview();

  const confirmationLabel = createElement(document, 'label', 'bd-email-batch__confirm-label');
  const confirmCheckbox = createElement(document, 'input', 'bd-email-batch__confirm', 'confirm-batch');
  confirmCheckbox.type = 'checkbox';
  const confirmText = createElement(document, 'span');
  confirmText.textContent = 'I have reviewed the sender, recipient count and message previews.';
  confirmationLabel.append(confirmCheckbox, confirmText);
  confirmCheckbox.setAttribute('aria-label', 'Confirm the email batch after reviewing its messages');
  const confirmButton = createElement(document, 'button', 'bd-email-batch__primary', 'confirm-batch-send');
  confirmButton.type = 'button';
  confirmButton.textContent = 'Confirm and start sending';
  confirmButton.disabled = true;
  confirmCheckbox.addEventListener('change', () => {
    confirmButton.disabled = confirmCheckbox.checked !== true || typeof options.onConfirm !== 'function';
  });
  confirmButton.addEventListener('click', () => {
    if (confirmButton.disabled || confirmCheckbox.checked !== true || !options.onConfirm) return;
    options.onConfirm(messages.map(message => ({
      draftId: message.draftId,
      senderId: message.senderId,
      to: message.to.map(recipient => ({ ...recipient })),
      cc: message.cc.map(recipient => ({ ...recipient })),
      bcc: message.bcc.map(recipient => ({ ...recipient })),
      subject: message.subject,
      textBody: message.textBody,
      attachments: message.attachments.map(item => ({ ...item }))
    })), {
      confirmed: true,
      batchId,
      senderId: sender.id,
      messageCount: messages.length,
      recipientCount
    });
    progressStatus.textContent = 'Batch confirmation handed to Brightdesk. Waiting for progress updates.';
  });

  const progressBar = createElement(document, 'progress', 'bd-email-batch__progress', 'batch-progress');
  progressBar.max = messages.length;
  progressBar.value = 0;
  progressBar.setAttribute('aria-label', 'Email batch progress');
  const progressStatus = createElement(document, 'p', 'bd-email-batch__progress-status', 'batch-progress-status');
  progressStatus.setAttribute('role', 'status');
  progressStatus.setAttribute('aria-live', 'polite');
  progressStatus.setAttribute('aria-atomic', 'true');
  progressStatus.textContent = 'Not started.';

  let batchState = 'idle';
  const pauseButton = createElement(document, 'button', 'bd-email-batch__secondary', 'pause-batch');
  pauseButton.type = 'button';
  pauseButton.textContent = 'Pause sending';
  pauseButton.disabled = true;
  pauseButton.addEventListener('click', () => {
    if (pauseButton.disabled) return;
    if (batchState === 'paused' && options.onResume) options.onResume();
    else if (batchState === 'sending' && options.onPause) options.onPause();
  });
  const cancelButton = createElement(document, 'button', 'bd-email-batch__secondary', 'cancel-batch');
  cancelButton.type = 'button';
  cancelButton.textContent = 'Cancel unsent messages';
  cancelButton.disabled = true;
  cancelButton.addEventListener('click', () => {
    if (options.onCancel && !cancelButton.disabled) options.onCancel();
  });

  root.append(title, senderText, summary, limits, messageList, previewPanel,
    confirmationLabel, confirmButton, progressBar, progressStatus, pauseButton, cancelButton);

  function setProgress(progress) {
    if (!isRecord(progress)) fail('progress must be an object.');
    const states = ['idle', 'sending', 'paused', 'completed', 'cancelled', 'partial'];
    if (!states.includes(progress.state)) fail('progress state is unsupported.');
    batchState = progress.state;
    const completed = Number.isSafeInteger(progress.completed)
      ? Math.min(messages.length, Math.max(0, progress.completed))
      : 0;
    progressBar.value = completed;
    const accepted = Number.isSafeInteger(progress.accepted) ? Math.max(0, progress.accepted) : 0;
    const rejected = Number.isSafeInteger(progress.rejected) ? Math.max(0, progress.rejected) : 0;
    const unknown = Number.isSafeInteger(progress.unknown) ? Math.max(0, progress.unknown) : 0;
    const cancelled = Number.isSafeInteger(progress.cancelled) ? Math.max(0, progress.cancelled) : 0;
    const labels = [
      completed + ' of ' + messages.length + ' messages processed',
      accepted + ' provider-accepted (inbox delivery not confirmed)',
      rejected + ' rejected',
      unknown + ' with unknown outcome',
      cancelled + ' cancelled'
    ];
    if (progress.state === 'paused') labels.push('paused');
    if (progress.state === 'cancelled') labels.push('cancelled');
    if (progress.state === 'partial') labels.push('partially completed');
    if (progress.state === 'completed') labels.push('completed');
    progressStatus.textContent = labels.join('; ') + '.';
    pauseButton.textContent = progress.state === 'paused' ? 'Resume sending' : 'Pause sending';
    pauseButton.disabled = progress.state === 'sending'
      ? typeof options.onPause !== 'function'
      : progress.state === 'paused'
        ? typeof options.onResume !== 'function'
        : true;
    cancelButton.disabled = !['sending', 'paused'].includes(progress.state)
      || typeof options.onCancel !== 'function';

    if (Array.isArray(progress.results)) {
      for (const result of progress.results) {
        if (!isRecord(result) || typeof result.draftId !== 'string' || !resultNodes.has(result.draftId)) continue;
        const node = resultNodes.get(result.draftId);
        if (Object.hasOwn(DELIVERY_STATUS_TEXT, result.status)) {
          node.textContent = DELIVERY_STATUS_TEXT[result.status];
        } else if (result.status === 'pending') {
          node.textContent = 'Pending';
        } else {
          node.textContent = 'Unknown status';
        }
      }
    }
  }

  return {
    element: root,
    controls: {
      messageList,
      progressBar,
      progressStatus,
      confirmCheckbox,
      confirmButton,
      pauseButton,
      cancelButton,
      previewPanel,
      previewBody,
      previousButton,
      nextButton
    },
    getMessages() {
      return messages.map(message => ({
        draftId: message.draftId,
        senderId: message.senderId,
        to: message.to.map(recipient => ({ ...recipient })),
        cc: message.cc.map(recipient => ({ ...recipient })),
        bcc: message.bcc.map(recipient => ({ ...recipient })),
        subject: message.subject,
        textBody: message.textBody,
        attachments: message.attachments.map(item => ({ ...item }))
      }));
    },
    setProgress
  };
}

import { createEmailComposer } from './vendor/brightdesk-design-system/email.js';

const brightdeskEmailButton = document.getElementById('brightdesk-email-open');
const brightdeskEmailDialog = document.getElementById('brightdesk-email-dialog');
const brightdeskEmailClose = document.getElementById('brightdesk-email-close');
const brightdeskEmailComposerHost = document.getElementById('brightdesk-email-composer');
const documentTitle = document.getElementById('doc-title');

if (
  brightdeskEmailButton
  && brightdeskEmailDialog
  && brightdeskEmailClose
  && brightdeskEmailComposerHost
  && window.brightdesk?.launchAppId === 'sheets'
) {
  brightdeskEmailButton.hidden = false;

  function createComposer() {
    brightdeskEmailComposerHost.replaceChildren();
    const subject = documentTitle?.value?.trim() || '';

    const composer = createEmailComposer({
      document,
      title: 'New email',
      senders: [],
      initialDraft: {
        senderId: '',
        to: [],
        cc: [],
        bcc: [],
        subject,
        textBody: '',
        attachments: []
      },
      onOpenMailApp: async draft => {
        const openDefaultMailApp = window.brightdesk?.openDefaultMailApp;
        if (typeof openDefaultMailApp !== 'function') {
          return {
            ok: false,
            message: 'The default mail app handoff is not available in this Sheets build.'
          };
        }
        return openDefaultMailApp({
          to: draft.to,
          cc: draft.cc,
          bcc: draft.bcc,
          subject: draft.subject,
          textBody: draft.textBody,
          attachments: draft.attachments
        });
      }
    });

    brightdeskEmailComposerHost.append(composer.element);
    return composer;
  }

  brightdeskEmailButton.addEventListener('click', () => {
    createComposer();
    if (!brightdeskEmailDialog.open) brightdeskEmailDialog.showModal();
    const recipient = brightdeskEmailComposerHost.querySelector('input[type="email"]');
    recipient?.focus();
  });

  brightdeskEmailClose.addEventListener('click', () => {
    if (brightdeskEmailDialog.open) brightdeskEmailDialog.close();
  });

  brightdeskEmailDialog.addEventListener('click', event => {
    if (event.target === brightdeskEmailDialog) brightdeskEmailDialog.close();
  });

  brightdeskEmailDialog.addEventListener('close', () => {
    brightdeskEmailComposerHost.replaceChildren();
  });
}

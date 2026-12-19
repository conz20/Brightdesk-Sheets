const { contextBridge, ipcRenderer } = require('electron');

const launchArgument = process.argv.find(argument => argument.startsWith('--brightdesk-app='));
const launchAppId = launchArgument ? launchArgument.slice('--brightdesk-app='.length) : null;
const supportedApps = new Set(['pages', 'sheets', 'slides', 'notes', 'database', 'forms', 'lists', 'planner', 'todo', 'loop']);

contextBridge.exposeInMainWorld('brightdesk', {
  launchAppId: supportedApps.has(launchAppId) ? launchAppId : null,
  openVoiceConversionManager: () => {
    if (typeof window === 'undefined' || window.navigator?.userActivation?.isActive !== true) {
      return Promise.reject(new Error('Open voice conversion from a direct user action.'));
    }
    return ipcRenderer.invoke('brightdesk:voice-conversion:open-manager');
  },
  platform: process.platform,
  version: process.env.npm_package_version || '0.1.0',
  getVersion: () => ipcRenderer.invoke('app:version'),
  setUnsavedChanges: unsaved => ipcRenderer.invoke('window:unsaved', unsaved === true),
  setTitleBarDark: dark => ipcRenderer.invoke('window:title-bar-dark', dark === true),
  onFinishClose: finish => ipcRenderer.on('window:finish-close', async (_event, choice) => {
    let ready = false;
    try { ready = await finish(choice) === true; } catch (error) { console.error('The file could not be saved before closing.', error); }
    await ipcRenderer.invoke('window:close-ready', ready);
  }),
  useClipboard: command => ipcRenderer.invoke('window:clipboard', command),
  listPrinters: () => ipcRenderer.invoke('print:printers'),
  printPreview: choices => ipcRenderer.invoke('print:preview', choices),
  printDocument: (choices, pages, count) => ipcRenderer.invoke('print:send', choices, pages, count),
  printWithSystem: choices => ipcRenderer.invoke('print:system', choices),
  savePrintedPdf: (choices, pages, count, title) => ipcRenderer.invoke('print:save-pdf', choices, pages, count, title),
  composeEmail: message => ipcRenderer.invoke('email:compose', message),
  armSpeechMicrophone: () => window.navigator?.userActivation?.isActive === true
    ? ipcRenderer.invoke('speech:arm-microphone')
    : Promise.reject(new Error('Start dictation from a direct user action.')),
  disarmSpeechMicrophone: () => ipcRenderer.invoke('speech:disarm-microphone'),
  startSpeech: () => ipcRenderer.invoke('speech:start'),
  recogniseSpeech: samples => ipcRenderer.invoke('speech:recognise', samples),
  stopSpeech: () => ipcRenderer.invoke('speech:stop'),
  openFile: () => ipcRenderer.invoke('file:open'),
  exportFile: (payload) => ipcRenderer.invoke('file:export', payload),
  saveProject: (project) => ipcRenderer.invoke('project:save', project),
  loadProject: () => ipcRenderer.invoke('project:open'),
  exportPdf: (payload) => ipcRenderer.invoke('file:pdf', payload),
  checkForUpdates: () => ipcRenderer.invoke('updates:check'),
  downloadUpdate: () => ipcRenderer.invoke('updates:download'),
  installUpdate: () => ipcRenderer.invoke('updates:install'),
  onUpdateState: (callback) => ipcRenderer.on('updates:state', (_event, value) => callback(value)),
  listLanguagePacks: () => ipcRenderer.invoke('languages:list'),
  installLanguagePack: (code) => ipcRenderer.invoke('languages:install', code),
  setProofingLanguage: (code) => ipcRenderer.invoke('languages:set-proofing', code),
  listDictionaries: () => ipcRenderer.invoke('dictionaries:list'),
  listDictionaryCatalogue: () => ipcRenderer.invoke('dictionaries:catalog'),
  checkSpelling: (payload) => ipcRenderer.invoke('dictionaries:check', payload)
});

window.addEventListener('DOMContentLoaded', () => {
  const actions = document.querySelector('.top-actions');
  if (!actions || document.getElementById('open-voice-conversion')) return;
  const button = document.createElement('button');
  button.type = 'button';
  button.id = 'open-voice-conversion';
  button.className = 'secondary';
  button.textContent = 'Voice conversion';
  button.addEventListener('click', () => {
    if (window.navigator?.userActivation?.isActive !== true) return;
    ipcRenderer.invoke('brightdesk:voice-conversion:open-manager').catch(() => {
      button.textContent = 'Voice conversion unavailable';
    });
  });
  actions.append(button);
});

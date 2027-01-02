const { contextBridge, ipcRenderer: bridge } = require('electron');

// The built-in checker marks wrong words itself. For the languages of src/own-spelling.js this asks that module.
// A checker set here stays until the window closes, so afterwards it passes the words on to the built-in one.
const { ipcRenderer: spellingBridge, webFrame } = require('electron');
let ownSpelling = null;
let passesWordsOn = false;
const followOwnSpelling = () => spellingBridge.on('spelling:own', (_event, language, builtIn) => {
  ownSpelling = language;
  if (!language && !passesWordsOn) return;
  passesWordsOn = true;
  webFrame.setSpellCheckProvider(language || builtIn, {
    spellCheck(words, done) {
      if (ownSpelling) spellingBridge.invoke('spelling:own-check', words).then(done, () => done([]));
      else done(words.filter(word => webFrame.isWordMisspelled(word)));
    }
  });
});
// The built-in checker gives no corrections of its own for words that were passed on, so they are asked for.
const withCorrections = place =>
  passesWordsOn && !ownSpelling && place.word && !place.fixes.length ? { ...place, fixes: webFrame.getWordSuggestions(place.word).slice(0, 5) } : place;

// Electron puts "Error invoking remote method 'file:open': Error:" before every reason. People see only the reason.
const ipcRenderer = {
  async invoke(...request) {
    try {
      return await bridge.invoke(...request);
    } catch (error) {
      throw new Error(String(error?.message ?? error).replace(/^Error invoking remote method '[^']*': (?:\w*Error: )?/, ''));
    }
  },
  on: (channel, listener) => bridge.on(channel, listener),
  removeListener: (channel, listener) => bridge.removeListener(channel, listener)
};

const launchArgument = process.argv.find(argument => argument.startsWith('--brightdesk-app='));
const launchAppId = launchArgument ? launchArgument.slice('--brightdesk-app='.length) : null;
const supportedApps = new Set(['pages', 'sheets', 'slides', 'notes', 'database', 'forms', 'lists', 'planner', 'todo', 'loop']);

contextBridge.exposeInMainWorld('brightdesk', {
  launchAppId: supportedApps.has(launchAppId) ? launchAppId : null,
  platform: process.platform,
  version: process.env.npm_package_version || '0.1.0',
  getVersion: () => ipcRenderer.invoke('app:version'),
  openVoiceConversion: () => ipcRenderer.invoke('brightdesk:voice-conversion:open-manager'),
  setUnsavedChanges: (unsaved, failed) => ipcRenderer.invoke('window:unsaved', unsaved === true, failed === true),
  setTitleBarDark: dark => ipcRenderer.invoke('window:title-bar-dark', dark === true),
  setWindowLanguage: code => ipcRenderer.invoke('window:language', String(code)),
  // Asked before anything else runs, so the answer has to be there at once.
  expectsSavedWork: () => bridge.sendSync('work:expected') === true,
  foundSavedWork: language => ipcRenderer.invoke('work:found', String(language)),
  tellMissingWork: () => ipcRenderer.invoke('work:missing'),
  tellDamagedWork: (texts, language) => ipcRenderer.invoke('work:damaged', texts, language),
  onFinishClose: finish => ipcRenderer.on('window:finish-close', async (_event, choice) => {
    let ready = false;
    try { ready = await finish(choice) === true; } catch (error) { console.error('The file could not be saved before closing.', error); }
    await ipcRenderer.invoke('window:close-ready', ready);
  }),
  useClipboard: command => ipcRenderer.invoke('window:clipboard', command),
  listPrinters: () => ipcRenderer.invoke('print:printers'),
  printerAbilities: name => ipcRenderer.invoke('print:abilities', name),
  addPrinter: () => ipcRenderer.invoke('print:add-printer'),
  printPreview: choices => ipcRenderer.invoke('print:preview', choices),
  printDocument: (choices, pages, count) => ipcRenderer.invoke('print:send', choices, pages, count),
  printWithSystem: (choices, pages, count) => ipcRenderer.invoke('print:system', choices, pages, count),
  savePrintedPdf: (choices, pages, count, title) => ipcRenderer.invoke('print:save-pdf', choices, pages, count, title),
  composeEmail: message => ipcRenderer.invoke('email:compose', message),
  armSpeechMicrophone: () => window.navigator?.userActivation?.isActive === true
    ? ipcRenderer.invoke('speech:arm-microphone')
    : Promise.reject(new Error('Start dictation from a direct user action.')),
  disarmSpeechMicrophone: () => ipcRenderer.invoke('speech:disarm-microphone'),
  startSpeech: language => ipcRenderer.invoke('speech:start', language),
  recogniseSpeech: samples => ipcRenderer.invoke('speech:recognise', samples),
  stopSpeech: () => ipcRenderer.invoke('speech:stop'),
  speechBackup: {
    available: () => ipcRenderer.invoke('speech:backup-available'),
    start: () => ipcRenderer.invoke('brightdesk:dictation:v1:start', { languageTag: 'en', device: { kind: 'system-default' } }),
    stop: sessionId => ipcRenderer.invoke('brightdesk:dictation:v1:stop', { sessionId }),
    onEvent: listener => {
      const forward = (_event, value) => listener(value);
      ipcRenderer.on('brightdesk:dictation:v1:event', forward);
      return () => ipcRenderer.removeListener('brightdesk:dictation:v1:event', forward);
    }
  },
  openFile: () => ipcRenderer.invoke('file:open'),
  onFileWaiting: tell => ipcRenderer.on('file:waiting', () => tell()),
  isFileWaiting: () => ipcRenderer.invoke('file:is-waiting'),
  openWaitingFile: () => ipcRenderer.invoke('file:open-waiting'),
  forgetWaitingFile: () => ipcRenderer.invoke('file:forget-waiting'),
  // Imported templates. The window refers to them only by id; it never sees where they are kept.
  templates: Object.freeze({
    list: () => ipcRenderer.invoke('templates:list'),
    import: () => ipcRenderer.invoke('templates:import'),
    open: id => ipcRenderer.invoke('templates:open', String(id)),
    preview: id => ipcRenderer.invoke('templates:preview', String(id)),
    rename: (id, name) => ipcRenderer.invoke('templates:rename', String(id), String(name)),
    remove: id => ipcRenderer.invoke('templates:remove', String(id)),
    findOnline: () => ipcRenderer.invoke('templates:find-online')
  }),
  unlockFile: password => ipcRenderer.invoke('file:unlock', password),
  openExternal: address => ipcRenderer.invoke('links:open-external', address),
  exportFile: (payload, password) => ipcRenderer.invoke('file:export', payload, password),
  saveProject: (project, password) => ipcRenderer.invoke('project:save', project, password),
  loadProject: () => ipcRenderer.invoke('project:open'),
  exportPdf: (payload) => ipcRenderer.invoke('file:pdf', payload),
  checkForUpdates: () => ipcRenderer.invoke('updates:check'),
  downloadUpdate: () => ipcRenderer.invoke('updates:download'),
  installUpdate: () => ipcRenderer.invoke('updates:install'),
  onUpdateState: (callback) => ipcRenderer.on('updates:state', (_event, value) => callback(value)),
  listLanguagePacks: () => ipcRenderer.invoke('languages:list'),
  installLanguagePack: (code) => ipcRenderer.invoke('languages:install', code),
  setProofingLanguage: (code) => ipcRenderer.invoke('languages:set-proofing', code),
  onSpellingMenu: callback => { followOwnSpelling(); ipcRenderer.on('spelling:menu', (_event, place) => callback(withCorrections(place))); },
  useSpellingMenu: choice => ipcRenderer.invoke('spelling:use', choice),
  listDictionaries: () => ipcRenderer.invoke('dictionaries:list'),
  listDictionaryCatalogue: () => ipcRenderer.invoke('dictionaries:catalog'),
  checkSpelling: (payload) => ipcRenderer.invoke('dictionaries:check', payload)
});

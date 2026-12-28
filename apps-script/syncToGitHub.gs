// Kopiuje listę płyt z arkusza do records.json w repo.
// Działa w tym samym projekcie Apps Script co doGet(). Dodaj właściwość skryptu GITHUB_TOKEN
// i uruchom raz setupSync().

const SYNC_FILE_URL = 'https://api.github.com/repos/Karol2846/wedding_winyls/contents/records.json';

function setupSync() {
  ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === 'syncToGitHub')
    .forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('syncToGitHub').timeBased().everyHours(1).create();
  syncToGitHub();
}

function syncToGitHub() {
  const records = JSON.parse(doGet().getContent());
  if (!Array.isArray(records) || !records.length) {
    throw new Error('Lista jest pusta lub niepoprawna - nie nadpisuję records.json');
  }

  // bez "kupiono": rezerwacje nie tworzą commitów, a status i tak pochodzi z arkusza
  const rows = records.map(r => JSON.stringify({ id: r.id, autor: r.autor, album: r.album }));
  const content = '[\n' + rows.join(',\n') + '\n]\n';

  const current = github_('get');
  const currentContent = Utilities
    .newBlob(Utilities.base64Decode(current.content.replace(/\n/g, '')))
    .getDataAsString('UTF-8');
  if (currentContent === content) return;

  github_('put', {
    message: 'sync records.json from sheet',
    content: Utilities.base64Encode(content, Utilities.Charset.UTF_8),
    sha: current.sha
  });
}

function github_(method, body) {
  const token = PropertiesService.getScriptProperties().getProperty('GITHUB_TOKEN');
  if (!token) throw new Error('Brak właściwości skryptu GITHUB_TOKEN');
  const options = {
    method,
    headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json' }
  };
  if (body) {
    options.contentType = 'application/json';
    options.payload = JSON.stringify(body);
  }
  // odpowiedź inna niż 2xx rzuca wyjątek
  return JSON.parse(UrlFetchApp.fetch(SYNC_FILE_URL, options).getContentText());
}

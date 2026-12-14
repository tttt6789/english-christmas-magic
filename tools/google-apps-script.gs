/**
 * English Christmas Magic — приём результатов учеников в Google Таблицу.
 * Вставьте этот код в Расширения → Apps Script и поменяйте пароль ниже.
 */
const PASSWORD = 'ПРИДУМАЙТЕ-ПАРОЛЬ'; // этот пароль вы будете вводить на странице учителя

const HEADERS = ['Время', 'Ученик', 'День', 'Баллы', 'Из', 'Звёзды', 'Попытка', 'Лучший результат', 'Выполнено',
  'По шагам', 'Ответы', 'Засчитано вручную', 'Устройство', 'Досылка'];

function sheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName('Results');
  if (!sh) {
    sh = ss.insertSheet('Results');
    sh.appendRow(HEADERS);
    sh.setFrozenRows(1);
  }
  return sh;
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const d = JSON.parse(e.postData.contents);
    const student = String(d.student || '');
    const day = Number(d.day);
    if (!/^[a-z0-9-]{1,40}$/.test(student) || !(day >= 1 && day <= 60)) return out_({ ok: false });
    const best = d.bestMax ? d.bestScore + '/' + d.bestMax + ' ⭐' + (d.bestStars || 0) : '⭐' + (d.bestStars || 0);
    sheet_().appendRow([
      new Date(), student, day, d.score ?? '', d.max ?? '', d.stars ?? '', d.attempt || 1, best, d.doneOn ? "'" + d.doneOn : '',
      JSON.stringify(d.steps || []).slice(0, 2000), JSON.stringify(d.answers || {}).slice(0, 40000),
      (d.accepted || []).join(', '), String(d.device || '').slice(0, 20), d.backfill ? 'да' : '',
    ]);
    return out_({ ok: true });
  } finally {
    lock.releaseLock();
  }
}

function doGet(e) {
  if (!e.parameter.key || e.parameter.key !== PASSWORD) return out_({ error: 'bad key' });
  const values = sheet_().getDataRange().getValues();
  values.shift();
  const rows = values.map((r) => ({
    time: r[0], student: r[1], day: r[2], score: r[3], max: r[4], stars: r[5], attempt: r[6],
    doneOn: r[8], steps: r[9], answers: r[10], accepted: r[11], device: r[12], backfill: r[13],
  }));
  return out_({ rows });
}

function out_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

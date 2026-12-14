/**
 * الإعداد والقائمة داخل جدول Google: إنشاء الأوراق، البيانات المرجعية، استيراد الطلاب والجدول، الشعار،
 * روابط الشاشات، الملخص اليومي، وأرشفة بيانات التجربة ثم حذفها.
 * كل ما هنا يعمل داخل حساب المدرسة؛ الأسماء لا تُرسل إلى أي خدمة خارجية.
 */

function onOpen() {
  SpreadsheetApp.getUi().createMenu('المركز')
    .addItem('١. الإعداد الأولي (آمن للتكرار)', 'setup')
    .addItem('٢. استيراد الطلاب من جدول Google', 'menuImportStudents')
    .addItem('٣. استيراد جدول الحصص من جدول Google', 'menuImportTimetable')
    .addSeparator()
    .addItem('تعيين الشعار من ملف في Drive', 'menuSetLogo')
    .addItem('روابط شاشات الفصول', 'menuDisplayLinks')
    .addItem('إبطال رابط شاشة وإصدار رابط جديد', 'menuRotateDisplay')
    .addItem('تفعيل الملخص اليومي (قرابة 1:45 م)', 'menuDailyTrigger')
    .addItem('إيقاف الملخص اليومي', 'menuDailyTriggerOff')
    .addSeparator()
    .addItem('أرشفة بيانات التجربة ثم حذفها', 'menuResetTrial')
    .addToUi();
}

/** يشغّله مالك جدول البيانات من المحرر أو القائمة. ينشئ الناقص ولا يمس ما عدّله المشرف. */
function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  PropertiesService.getScriptProperties().setProperty('SS_ID', ss.getId());
  var report = [];
  Object.keys(SCHEMA).forEach(function (k) {
    var s = ss.getSheetByName(SHEET_NAMES[k]);
    if (!s) { s = ss.insertSheet(SHEET_NAMES[k]); report.push('أُنشئت ورقة ' + SHEET_NAMES[k]); }
    if (migrateHeader_(s, k)) report.push('رُحّلت أعمدة ' + SHEET_NAMES[k]);
    s.getRange(1, 1, 1, SCHEMA[k].length).setFontWeight('bold').setBackground('#0B1F4D').setFontColor('#FFFFFF');
    s.setFrozenRows(1);
    s.setRightToLeft(true);
  });
  resetCache_();
  var me = String(Session.getEffectiveUser().getEmail() || '').toLowerCase();
  seedIfEmpty_('settings', [
    ['school_name', 'مدارس الإيمان – قسم البنين', 'اسم المدرسة على الشاشات'],
    ['app_name', 'مركز الإشراف الصفي الذكي', 'اسم التطبيق'],
    ['allowed_domain', 'alimans.com', 'لا يدخل إلا حساب Google على هذا النطاق. يُعدَّل من هنا فقط'],
    ['notify_emails', '', 'بريد المشرف لاستقبال الإشعارات (أكثر من بريد: افصل بفاصلة)'],
    ['email_behavior', 'all', 'بريد عند رصد السلوك: all كل رصد، negative غير الإيجابي، urgent العاجل فقط، none بلا بريد'],
    ['email_include_names', 'لا', 'إظهار اسم الطالب في البريد: نعم / لا (الافتراضي لا)'],
    ['email_plans', 'نعم', 'بريد للمشرف عند رفع تحضير'],
    ['email_plan_reviews', 'نعم', 'بريد للمعلم عند مراجعة تحضيره'],
    ['email_teacher_clarification', 'نعم', 'بريد للمعلم عند طلب استيضاح'],
    ['daily_digest', 'لا', 'الملخص اليومي بالبريد قرابة 1:45 م'],
    ['watch_threshold', '3', 'عدد الملاحظات غير الإيجابية التي تُدرج الطالب في قائمة المتابعة خلال المدة'],
    ['school_days', '0,1,2,3,4', 'أيام الدراسة: 0 الأحد … 4 الخميس'],
    ['idle_title', 'بانتظار نشاط الحصة', 'عنوان الشاشة حين لا يوجد نشاط'],
    ['motivational_messages', 'أحسنتم، استمروا بهذا الحماس\nكل إجابة خطوة نحو الإتقان\nالتعاون يصنع الفريق الناجح\nركّز اليوم لتتقدم غدًا', 'رسائل تتبدل على الشاشات (سطر لكل رسالة)'],
    ['logo_file_id', '', 'معرّف ملف الشعار الرسمي في Drive (من القائمة: تعيين الشعار)'],
    ['app_url', '', 'رابط التطبيق المنشور (/exec). يُملأ تلقائيًا إن تُرك فارغًا'],
    ['public_display', 'لا', 'نشر ثانٍ للشاشات بوصول «أي شخص»: لا يُفعَّل إلا بعد اجتياز اختبار العزل في SECURITY.md'],
    ['display_url', '', 'رابط النشر الثاني للشاشات (يُستعمل فقط إن كان public_display = نعم)'],
  ]);
  ensureSettings_([['email_teacher_clarification', 'نعم', 'بريد للمعلم عند طلب استيضاح'], ['daily_digest', 'لا', 'الملخص اليومي'], ['public_display', 'لا', 'نشر ثانٍ للشاشات']]);
  seedIfEmpty_('users', [[me, 'مدير النظام', 'admin', '*', 'نعم', nowIso_(), nowIso_()]]);
  seedIfEmpty_('classrooms', [
    ['11-a', 'الحادي عشر ألف', '1', 'نعم'], ['11-b', 'الحادي عشر باء', '2', 'نعم'],
    ['11-c', 'الحادي عشر جيم', '3', 'نعم'], ['11-d', 'الحادي عشر دال', '4', 'نعم'],
  ]);
  // أوقات الحصص كما في الإصدارين المعتمدين السابقين (7 حصص من 7:10 إلى 13:30). تحتاج مطابقة بالتعميم الرسمي: انظر REPORT.md
  var src = 'الإصدارات السابقة المعتمدة؛ تُطابق بالتعميم الرسمي';
  seedIfEmpty_('periods', [['1', '07:10', '08:00', src], ['2', '08:00', '08:45', src], ['3', '08:45', '09:30', src], ['4', '09:30', '10:15', src],
    ['5', '10:45', '11:30', src], ['6', '11:30', '12:15', src], ['7', '12:50', '13:30', src]]);
  var cats = [];
  [['positive', ['المبادرة', 'التعاون', 'الاحترام', 'المشاركة', 'تحمل المسؤولية', 'الالتزام', 'التحسن الملحوظ']],
    ['followup', ['التأخر', 'عدم الاستعداد', 'المقاطعة', 'الإخلال بالنظام', 'عدم الالتزام بالتعليمات']],
    ['urgent', ['الاعتداء', 'التنمر', 'التهديد', 'المخالفات الجسيمة']]].forEach(function (g) {
    g[1].forEach(function (label) { var n = cats.length + 1; cats.push(['cat' + (n < 10 ? '0' : '') + n, label, g[0], 'نعم', String(n), 'من ملفات المشروع؛ بانتظار اعتماد المشرف']); });
  });
  seedIfEmpty_('categories', cats);
  resetCache_();
  withLock_(function () { classes_().forEach(function (cl) { if (!displayKey_(cl.id)) { rotateDisplayKey_(cl.id); report.push('أُصدر مفتاح شاشة ' + cl.id); } }); });
  CacheService.getScriptCache().removeAll(['display_keys', 'logo', 'unread_sup']);
  audit_({ email: me }, 'setup', 'all', report.join(' · ').slice(0, 400));
  var msg = 'تم الإعداد.' + (report.length ? '\n' + report.join('\n') : '') + '\n\nالخطوة التالية: استيراد الطلاب والجدول، ثم إضافة المشرف والمعلمين، ثم النشر كتطبيق ويب.';
  try { SpreadsheetApp.getUi().alert(msg); } catch (e) { console.log(msg); }
  return msg;
}

function key_() { return Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '').slice(0, 8); }

function seedIfEmpty_(name, rows) {
  var s = sheet_(name);
  if (s.getLastRow() > 1) return;
  s.getRange(2, 1, rows.length, SCHEMA[name].length).setNumberFormat('@')
    .setValues(rows.map(function (r) { r = r.slice(); while (r.length < SCHEMA[name].length) r.push(''); return r; }));
  delete DB_[name];
}
function ensureSettings_(list) {
  list.forEach(function (x) { if (!find_('settings', 'key', x[0])) append_('settings', [{ key: x[0], value: x[1], note: x[2] }]); });
}

/**
 * إن اختلفت رؤوس ورقة عن المخطط الحالي (ترقية من إصدار سابق): تُقرأ الصفوف بأسماء أعمدتها القديمة
 * ثم تُكتب بالترتيب الجديد. لا يضيع عمود معروف، والأعمدة المحذوفة من المخطط (مثل login_key) تُسقط عمدًا.
 */
function migrateHeader_(s, name) {
  var cols = SCHEMA[name];
  var last = s.getLastRow(), width = Math.max(s.getLastColumn(), 1);
  var head = s.getRange(1, 1, 1, width).getValues()[0].map(norm_);
  var same = cols.every(function (k, i) { return head[i] === k; });
  if (same) return false;
  if (last < 2) { s.getRange(1, 1, 1, Math.max(width, cols.length)).clearContent(); s.getRange(1, 1, 1, cols.length).setNumberFormat('@').setValues([cols]); return false; }
  var vals = s.getRange(2, 1, last - 1, width).getValues();
  var data = vals.map(function (r) { return cols.map(function (k) { var i = head.indexOf(k); return i > -1 ? safeCell_(norm_(r[i])) : ''; }); });
  s.getRange(1, 1, last, width).clearContent();
  s.getRange(1, 1, 1, cols.length).setNumberFormat('@').setValues([cols]);
  s.getRange(2, 1, data.length, cols.length).setNumberFormat('@').setValues(data);
  return true;
}

/* ===== استيراد الطلاب =====
 * ملفات 11000 بعد حفظها جداول Google. يقرأ كل الأوراق ويبحث عن الأعمدة: م، الشعبة، الاسم. الشعبة: أ ب ج د.
 * آمن للتكرار: المفتاح الفصل + الاسم بعد توحيد المسافات والهمزات، فالإعادة لا تضاعف الطلاب. */
var SECTION_TO_ID = { 'أ': '11-a', 'ا': '11-a', 'إ': '11-a', 'ب': '11-b', 'ج': '11-c', 'د': '11-d' };
function nameKey_(n) { return String(n).replace(/\s+/g, ' ').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة\b/g, 'ه').trim(); }

function menuImportStudents() {
  var ui = SpreadsheetApp.getUi();
  var r = ui.prompt('استيراد الطلاب', 'الصق رابط جدول Google الذي يحوي قوائم الشعب (الأعمدة: م، الشعبة، الاسم). أكثر من رابط: افصل بمسافة.', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  ui.alert(importStudents(r.getResponseText().split(/\s+/).filter(String)).message);
}

function importStudents(urls) {
  resetCache_();
  var found = [], skipped = 0;
  urls.forEach(function (u) {
    SpreadsheetApp.openByUrl(u).getSheets().forEach(function (sh) {
      var v = sh.getDataRange().getValues().map(function (row) { return row.map(norm_); });
      var head = -1;
      for (var i = 0; i < Math.min(v.length, 15); i++) if (v[i].indexOf('الاسم') > -1) { head = i; break; }
      if (head < 0) return;
      var iNo = v[head].indexOf('م'), iSec = v[head].indexOf('الشعبة'), iName = v[head].indexOf('الاسم');
      for (var j = head + 1; j < v.length; j++) {
        var name = String(v[j][iName] || '').replace(/\s+/g, ' ').trim();
        if (!name) continue;
        var sec = iSec > -1 ? String(v[j][iSec]).replace(/[^؀-ۿ]/g, '').slice(-1) : '';
        var cid = SECTION_TO_ID[sec];
        if (!cid) { skipped++; continue; }
        found.push({ class_id: cid, name: name.slice(0, 120), roll: iNo > -1 ? String(v[j][iNo]).slice(0, 10) : '' });
      }
    });
  });
  if (!found.length) return { added: 0, message: 'لم يُعثر على طلاب. تأكد من وجود الأعمدة: م، الشعبة، الاسم.' };
  return withLock_(function () {
    var exist = {}; rows_('students').forEach(function (s) { exist[s.class_id + '|' + nameKey_(s.name)] = 1; });
    var batch = 'b' + today_(); var add = [];
    found.forEach(function (f) {
      var k = f.class_id + '|' + nameKey_(f.name); if (exist[k]) return; exist[k] = 1;
      add.push({ id: uid_('s'), class_id: f.class_id, roll: f.roll, name: f.name, active: 'نعم', batch: batch, created_at: nowIso_(), updated_at: nowIso_() });
    });
    append_('students', add);
    var counts = {}; found.forEach(function (f) { counts[f.class_id] = (counts[f.class_id] || 0) + 1; });
    audit_({ email: Session.getEffectiveUser().getEmail() }, 'import_students', batch, 'في الملفات ' + found.length + ' · أضيف ' + add.length);
    return { added: add.length, found: found.length, skipped: skipped, counts: counts,
      message: 'في الملفات ' + found.length + ' طالبًا، أضيف ' + add.length + ' (والموجود سابقًا تُرك).' + (skipped ? ' تُجوهل ' + skipped + ' صفًا بلا شعبة معروفة.' : '') + ' ' +
        Object.keys(counts).map(function (k) { return k + ': ' + counts[k]; }).join(' · ') };
  });
}

/* ===== استيراد جدول الحصص =====
 * من ورقة «بيانات» في ملف الجدول المعتمد (ALIMAN_Boys_Grade11_Timetable_S1_1448_v01) بعد حفظه جدول Google.
 * الأعمدة: الشعبة، اليوم، الحصة، المادة، المعلم، (نوع الرمز). يستبدل جدول الفصول الواردة في الملف فقط،
 * ويحفظ المواد كما وردت دون فك الرموز. الخانة «العادية» تُقدَّم على الخانات المرافقة (11/X، _L، الدمج). */
var DAYS_AR = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

function menuImportTimetable() {
  var ui = SpreadsheetApp.getUi();
  var r = ui.prompt('استيراد جدول الحصص', 'الصق رابط ملف الجدول بعد حفظه جدول Google (ورقة «بيانات»).', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  ui.alert(importTimetable(r.getResponseText().trim()).message);
}

function importTimetable(url) {
  resetCache_();
  var book = SpreadsheetApp.openByUrl(url);
  var sh = book.getSheets().filter(function (s) { return s.getName().indexOf('بيانات') > -1; })[0];
  if (!sh) return { message: 'لم تُعثر على ورقة «بيانات» في الملف.' };
  var v = sh.getDataRange().getValues().map(function (row) { return row.map(function (x) { return norm_(x).replace(/[‎‏]/g, '').replace(/\s+/g, ' '); }); });
  var head = -1;
  for (var i = 0; i < Math.min(v.length, 15); i++) if (v[i].indexOf('الشعبة') > -1 && v[i].indexOf('اليوم') > -1) { head = i; break; }
  if (head < 0) return { message: 'لم تُعثر على الأعمدة: الشعبة، اليوم، الحصة، المادة.' };
  var col = function (n) { for (var k = 0; k < v[head].length; k++) if (v[head][k] === n || v[head][k].indexOf(n) === 0) return k; return -1; };
  var iSec = col('الشعبة'), iDay = col('اليوم'), iPer = col('الحصة'), iSub = col('المادة'), iTea = col('المعلم'), iType = col('نوع الرمز');
  var rows = []; var bad = 0; var maxP = Math.max.apply(null, periodsCfg_().map(function (p) { return p.period; }).concat([7]));
  var src = sh.getParent().getName();
  for (var j = head + 1; j < v.length; j++) {
    var m = String(v[j][iSec]).match(/(\d+)\s*(\S+)/); if (!m) continue;
    var cid = Number(m[1]) === 11 ? SECTION_TO_ID[m[2].slice(-1)] : null;
    var day = DAYS_AR.indexOf(v[j][iDay]); var per = Number(v[j][iPer]);
    if (!cid || day < 0 || !(per >= 1 && per <= maxP)) { bad++; continue; }
    rows.push({ class_id: cid, day: day, period: per, subject: v[j][iSub], teacher: iTea > -1 ? v[j][iTea] : '', code: iType > -1 ? v[j][iType] : '', source: src });
  }
  if (!rows.length) return { message: 'لم تُقرأ أي خانة صالحة (مرفوض ' + bad + ').' };
  return withLock_(function () {
    var ids = {}; rows.forEach(function (r) { ids[r.class_id] = 1; });
    var keep = rows_('timetable').filter(function (r) { return !ids[r.class_id]; });
    var s = sheet_('timetable');
    if (s.getLastRow() > 1) s.getRange(2, 1, s.getLastRow() - 1, SCHEMA.timetable.length).clearContent();
    DB_.timetable = [];
    append_('timetable', keep.concat(rows));
    audit_({ email: Session.getEffectiveUser().getEmail() }, 'import_timetable', Object.keys(ids).join(','), rows.length + ' خانة');
    return { imported: rows.length, rejected: bad, message: 'استُورد ' + rows.length + ' خانة لـ ' + Object.keys(ids).join('، ') + (bad ? ' (مرفوض ' + bad + ')' : '') + '. الإعادة تستبدل ولا تضاعف.' };
  });
}

/* ===== أدوات أخرى ===== */
function menuDisplayLinks() {
  resetCache_();
  var url = (yes_(setting_('public_display', 'لا')) && setting_('display_url', '')) || appUrl_();
  var html = '<div dir="rtl" style="font-family:Arial;font-size:14px">' + (url ? '' : '<p style="color:#C62828">انشر التطبيق أولًا ثم اكتب رابط /exec في الإعدادات (app_url).</p>') +
    classes_().map(function (cl) { var u = url + '?page=display&c=' + cl.id + '&k=' + displayKey_(cl.id); return '<p><b>' + esc_(cl.name) + '</b><br><input style="width:100%" value="' + esc_(u) + '" onclick="this.select()" readonly></p>'; }).join('') +
    '<p style="color:#666">افتح كل رابط على شاشة فصله فقط. لا ترسل الروابط في مجموعات عامة. لإبطال رابط: «إبطال رابط شاشة» من القائمة.</p></div>';
  audit_({ email: Session.getEffectiveUser().getEmail() }, 'view_display_links', 'menu', '');
  SpreadsheetApp.getUi().showModalDialog(HtmlService.createHtmlOutput(html).setWidth(620).setHeight(420), 'روابط شاشات الفصول');
}

function menuRotateDisplay() {
  var ui = SpreadsheetApp.getUi(); resetCache_();
  var r = ui.prompt('إبطال رابط شاشة', 'اكتب معرّف الفصل (' + classes_().map(function (c) { return c.id; }).join('، ') + '):', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  var id = r.getResponseText().trim();
  if (!find_('classrooms', 'id', id)) { ui.alert('فصل غير معروف'); return; }
  withLock_(function () { rotateDisplayKey_(id); });
  audit_({ email: Session.getEffectiveUser().getEmail() }, 'rotate_display_key', id, 'menu');
  ui.alert('أُبطل الرابط القديم لـ ' + id + '. افتح «روابط شاشات الفصول» لنسخ الجديد.');
}

function menuSetLogo() {
  var ui = SpreadsheetApp.getUi();
  var r = ui.prompt('الشعار الرسمي', 'الصق رابط ملف الشعار (PNG أو JPG) من مجلد «04 | الهوية البصرية» في Drive. لا يُعدَّل الملف ولا تُغيَّر مشاركته.', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  var m = r.getResponseText().match(/[-\w]{25,}/);
  if (!m) { ui.alert('لم أتعرف على معرّف الملف في الرابط'); return; }
  var f = DriveApp.getFileById(m[0]);
  if (!/^image\/(png|jpeg|svg\+xml|webp)$/.test(f.getMimeType())) { ui.alert('الملف ليس صورة PNG أو JPG. صدّر الشعار صورةً دون تعديل نسبه.'); return; }
  if (f.getSize() > 70000) ui.alert('تنبيه: حجم الشعار ' + Math.round(f.getSize() / 1024) + ' ك.ب. يُفضَّل أقل من 70 ك.ب لسرعة الشاشات (الأكبر يعمل لكن لا يُخزَّن مؤقتًا).');
  withLock_(function () { var row = find_('settings', 'key', 'logo_file_id'); if (row) update_('settings', row, { value: m[0] }); else append_('settings', [{ key: 'logo_file_id', value: m[0], note: 'الشعار' }]); });
  CacheService.getScriptCache().remove('logo');
  ui.alert('تم تعيين الشعار: ' + f.getName());
}

function menuDailyTrigger() { setDigestTrigger_(true); setSetting_('daily_digest', 'نعم'); SpreadsheetApp.getUi().alert('سيصل ملخص يومي للمشرف قرابة 1:45 م في أيام الدراسة.'); }
function menuDailyTriggerOff() { setDigestTrigger_(false); setSetting_('daily_digest', 'لا'); SpreadsheetApp.getUi().alert('أُوقف الملخص اليومي.'); }
function setSetting_(k, v) { withLock_(function () { var row = find_('settings', 'key', k); if (row) update_('settings', row, { value: v }); else append_('settings', [{ key: k, value: v, note: '' }]); }); }

/* ===== أرشفة بيانات التجربة ثم حذفها ===== */
var TRIAL_SHEETS = ['behavior', 'behavior_log', 'attendance', 'plans', 'activities', 'sessions', 'announcements', 'notifications'];
var RESET_PHRASE = 'أرشفة وحذف';

function menuResetTrial() {
  var ui = SpreadsheetApp.getUi(); resetCache_();
  var counts = TRIAL_SHEETS.map(function (k) { return SHEET_NAMES[k] + ': ' + Math.max(0, sheet_(k).getLastRow() - 1); }).join('، ');
  var r = ui.prompt('أرشفة بيانات التجربة ثم حذفها',
    'سيُنسخ أولًا كل ما في الأوراق التالية إلى جدول أرشيف جديد في Drive حسابك، ثم تُفرَّغ:\n' + counts +
    '\nتبقى الإعدادات والمستخدمون والفصول والجدول والفئات وسجل الاطلاع.\nللمتابعة اكتب: ' + RESET_PHRASE, ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK || r.getResponseText().trim() !== RESET_PHRASE) { ui.alert('أُلغي الحذف، ولم يتغير شيء.'); return; }
  // قائمة الطلاب لا تُمس إلا بموافقة ثانية صريحة (مثلًا عند استبدال قائمة اصطناعية بالقائمة الرسمية)
  var st = ui.alert('قائمة الطلاب', 'هل تريد أيضًا أرشفة قائمة الطلاب (' + Math.max(0, sheet_('students').getLastRow() - 1) + ') ثم تفريغها؟\nاختر «لا» إن كانت القائمة رسمية.', ui.ButtonSet.YES_NO);
  var res = resetTrialData(RESET_PHRASE, { students: st === ui.Button.YES });
  ui.alert(res.message);
}

/** لا يحذف إلا بعبارة التأكيد، ولا يحذف قبل نجاح الأرشفة والتحقق من عدد صفوفها */
function resetTrialData(phrase, opts) {
  if (phrase !== RESET_PHRASE) throw new Error('عبارة التأكيد غير صحيحة؛ لم يُحذف شيء');
  var sheets = TRIAL_SHEETS.concat(opts && opts.students ? ['students'] : []);
  var me = Session.getEffectiveUser().getEmail();
  return withLock_(function () {
    var src = ss_();
    var archive = SpreadsheetApp.create('أرشيف مركز الإشراف ' + today_() + ' ' + hm_().replace(':', ''));
    var total = 0;
    sheets.forEach(function (k) {
      var s = sheet_(k); var n = Math.max(0, s.getLastRow() - 1);
      var copy = s.copyTo(archive).setName(SHEET_NAMES[k]);
      if (Math.max(0, copy.getLastRow() - 1) !== n) throw new Error('فشل التحقق من أرشفة ' + SHEET_NAMES[k] + '؛ لم يُحذف شيء');
      total += n;
    });
    var blank = archive.getSheets().filter(function (s) { return sheets.map(function (k) { return SHEET_NAMES[k]; }).indexOf(s.getName()) < 0; });
    blank.forEach(function (s) { if (archive.getSheets().length > 1) archive.deleteSheet(s); });
    sheets.forEach(function (k) {
      var s = sheet_(k); if (s.getLastRow() > 1) s.getRange(2, 1, s.getLastRow() - 1, SCHEMA[k].length).clearContent();
    });
    classes_().forEach(function (c) { bump_(c.id); });
    audit_({ email: me }, 'archive_and_reset', archive.getId(), total + ' صفًا');
    return { archive_id: archive.getId(), archive_url: archive.getUrl(), rows: total, source: src.getId(),
      message: 'أُرشف ' + total + ' صفًا في: ' + archive.getName() + '\n' + archive.getUrl() + '\nثم فُرّغت أوراق التجربة.' };
  });
}

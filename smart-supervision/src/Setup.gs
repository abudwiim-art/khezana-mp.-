/**
 * الإعداد والقائمة داخل جدول Google: إنشاء الأوراق، البيانات المرجعية، استيراد الطلاب والجدول، حذف بيانات التجربة.
 * كل ما هنا يعمل داخل حساب المدرسة؛ الأسماء لا تُرسل إلى أي خدمة خارجية.
 */

function onOpen() {
  SpreadsheetApp.getUi().createMenu('المركز')
    .addItem('١. الإعداد الأولي (مرة واحدة)', 'setup')
    .addItem('٢. استيراد الطلاب من جدول Google', 'menuImportStudents')
    .addItem('٣. استيراد جدول الحصص من جدول Google', 'menuImportTimetable')
    .addSeparator()
    .addItem('روابط شاشات الفصول', 'menuDisplayLinks')
    .addItem('روابط دخول المستخدمين', 'menuLoginLinks')
    .addItem('إرسال روابط الدخول بالبريد', 'menuSendLoginLinks')
    .addItem('تعيين الشعار من ملف في Drive', 'menuSetLogo')
    .addItem('تفعيل الملخص اليومي بالبريد (1:45 م)', 'menuDailyTrigger')
    .addSeparator()
    .addItem('حذف بيانات التجربة كلها', 'menuResetTrial')
    .addToUi();
}

/** ينشئ الأوراق الناقصة ويضيف البيانات المرجعية دون المساس بما عدّله المشرف */
function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  PropertiesService.getScriptProperties().setProperty('SS_ID', ss.getId());
  Object.keys(SCHEMA).forEach(function (k) {
    var s = ss.getSheetByName(SHEET_NAMES[k]);
    if (!s) s = ss.insertSheet(SHEET_NAMES[k]);
    var cols = SCHEMA[k].length;
    s.getRange(1, 1, 1, cols).setNumberFormat('@').setValues([SCHEMA[k]]).setFontWeight('bold').setBackground('#0B1F4D').setFontColor('#FFFFFF');
    s.setFrozenRows(1);
    s.setRightToLeft(true);
  });
  DB_ = {};
  var me = String(Session.getEffectiveUser().getEmail() || '').toLowerCase();
  var domain = me.split('@')[1] || '';
  var consumer = /^(gmail|googlemail)\.com$/.test(domain); // حساب شخصي: لا تقييد بالنطاق، والدخول برابط شخصي

  seedIfEmpty_('settings', [
    ['school_name', 'مدارس الإيمان – قسم البنين', 'اسم المدرسة على الشاشات'],
    ['app_name', 'مركز الإشراف الصفي الذكي', 'اسم التطبيق'],
    ['allowed_domain', consumer ? '' : domain, 'لا يدخل بحساب Google إلا أصحاب هذا النطاق (فارغ في حساب Gmail)'],
    ['auth_mode', consumer ? 'link' : 'google', 'google: الدخول بحساب المدرسة · link: رابط دخول شخصي لكل مستخدم (يلزم عند النشر من Gmail)'],
    ['notify_emails', 'Mohamed.badeea@alimans.com', 'بريد المشرف لاستقبال الإشعارات (أكثر من بريد: افصل بفاصلة)'],
    ['email_behavior', 'all', 'بريد عند رصد السلوك: all كل رصد، negative غير الإيجابي، urgent العاجل فقط، none بلا بريد'],
    ['email_include_names', 'لا', 'إظهار اسم الطالب في البريد: نعم / لا (الاسم يظهر دائمًا داخل المركز)'],
    ['email_plans', 'نعم', 'بريد للمشرف عند رفع تحضير'],
    ['email_plan_reviews', 'نعم', 'بريد للمعلم عند مراجعة تحضيره'],
    ['watch_threshold', '3', 'عدد الملاحظات غير الإيجابية التي تُدرج الطالب في قائمة المتابعة خلال المدة'],
    ['school_days', '0,1,2,3,4', 'أيام الدراسة: 0 الأحد … 4 الخميس'],
    ['idle_title', 'بانتظار نشاط الحصة', 'عنوان الشاشة حين لا يوجد نشاط'],
    ['motivational_messages', 'أحسنتم، استمروا بهذا الحماس\nكل إجابة خطوة نحو الإتقان\nالتعاون يصنع الفريق الناجح\nركّز اليوم لتتقدم غدًا', 'رسائل تتبدل على الشاشات (سطر لكل رسالة)'],
    ['logo_file_id', '', 'معرّف ملف الشعار الرسمي في Drive (من القائمة: تعيين الشعار)'],
    ['app_url', '', 'رابط التطبيق المنشور (/exec). يُملأ تلقائيًا إن تُرك فارغًا'],
    ['display_url', '', 'اختياري: رابط نشر ثانٍ للشاشات فقط (الوصول: أي شخص) إن تعذر تسجيل دخول الشاشات بحساب المدرسة'],
  ]);
  seedIfEmpty_('users', [
    [me, 'مدير النظام', 'admin', '*', 'نعم'],
    ['mohamed.badeea@alimans.com', 'الأستاذ محمد عبد البديع', 'supervisor', '*', 'نعم'],
  ]);
  seedIfEmpty_('classrooms', [
    ['11-a', 'الحادي عشر ألف', '1', key_(), 'نعم'], ['11-b', 'الحادي عشر باء', '2', key_(), 'نعم'],
    ['11-c', 'الحادي عشر جيم', '3', key_(), 'نعم'], ['11-d', 'الحادي عشر دال', '4', key_(), 'نعم'],
  ]);
  seedIfEmpty_('periods', [['1', '07:10', '08:00'], ['2', '08:00', '08:45'], ['3', '08:45', '09:30'], ['4', '09:30', '10:15'], ['5', '10:45', '11:30'], ['6', '11:30', '12:15'], ['7', '12:50', '13:30']]);
  var cats = [];
  [['positive', ['المبادرة', 'التعاون', 'الاحترام', 'المشاركة', 'تحمل المسؤولية', 'الالتزام', 'التحسن الملحوظ']],
    ['followup', ['التأخر', 'عدم الاستعداد', 'المقاطعة', 'الإخلال بالنظام', 'عدم الالتزام بالتعليمات']],
    ['urgent', ['الاعتداء', 'التنمر', 'التهديد', 'المخالفات الجسيمة']]].forEach(function (g) {
    g[1].forEach(function (label) { var n = cats.length + 1; cats.push(['cat' + (n < 10 ? '0' : '') + n, label, g[0], 'نعم', String(n)]); });
  });
  seedIfEmpty_('categories', cats);
  CacheService.getScriptCache().removeAll(['display_keys', 'logo', 'unread']);
  try { SpreadsheetApp.getUi().alert('تم الإعداد. الخطوة التالية: استيراد الطلاب والجدول، ثم النشر كتطبيق ويب.'); } catch (e) { /* تشغيل من المحرر */ }
}

function key_() { return Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '').slice(0, 8); }

function seedIfEmpty_(name, rows) {
  var s = sheet_(name);
  if (s.getLastRow() > 1) return;
  s.getRange(2, 1, rows.length, SCHEMA[name].length).setNumberFormat('@').setValues(rows.map(function (r) { while (r.length < SCHEMA[name].length) r.push(''); return r; }));
}

/* ===== استيراد الطلاب =====
 * افتح ملف 11000 في Google Sheets (ملف ← فتح، أو «فتح باستخدام Google Sheets» من Drive)، ثم الصق رابطه هنا.
 * يقرأ كل الأوراق ويبحث عن الأعمدة: م، الشعبة، الاسم. الشعبة: أ ب ج د. */
var SECTION_TO_ID = { 'أ': '11-a', 'ا': '11-a', 'ب': '11-b', 'ج': '11-c', 'د': '11-d' };

function menuImportStudents() {
  var ui = SpreadsheetApp.getUi();
  var r = ui.prompt('استيراد الطلاب', 'الصق رابط جدول Google الذي يحوي قوائم الشعب (الأعمدة: م، الشعبة، الاسم). يمكنك لصق أكثر من رابط مفصولة بمسافة.', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  var res = importStudents(r.getResponseText().split(/\s+/).filter(String));
  ui.alert(res.message);
}



function importStudents(urls) {
  DB_ = {};
  var found = [];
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
        if (!cid) continue;
        found.push({ class_id: cid, name: name, roll: iNo > -1 ? v[j][iNo] : '' });
      }
    });
  });
  if (!found.length) return { added: 0, message: 'لم يُعثر على طلاب. تأكد من وجود الأعمدة: م، الشعبة، الاسم.' };
  return withLock_(function () {
    var exist = {}; rows_('students').forEach(function (s) { exist[s.class_id + '|' + s.name] = 1; });
    var batch = 'b' + today_();
    var add = [];
    found.forEach(function (f) {
      var k = f.class_id + '|' + f.name; if (exist[k]) return; exist[k] = 1;
      add.push({ id: uid_('s'), class_id: f.class_id, roll: f.roll, name: f.name, active: 'نعم', batch: batch });
    });
    append_('students', add);
    var counts = {}; found.forEach(function (f) { counts[f.class_id] = (counts[f.class_id] || 0) + 1; });
    audit_({ email: Session.getEffectiveUser().getEmail() }, 'import_students', batch, add.length + '');
    return { added: add.length, counts: counts, message: 'في الملفات ' + found.length + ' طالبًا، أضيف ' + add.length + ' (والمكرر تُرك). ' + Object.keys(counts).map(function (k) { return k + ': ' + counts[k]; }).join(' · ') };
  });
}

/* ===== استيراد جدول الحصص =====
 * من ورقة «بيانات» في ملف الجدول المعتمد بعد فتحه في Google Sheets. الأعمدة: الشعبة، اليوم، الحصة، المادة، المعلم.
 * يستبدل جدول الفصول الواردة في الملف فقط، ويحفظ المواد كما وردت دون فك الرموز. */
var DAYS_AR = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

function menuImportTimetable() {
  var ui = SpreadsheetApp.getUi();
  var r = ui.prompt('استيراد جدول الحصص', 'الصق رابط ملف الجدول بعد فتحه في Google Sheets (ورقة «بيانات»).', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  ui.alert(importTimetable(r.getResponseText().trim()).message);
}

function importTimetable(url) {
  DB_ = {};
  var book = SpreadsheetApp.openByUrl(url);
  var sh = book.getSheets().filter(function (s) { return s.getName().indexOf('بيانات') > -1; })[0] || book.getSheets()[book.getSheets().length - 1];
  var v = sh.getDataRange().getValues().map(function (row) { return row.map(function (x) { return norm_(x).replace(/[‎‏]/g, '').replace(/\s+/g, ' '); }); });
  var head = -1;
  for (var i = 0; i < Math.min(v.length, 15); i++) if (v[i].indexOf('الشعبة') > -1 && v[i].indexOf('اليوم') > -1) { head = i; break; }
  if (head < 0) return { message: 'لم تُعثر على الأعمدة: الشعبة، اليوم، الحصة، المادة.' };
  var col = function (n) { for (var k = 0; k < v[head].length; k++) if (v[head][k] === n || v[head][k].indexOf(n) === 0) return k; return -1; };
  var iSec = col('الشعبة'), iDay = col('اليوم'), iPer = col('الحصة'), iSub = col('المادة'), iTea = col('المعلم');
  var rows = []; var bad = 0;
  for (var j = head + 1; j < v.length; j++) {
    var m = v[j][iSec].match(/(\d+)\s*(\S+)/); if (!m) continue;
    var cid = Number(m[1]) === 11 ? SECTION_TO_ID[m[2].slice(-1)] : null;
    var day = DAYS_AR.indexOf(v[j][iDay]); var per = Number(v[j][iPer]);
    if (!cid || day < 0 || !per) { bad++; continue; }
    rows.push({ class_id: cid, day: day, period: per, subject: v[j][iSub], teacher: iTea > -1 ? v[j][iTea] : '' });
  }
  if (!rows.length) return { message: 'لم تُقرأ أي خانة صالحة (مرفوض ' + bad + ').' };
  return withLock_(function () {
    var ids = {}; rows.forEach(function (r) { ids[r.class_id] = 1; });
    var keep = rows_('timetable').filter(function (r) { return !ids[r.class_id]; });
    var s = sheet_('timetable');
    if (s.getLastRow() > 1) s.getRange(2, 1, s.getLastRow() - 1, SCHEMA.timetable.length).clearContent();
    DB_.timetable = [];
    append_('timetable', keep.concat(rows));
    return { message: 'استُورد ' + rows.length + ' خانة لـ ' + Object.keys(ids).join('، ') + (bad ? ' (مرفوض ' + bad + ')' : '') };
  });
}

/* ===== أدوات أخرى ===== */
function menuDisplayLinks() {
  DB_ = {};
  var url = setting_('display_url', '') || appUrl_();
  var html = '<div dir="rtl" style="font-family:Arial;font-size:14px">' + (url ? '' : '<p style="color:#C62828">انشر التطبيق أولًا ثم اكتب رابط /exec في الإعدادات (app_url).</p>') +
    classes_().map(function (cl) { var u = url + '?page=display&c=' + cl.id + '&k=' + cl.display_key; return '<p><b>' + esc_(cl.name) + '</b><br><input style="width:100%" value="' + esc_(u) + '" onclick="this.select()"></p>'; }).join('') +
    '<p style="color:#666">افتح كل رابط على شاشة فصله فقط. لا ترسل الروابط في مجموعات عامة.</p></div>';
  SpreadsheetApp.getUi().showModalDialog(HtmlService.createHtmlOutput(html).setWidth(620).setHeight(420), 'روابط شاشات الفصول');
}

function menuSetLogo() {
  var ui = SpreadsheetApp.getUi();
  var r = ui.prompt('الشعار الرسمي', 'الصق رابط ملف الشعار (PNG أو SVG) من مجلد «04 | الهوية البصرية» في Drive.', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  var m = r.getResponseText().match(/[-\w]{25,}/);
  if (!m) { ui.alert('لم أتعرف على معرّف الملف في الرابط'); return; }
  var f = DriveApp.getFileById(m[0]);
  if (f.getSize() > 70000) ui.alert('تنبيه: حجم الشعار ' + Math.round(f.getSize() / 1024) + ' ك.ب. يُفضَّل أقل من 70 ك.ب لسرعة الشاشات.');
  withLock_(function () { var row = find_('settings', 'key', 'logo_file_id'); if (row) update_('settings', row, { value: m[0] }); else append_('settings', [{ key: 'logo_file_id', value: m[0], note: 'الشعار' }]); });
  CacheService.getScriptCache().remove('logo');
  ui.alert('تم تعيين الشعار: ' + f.getName());
}

function menuDailyTrigger() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'dailyDigest') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('dailyDigest').timeBased().everyDays(1).atHour(13).nearMinute(45).inTimezone(TZ).create();
  SpreadsheetApp.getUi().alert('سيصل ملخص يومي للمشرف قرابة 1:45 م في أيام الدراسة.');
}

/** حذف كل بيانات التجربة المرتبطة بالطلاب دفعة واحدة (الأوراق المرجعية تبقى) */
function menuResetTrial() {
  var ui = SpreadsheetApp.getUi();
  var r = ui.prompt('حذف بيانات التجربة', 'سيُحذف: الطلاب، السلوك وسجله، الحضور، التحضير، الأنشطة والجلسات، الإعلانات، الوارد. لا يمكن التراجع إلا من سجل إصدارات الجدول.\nاكتب كلمة: حذف', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK || r.getResponseText().trim() !== 'حذف') { ui.alert('أُلغي الحذف'); return; }
  resetTrialData();
  ui.alert('تم حذف بيانات التجربة.');
}
function resetTrialData() {
  withLock_(function () {
    ['students', 'behavior', 'behavior_log', 'attendance', 'plans', 'activities', 'sessions', 'announcements', 'notifications'].forEach(function (k) {
      var s = sheet_(k); if (s.getLastRow() > 1) s.getRange(2, 1, s.getLastRow() - 1, SCHEMA[k].length).clearContent();
    });
    classes_().forEach(function (c) { bump_(c.id); });
    audit_({ email: Session.getEffectiveUser().getEmail() }, 'reset_trial_data', 'all', '');
  });
}

/* ===== روابط الدخول الشخصية (وضع link) ===== */
function ensureLoginKeys_() {
  return withLock_(function () {
    rows_('users').forEach(function (u) { if (u.email && !u.login_key) update_('users', u, { login_key: key_() + key_() }); });
    return rows_('users').filter(function (u) { return u.email && !/^(لا|no|false|0)$/i.test(u.active); });
  });
}
function loginLink_(u) { return appUrl_() + '?u=' + u.login_key; }

function menuLoginLinks() {
  DB_ = {};
  if (!appUrl_()) { SpreadsheetApp.getUi().alert('انشر التطبيق أولًا ثم اكتب رابط /exec في الإعدادات (app_url).'); return; }
  var users = ensureLoginKeys_();
  var html = '<div dir="rtl" style="font-family:Arial;font-size:14px">' + users.map(function (u) {
    return '<p><b>' + esc_(u.name) + '</b> <span style="color:#666">' + esc_(u.role) + '</span><br><input style="width:100%" value="' + esc_(loginLink_(u)) + '" onclick="this.select()"></p>';
  }).join('') + '<p style="color:#C62828">كل رابط مفتاح دخول لصاحبه وحده. لتعطيل رابط: امسح login_key في ورقة «المستخدمون» ثم افتح هذه النافذة لإنشاء رابط جديد.</p></div>';
  SpreadsheetApp.getUi().showModalDialog(HtmlService.createHtmlOutput(html).setWidth(640).setHeight(460), 'روابط دخول المستخدمين');
}

function menuSendLoginLinks() {
  var ui = SpreadsheetApp.getUi();
  DB_ = {};
  if (!appUrl_()) { ui.alert('انشر التطبيق أولًا ثم اكتب رابط /exec في الإعدادات (app_url).'); return; }
  var users = ensureLoginKeys_();
  var r = ui.alert('إرسال روابط الدخول', 'سيُرسل لكل مستخدم نشط (' + users.length + ') رابطه الشخصي إلى بريده. متابعة؟', ui.ButtonSet.YES_NO);
  if (r !== ui.Button.YES) return;
  var n = 0;
  users.forEach(function (u) {
    var ok = mail_(u.email, 'رابط دخولك | ' + setting_('app_name', 'مركز الإشراف الصفي'), ['السلام عليكم ' + u.name + '،', 'هذا رابط دخولك الشخصي إلى المركز. احفظه ولا تشاركه مع أحد:'], '?u=' + u.login_key);
    if (ok) n++;
  });
  ui.alert('أُرسل ' + n + ' من ' + users.length + '.');
}

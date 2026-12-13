/**
 * طبقة البيانات: كل ورقة في جدول Google هي جدول (مجموعة)، والصف الأول مفاتيح الأعمدة.
 * كل القيم تُخزَّن نصًا (تنسيق @) حتى لا يحوّل Sheets التواريخ والأوقات تلقائيًا.
 *
 * بقية الملفات لا تلمس SpreadsheetApp مباشرة، بل تستعمل الواجهة الصغيرة:
 *   rows_(name) · find_(name, key, val) · append_(name, objs) · update_(name, row, patch) · withLock_(fn)
 * فالانتقال إلى Firebase/Firestore لاحقًا يعني إعادة كتابة هذا الملف وحده:
 * كل ورقة ← مجموعة بالاسم نفسه، والمعرّف id ← معرّف المستند، و withLock_ ← معاملة (transaction).
 * التفاصيل في DATA_SCHEMA.md.
 */
var TZ = 'Asia/Bahrain';

var SCHEMA = {
  settings: ['key', 'value', 'note'],
  users: ['email', 'name', 'role', 'classes', 'active', 'created_at', 'updated_at'],
  classrooms: ['id', 'name', 'sort', 'active', 'key_hint', 'key_rotated_at'],
  students: ['id', 'class_id', 'roll', 'name', 'active', 'batch', 'created_at', 'updated_at'],
  periods: ['period', 'start', 'end', 'source'],
  timetable: ['class_id', 'day', 'period', 'subject', 'teacher', 'code', 'source'],
  categories: ['id', 'label', 'kind', 'active', 'sort', 'status'],
  behavior: ['id', 'client_id', 'created_at', 'updated_at', 'date', 'period', 'class_id', 'subject', 'student_id', 'category_id', 'category', 'kind', 'priority', 'status',
    'description', 'action_taken', 'recorded_by', 'recorded_by_name', 'supervisor_notes', 'owner_email', 'owner_name', 'review_date', 'outcome', 'improvement',
    'clarification_q', 'clarification_a', 'corrected', 'updated_by'],
  behavior_log: ['id', 'record_id', 'at', 'by_email', 'by_name', 'type', 'from', 'to', 'note'],
  attendance: ['key', 'date', 'period', 'class_id', 'student_id', 'status', 'by_email', 'at', 'created_at', 'created_by', 'edits', 'prev_status'],
  plans: ['id', 'client_id', 'created_at', 'updated_at', 'teacher_email', 'teacher_name', 'class_id', 'subject', 'date', 'period', 'objective', 'opening', 'assessment',
    'attachment', 'status', 'review_note', 'reviewed_by', 'reviewed_at', 'seen_at'],
  activities: ['id', 'created_at', 'by_email', 'by_name', 'type', 'title', 'body', 'options', 'correct', 'answer', 'duration', 'show_results'],
  sessions: ['id', 'activity_id', 'class_id', 'status', 'sent_at', 'received_at', 'started_at', 'ends_at', 'completed_at', 'result', 'show_results', 'by_name', 'updated_at'],
  announcements: ['id', 'created_at', 'by_name', 'text', 'targets', 'expires_at', 'kind'],
  notifications: ['id', 'at', 'audience', 'type', 'class_id', 'title', 'body', 'ref', 'dedupe', 'read', 'email_to', 'email_status', 'email_error'],
  audit: ['at', 'email', 'action', 'target', 'detail'],
};

/** أسماء الأوراق كما تظهر للمشرف في جدول Google */
var SHEET_NAMES = {
  settings: 'الإعدادات', users: 'المستخدمون', classrooms: 'الفصول', students: 'الطلاب', periods: 'أوقات الحصص', timetable: 'الجدول',
  categories: 'فئات السلوك', behavior: 'السلوك', behavior_log: 'سجل السلوك', attendance: 'الحضور', plans: 'التحضير', activities: 'الأنشطة',
  sessions: 'جلسات الشاشات', announcements: 'الإعلانات', notifications: 'الوارد', audit: 'سجل الاطلاع',
};

var DB_ = {};

function ss_() {
  var id = PropertiesService.getScriptProperties().getProperty('SS_ID');
  return id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet();
}

function sheet_(name) {
  var s = ss_().getSheetByName(SHEET_NAMES[name]);
  if (!s) throw new Error('الورقة «' + SHEET_NAMES[name] + '» غير موجودة. شغّل الإعداد من قائمة «المركز».');
  return s;
}

/** تحويل أي قيمة كتبها المستخدم يدويًا (تاريخ/وقت/رقم) إلى نص ثابت */
function norm_(v) {
  if (v instanceof Date) {
    if (v.getFullYear() < 1901) return Utilities.formatDate(v, TZ, 'HH:mm');
    return Utilities.formatDate(v, TZ, 'yyyy-MM-dd');
  }
  if (v === null || v === undefined) return '';
  return String(v).trim();
}

/** قراءة جدول كامل إلى مصفوفة كائنات، مع رقم الصف _row */
function rows_(name) {
  if (DB_[name]) return DB_[name];
  var s = sheet_(name);
  var last = s.getLastRow();
  var cols = SCHEMA[name].length;
  var out = [];
  if (last >= 2) {
    var head = s.getRange(1, 1, 1, cols).getValues()[0].map(norm_);
    var vals = s.getRange(2, 1, last - 1, cols).getValues();
    for (var i = 0; i < vals.length; i++) {
      var o = { _row: i + 2 };
      var empty = true;
      for (var j = 0; j < cols; j++) { var v = norm_(vals[i][j]); o[head[j] || SCHEMA[name][j]] = v; if (v !== '') empty = false; }
      if (!empty) out.push(o);
    }
  }
  DB_[name] = out;
  return out;
}

/** يمنع حقن الصيغ: نص يبدأ بـ = + - @ يُخزَّن بفاصلة عليا فلا يُنفَّذ صيغةً عند فتح الجدول أو تصديره */
function safeCell_(v) {
  var s = String(v);
  return /^[=+\-@]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s) ? "'" + s : s;
}
function toRow_(name, obj) {
  return SCHEMA[name].map(function (k) {
    var v = obj[k];
    if (v === null || v === undefined) return '';
    if (typeof v === 'object') return safeCell_(JSON.stringify(v));
    return safeCell_(String(v));
  });
}

function append_(name, objs) {
  if (!objs.length) return;
  var s = sheet_(name);
  var start = s.getLastRow() + 1;
  var data = objs.map(function (o) { return toRow_(name, o); });
  s.getRange(start, 1, data.length, SCHEMA[name].length).setNumberFormat('@').setValues(data);
  if (DB_[name]) objs.forEach(function (o, i) { var c = {}; SCHEMA[name].forEach(function (k, j) { c[k] = data[i][j]; }); c._row = start + i; DB_[name].push(c); });
}

/** تحديث صف موجود (يحتاج _row من القراءة) */
function update_(name, row, patch) {
  var cur = {};
  SCHEMA[name].forEach(function (k) { cur[k] = row[k]; });
  Object.keys(patch).forEach(function (k) { cur[k] = patch[k]; row[k] = patch[k] === null || patch[k] === undefined ? '' : (typeof patch[k] === 'object' ? JSON.stringify(patch[k]) : String(patch[k])); });
  sheet_(name).getRange(row._row, 1, 1, SCHEMA[name].length).setNumberFormat('@').setValues([toRow_(name, cur)]);
}

function find_(name, key, val) {
  var r = rows_(name);
  for (var i = 0; i < r.length; i++) if (r[i][key] === val) return r[i];
  return null;
}

function uid_(prefix) { return (prefix || '') + Utilities.getUuid().replace(/-/g, '').slice(0, 12); }
function nowIso_() { return new Date().toISOString(); }
function today_() { return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd'); }
function hm_() { return Utilities.formatDate(new Date(), TZ, 'HH:mm'); }
/** يوم الأسبوع بالتوقيت المحلي: 0 الأحد … 6 السبت */
function dow_(dateStr) { return new Date((dateStr || today_()) + 'T12:00:00Z').getUTCDay(); }
function addDays_(dateStr, n) { var d = new Date(dateStr + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
function isDate_(s) { return /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')); }
function str_(v, max) { return String(v === null || v === undefined ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max || 500); }
function text_(v, max) { return String(v === null || v === undefined ? '' : v).trim().slice(0, max || 2000); }
function parse_(s, dflt) { try { return s ? JSON.parse(s) : dflt; } catch (e) { return dflt; } }

function fail_(msg) { throw new Error(msg); }
function deny_(msg) { throw new Error(msg || 'غير مصرح لك بهذا الإجراء'); }

/** قفل كتابة واحد للسكربت كله يمنع التداخل بين الأجهزة */
function withLock_(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) fail_('النظام مشغول، أعد المحاولة بعد لحظات');
  try { DB_ = {}; return fn(); } finally { SpreadsheetApp.flush(); lock.releaseLock(); }
}
/** تفريغ ذاكرة الطلب: كل طلب يبدأ بقراءة حديثة */
function resetCache_() { DB_ = {}; SETTINGS_ = null; }

/* ===== الإعدادات ===== */
var SETTINGS_ = null;
function settings_() {
  if (SETTINGS_) return SETTINGS_;
  var m = {};
  rows_('settings').forEach(function (r) { m[r.key] = r.value; });
  SETTINGS_ = m;
  return m;
}
function setting_(key, dflt) { var v = settings_()[key]; return v === undefined || v === '' ? dflt : v; }
function settingList_(key) { return String(setting_(key, '')).split(/[,،\n]/).map(function (x) { return x.trim(); }).filter(String); }
function yes_(v) { return ['نعم', 'yes', 'true', '1', 'TRUE'].indexOf(String(v).trim()) > -1; }
function settingRow_(key) { return find_('settings', 'key', key); }

/* ===== الحصص والجدول ===== */
function periodsCfg_() {
  return rows_('periods').map(function (p) { return { period: Number(p.period), start: p.start, end: p.end }; })
    .filter(function (p) { return p.period && /^\d{2}:\d{2}$/.test(p.start) && /^\d{2}:\d{2}$/.test(p.end); })
    .sort(function (a, b) { return a.start < b.start ? -1 : 1; });
}
function schoolDays_() { return settingList_('school_days').map(Number); }

/** الحصة الجارية الآن (أو null) */
function periodNow_() {
  var d = dow_(); if (schoolDays_().indexOf(d) < 0) return null;
  var hm = hm_(); var ps = periodsCfg_();
  for (var i = 0; i < ps.length; i++) if (hm >= ps[i].start && hm < ps[i].end) return ps[i].period;
  return null;
}
function slot_(classId, dateStr, period) {
  var d = String(dow_(dateStr));
  var r = rows_('timetable').filter(function (x) { return x.class_id === classId && x.day === d && Number(x.period) === Number(period); });
  // الخانة العادية للشعبة تُقدَّم على الخانات المرافقة (11/X، _L، الدمج)
  return r.filter(function (x) { return !x.code || x.code === 'عادي'; })[0] || r[0] || null;
}
function daySchedule_(classId, dateStr) {
  var out = [];
  periodsCfg_().forEach(function (p) { var x = slot_(classId, dateStr, p.period); if (x) out.push({ period: p.period, subject: x.subject }); });
  return out;
}

function classes_() {
  return rows_('classrooms').filter(function (c) { return c.id && !inactive_(c.active); })
    .sort(function (a, b) { return Number(a.sort) - Number(b.sort); });
}
function className_(id) { var c = find_('classrooms', 'id', id); return c ? c.name : id; }

/** الحصة صالحة إن كانت في «أوقات الحصص» المعتمدة */
function validPeriod_(p) {
  p = Number(p);
  var ps = periodsCfg_();
  return ps.length ? ps.some(function (x) { return x.period === p; }) : p >= 1 && p <= 10;
}

/**
 * مركز الإشراف الصفي الذكي | مدارس الإيمان – قسم البنين
 * النسخة المجمعة 2.0.0-pilot: ملف واحد يكفي للتثبيت المختصر. لا تعدّله يدويًا؛ عدّل src/ ثم شغّل: node tools/build.js
 * المحتوى: Code.gs، Data.gs، Behavior.gs، Plans.gs، Display.gs، Setup.gs، والصفحات App.html، Display.html، Styles.html مضمّنة في HTML_BUNDLE.
 */

/* ============ Code.gs ============ */
/**
 * مركز الإشراف الصفي الذكي | مدارس الإيمان – قسم البنين
 * النسخة التجريبية على Google Apps Script + Google Sheets.
 * هذا الملف: نقطة الدخول، الهوية والأدوار، البوابة الموحدة api()، الوارد، البريد، سجل الاطلاع، الشعار.
 *
 * الأدوار: admin مدير النظام · supervisor المشرف الإداري · teacher المعلم · والشاشة بلا حساب (مفتاح فصلها فقط).
 * كل طلب يمر بـ caller_() ثم بجدول OPS الذي يحدد الأدوار المسموحة لكل عملية، ثم تتحقق كل دالة من الفصل والسجل.
 */

var APP_VERSION = '2.0.0-pilot';

function doGet(e) {
  var p = (e && e.parameter) || {};
  if (p.page === 'display') {
    var t = HtmlService.createTemplate(page_('Display'));
    t.classId = clean_(p.c, 20); t.key = clean_(p.k, 80);
    return t.evaluate().setTitle('شاشة الفصل | مدارس الإيمان')
      .addMetaTag('viewport', 'width=device-width, initial-scale=1');
  }
  var t2 = HtmlService.createTemplate(page_('App'));
  t2.route = clean_(p.r, 30); t2.refId = clean_(p.id, 60);
  return t2.evaluate().setTitle(setting_('app_name', 'مركز الإشراف الصفي الذكي') + ' | مدارس الإيمان')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/** قيم الرابط تُحقن في الصفحة، فلا يُقبل منها إلا الحروف اللاتينية والأرقام و - _ */
function clean_(v, max) { return String(v || '').replace(/[^\w-]/g, '').slice(0, max); }

function include(name) { return page_(name); }
/**
 * مصدر الصفحات: في المشروع متعدد الملفات تُقرأ من ملفات HTML نفسها،
 * وفي النسخة المجمعة dist/Code.gs تُقرأ من HTML_BUNDLE المضمّن في الملف نفسه.
 */
function page_(name) {
  if (typeof HTML_BUNDLE !== 'undefined' && HTML_BUNDLE[name] !== undefined) return HTML_BUNDLE[name];
  return HtmlService.createHtmlOutputFromFile(name).getContent();
}

/* ===== الهوية والصلاحيات ===== */
var ROLES = ['admin', 'supervisor', 'teacher'];
var ROLE_AR = { admin: 'مدير النظام', supervisor: 'المشرف الإداري', teacher: 'معلم' };
function inactive_(v) { return /^(لا|no|false|0)$/i.test(String(v || '').trim()); }

/**
 * المستخدم الحالي من حساب Google المدرسي فقط.
 * يُرفض الطلب إن لم تكشف Google البريد، أو كان خارج النطاق المسموح، أو غير مسجل، أو موقوفًا.
 * لا يوجد أي طريق دخول آخر (لا روابط دخول ولا كلمات مرور): ما لم تثبت الهوية فلا بيانات.
 */
function caller_() {
  var email = String(Session.getActiveUser().getEmail() || '').trim().toLowerCase();
  var domain = String(setting_('allowed_domain', '')).trim().toLowerCase();
  if (!email) return { email: '', role: null, reason: 'no_identity' };
  if (!domain || email.split('@')[1] !== domain) return { email: email, role: null, reason: 'domain' };
  var u = rows_('users').filter(function (x) { return String(x.email).trim().toLowerCase() === email; })[0];
  if (!u) return { email: email, role: null, reason: 'not_registered' };
  if (inactive_(u.active)) return { email: email, role: null, reason: 'inactive' };
  var role = { 'مدير': 'admin', 'مدير النظام': 'admin', 'مشرف': 'supervisor', 'المشرف': 'supervisor', 'معلم': 'teacher' }[String(u.role).trim()] || String(u.role).trim().toLowerCase();
  if (ROLES.indexOf(role) < 0) return { email: email, role: null, reason: 'bad_role' };
  var cls = String(u.classes || '').split(/[,،\s]+/).filter(String);
  return { email: email, name: u.name || email, role: role, classes: cls };
}
function isSup_(c) { return c.role === 'supervisor' || c.role === 'admin'; }
function isAdmin_(c) { return c.role === 'admin'; }
function canClass_(c, classId) {
  if (!c || !c.role || !classId) return false;
  if (!find_('classrooms', 'id', classId)) return false;
  if (isSup_(c)) return true;
  return c.classes.indexOf('*') > -1 || c.classes.indexOf(classId) > -1;
}
function myClasses_(c) { return classes_().filter(function (x) { return canClass_(c, x.id); }); }

/* ===== البوابة الموحدة لكل طلبات الموظفين ===== */
var ALL = ['admin', 'supervisor', 'teacher'], SUP = ['admin', 'supervisor'], ADM = ['admin'];
var OPS = {
  boot: [ALL, function (c) { return boot_(c); }],
  students: [ALL, function (c, a) { return studentsOf_(c, a); }],
  recordBehavior: [ALL, function (c, a) { return recordBehavior_(c, a); }],
  listBehavior: [ALL, function (c, a) { return listBehavior_(c, a); }],
  getBehavior: [ALL, function (c, a) { return getBehavior_(c, a); }],
  updateBehavior: [SUP, function (c, a) { return updateBehavior_(c, a); }],
  correctBehavior: [ALL, function (c, a) { return correctBehavior_(c, a); }],
  answerClarification: [ALL, function (c, a) { return answerClarification_(c, a); }],
  behaviorSummary: [SUP, function (c, a) { return behaviorSummary_(c, a); }],
  getAttendance: [ALL, function (c, a) { return getAttendance_(c, a); }],
  saveAttendance: [ALL, function (c, a) { return saveAttendance_(c, a); }],
  attendanceSummary: [SUP, function (c, a) { return attendanceSummary_(c, a); }],
  submitPlan: [ALL, function (c, a) { return submitPlan_(c, a); }],
  listPlans: [ALL, function (c, a) { return listPlans_(c, a); }],
  getPlan: [ALL, function (c, a) { return getPlan_(c, a); }],
  reviewPlan: [SUP, function (c, a) { return reviewPlan_(c, a); }],
  sendActivity: [ALL, function (c, a) { return sendActivity_(c, a); }],
  controlSession: [ALL, function (c, a) { return controlSession_(c, a); }],
  sendAnnouncement: [ALL, function (c, a) { return sendAnnouncement_(c, a); }],
  overview: [ALL, function (c) { return overview_(c); }],
  dashboard: [SUP, function (c, a) { return dashboard_(c, a); }],
  inbox: [ALL, function (c, a) { return inbox_(c, a); }],
  markRead: [ALL, function (c, a) { return markRead_(c, a); }],
  displayLinks: [ADM, function (c) { return displayLinks_(c); }],
  newDisplayKey: [ADM, function (c, a) { return newDisplayKey_(c, a); }],
  listUsers: [ADM, function (c) { return listUsers_(c); }],
  saveUser: [ADM, function (c, a) { return saveUser_(c, a); }],
  getSettings: [ADM, function (c) { return getSettings_(c); }],
  saveSettings: [ADM, function (c, a) { return saveSettings_(c, a); }],
};

var DENY_AR = {
  no_identity: 'تعذر التحقق من هويتك. سجّل الدخول بحسابك المدرسي ثم أعد فتح الرابط.',
  domain: 'هذا الحساب خارج نطاق المدرسة المسموح. استخدم بريدك المدرسي.',
  not_registered: 'حسابك غير مسجل في النظام. اطلب من مدير النظام إضافته.',
  inactive: 'حسابك موقوف. راجع مدير النظام.',
  bad_role: 'دور حسابك غير معرّف. راجع مدير النظام.',
};

/** تُستدعى من المتصفح: google.script.run.api(op, args) */
function api(op, args) {
  try {
    resetCache_();
    var c = caller_();
    if (!c.role) {
      if (c.email) audit_({ email: c.email }, 'access_denied', String(op).slice(0, 40), c.reason);
      return { ok: false, denied: true, error: DENY_AR[c.reason] || DENY_AR.no_identity };
    }
    if (!Object.prototype.hasOwnProperty.call(OPS, op)) return { ok: false, error: 'عملية غير معروفة' };
    if (OPS[op][0].indexOf(c.role) < 0) {
      audit_(c, 'forbidden', op, c.role);
      return { ok: false, denied: true, error: 'غير مصرح لك بهذا الإجراء' };
    }
    args = args && typeof args === 'object' ? args : {};
    if (JSON.stringify(args).length > 30000) return { ok: false, error: 'حجم الطلب أكبر من المسموح' };
    return { ok: true, data: OPS[op][1](c, args) };
  } catch (err) {
    var msg = String(err && err.message || err);
    if (!/^[؀-ۿ«]/.test(msg)) { console.error(op + ': ' + msg); msg = 'تعذر تنفيذ الطلب. أعد المحاولة، وإن تكرر فأبلغ مدير النظام.'; }
    return { ok: false, error: msg };
  }
}

function boot_(c) {
  var cats = rows_('categories').filter(function (x) { return !inactive_(x.active); })
    .sort(function (a, b) { return Number(a.sort) - Number(b.sort); })
    .map(function (x) { return { id: x.id, label: x.label, kind: x.kind }; });
  return {
    version: APP_VERSION,
    me: { email: c.email, name: c.name, role: c.role, role_ar: ROLE_AR[c.role] },
    app_name: setting_('app_name', 'مركز الإشراف الصفي الذكي'), school_name: setting_('school_name', 'مدارس الإيمان – قسم البنين'),
    classes: myClasses_(c).map(function (x) { return { id: x.id, name: x.name }; }),
    all_classes: isSup_(c) ? classes_().map(function (x) { return { id: x.id, name: x.name }; }) : [],
    categories: cats, periods: periodsCfg_(), current_period: periodNow_(), today: today_(),
    subjects: uniqueSubjects_(), logo: logo_(),
    sheet_url: isAdmin_(c) ? ss_().getUrl() : null,
    staff: isSup_(c) ? rows_('users').filter(function (u) { return !inactive_(u.active); })
      .map(function (u) { return { email: u.email, name: u.name }; }) : [],
  };
}
function uniqueSubjects_() {
  var m = {}; rows_('timetable').forEach(function (r) { if (r.subject) m[r.subject] = 1; });
  return Object.keys(m).sort();
}

/* ===== الطلاب ===== */
function studentsOf_(c, a) {
  var cid = str_(a.class_id, 20);
  if (!canClass_(c, cid)) deny_();
  var list = rows_('students').filter(function (s) { return s.class_id === cid && !inactive_(s.active); })
    .sort(function (x, y) { return (Number(x.roll) || 999) - (Number(y.roll) || 999) || (x.name < y.name ? -1 : 1); })
    .map(function (s) { return { id: s.id, name: s.name, roll: s.roll }; });
  audit_(c, 'view_students', cid, list.length + ' طالب');
  return list;
}
function studentMap_() { var m = {}; rows_('students').forEach(function (s) { m[s.id] = s; }); return m; }

/* ===== الوارد والإشعارات =====
 * كل إشعار له جمهور: sup (المشرفون ومدير النظام) أو بريد معلم بعينه.
 * dedupe يمنع تكرار الإشعار والبريد للعملية نفسها (إعادة الإرسال، النقر المكرر، تشغيل المشغل مرتين).
 * يُسجَّل في الصف نفسه مصير البريد: sent أو failed مع السبب أو skipped، فلا يضيع السجل الأساسي إن فشل البريد. */
function notify_(o) {
  var dedupe = str_(o.dedupe || '', 120);
  if (dedupe && rows_('notifications').some(function (n) { return n.dedupe === dedupe; })) return null;
  var n = {
    id: uid_('n'), at: nowIso_(), audience: o.audience || 'sup', type: o.type, class_id: o.class_id || '', title: str_(o.title, 200),
    body: str_(o.body || '', 500), ref: o.ref || '', dedupe: dedupe, read: '', email_to: '', email_status: 'skipped', email_error: '',
  };
  if (o.mail && o.mail.to && [].concat(o.mail.to).length) {
    n.email_to = [].concat(o.mail.to).join(',');
    var r = mail_(o.mail.to, o.mail.subject, o.mail.lines, o.mail.link);
    n.email_status = r.ok ? 'sent' : 'failed'; n.email_error = r.ok ? '' : str_(r.error, 300);
  }
  append_('notifications', [n]);
  CacheService.getScriptCache().remove('unread_sup');
  return n.id;
}

function visibleNote_(c, n) { return isSup_(c) ? n.audience === 'sup' : n.audience === c.email; }

function inbox_(c, a) {
  var from = isDate_(a.from) ? a.from : addDays_(today_(), -14);
  if (a.class_id && !canClass_(c, a.class_id)) deny_();
  var list = rows_('notifications').filter(function (n) {
    if (!visibleNote_(c, n)) return false;
    if (n.at.slice(0, 10) < from) return false;
    if (a.class_id && n.class_id !== a.class_id) return false;
    if (a.type && n.type.indexOf(a.type) !== 0) return false;
    if (a.unread && n.read) return false;
    return true;
  }).sort(function (x, y) { return x.at < y.at ? 1 : -1; }).slice(0, 300);
  return list.map(function (n) {
    var o = { id: n.id, at: n.at, type: n.type, class_id: n.class_id, class_name: n.class_id ? className_(n.class_id) : '', title: n.title, body: n.body, ref: n.ref, read: !!n.read };
    if (isSup_(c)) { o.email_status = n.email_status; o.email_error = n.email_error; }
    return o;
  });
}
function markRead_(c, a) {
  return withLock_(function () {
    var ids = a.all ? null : [].concat(a.ids || []).map(function (x) { return str_(x, 40); });
    rows_('notifications').forEach(function (n) {
      if (!n.read && visibleNote_(c, n) && (!ids || ids.indexOf(n.id) > -1)) update_('notifications', n, { read: nowIso_() });
    });
    CacheService.getScriptCache().remove('unread_sup');
    return { ok: true };
  });
}
function unreadCount_(c) {
  if (!isSup_(c)) return rows_('notifications').filter(function (x) { return !x.read && x.audience === c.email; }).length;
  var cache = CacheService.getScriptCache(); var v = cache.get('unread_sup');
  if (v !== null && v !== undefined) return Number(v);
  var n = rows_('notifications').filter(function (x) { return !x.read && x.audience === 'sup'; }).length;
  cache.put('unread_sup', String(n), 60);
  return n;
}

/* ===== البريد ===== */
function appUrl_() {
  var u = setting_('app_url', '');
  if (u) return u;
  try { return ScriptApp.getService().getUrl() || ''; } catch (e) { return ''; }
}
function supervisorEmails_() { return settingList_('notify_emails'); }

/** يعيد {ok, error}. لا يرمي استثناء: فشل البريد لا يُفشل العملية الأصلية. */
function mail_(to, subject, lines, link) {
  var list = [].concat(to || []).filter(String);
  if (!list.length) return { ok: false, error: 'لا مستلم' };
  try {
    if (MailApp.getRemainingDailyQuota() < list.length) return { ok: false, error: 'نفدت حصة البريد اليومية' };
  } catch (e) { /* بعض البيئات لا تتيح الاستعلام */ }
  var url = appUrl_();
  var html = '<div dir="rtl" style="font-family:Tahoma,Arial;font-size:15px;line-height:1.8;color:#0B1F4D">' +
    lines.filter(String).map(function (l) { return '<div>' + esc_(l) + '</div>'; }).join('') +
    (url && link ? '<p><a href="' + esc_(url + link) + '" style="background:#0B1F4D;color:#fff;padding:8px 16px;border-radius:6px;text-decoration:none">فتح في المركز</a></p>' : '') +
    '<p style="color:#666;font-size:12px">' + esc_(setting_('school_name', 'مدارس الإيمان')) + ' · ' + esc_(setting_('app_name', 'مركز الإشراف الصفي الذكي')) + '</p></div>';
  try {
    MailApp.sendEmail({ to: list.join(','), subject: subject, htmlBody: html, name: setting_('app_name', 'مركز الإشراف الصفي') });
    return { ok: true };
  } catch (e) {
    console.error('تعذر إرسال البريد: ' + e);
    return { ok: false, error: String(e && e.message || e) };
  }
}
function esc_(s) { return String(s).replace(/[&<>"']/g, function (ch) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]; }); }

/** ملخص يومي للمشرف بأرقام بلا أسماء (يُفعَّل بمشغل زمني من قائمة «المركز» أو من صفحة الإعدادات) */
function dailyDigest() {
  resetCache_();
  var t = today_();
  if (schoolDays_().indexOf(dow_(t)) < 0) return;
  return withLock_(function () {
    var b = rows_('behavior').filter(function (r) { return r.date === t; });
    var open = rows_('behavior').filter(function (r) { return r.kind !== 'positive' && OPEN_STATUSES.indexOf(r.status) > -1; });
    var plans = rows_('plans').filter(function (p) { return p.date === t; });
    var att = rows_('attendance').filter(function (r) { return r.date === t; });
    var lines = ['ملخص اليوم ' + t,
      'السلوك المرصود اليوم: ' + b.length + ' (إيجابي ' + b.filter(function (r) { return r.kind === 'positive'; }).length + '، يحتاج متابعة ' + b.filter(function (r) { return r.kind === 'followup'; }).length + '، عاجل ' + b.filter(function (r) { return r.kind === 'urgent'; }).length + ')',
      'حالات مفتوحة إجمالًا: ' + open.length + ' · متابعات حان موعدها: ' + open.filter(function (r) { return r.review_date && r.review_date <= t; }).length,
      'تحضير اليوم: ' + plans.length + ' (بانتظار المراجعة ' + plans.filter(function (p) { return p.status === 'sent'; }).length + ')',
      'الحضور المرصود: ' + att.length + ' خانة (غياب ' + att.filter(function (r) { return r.status === 'absent'; }).length + '، تأخر ' + att.filter(function (r) { return r.status === 'late'; }).length + ')'];
    classes_().forEach(function (cl) { lines.push(cl.name + ': ' + b.filter(function (r) { return r.class_id === cl.id; }).length + ' رصد'); });
    return notify_({ type: 'digest', title: 'الملخص اليومي ' + t, body: lines.slice(1, 3).join(' · '), dedupe: 'digest:' + t,
      mail: { to: supervisorEmails_(), subject: 'ملخص اليوم | ' + setting_('app_name', 'مركز الإشراف'), lines: lines, link: '?r=home' } });
  });
}

/* ===== سجل الاطلاع والتعديل ===== */
function audit_(c, action, target, detail) {
  try {
    // appendRow ذرّي في Sheets، فيصلح خارج القفل. لا يُكتب فيه أي مفتاح شاشة أو سر.
    sheet_('audit').appendRow([nowIso_(), (c && c.email) || 'display', safeCell_(action), safeCell_(String(target || '')), safeCell_(String(detail || '').slice(0, 500))]);
  } catch (e) { console.error(e); }
}

/* ===== الشعار ===== */
function logo_() {
  var cache = CacheService.getScriptCache();
  var v = cache.get('logo');
  if (v) return v === '-' ? null : v;
  var id = setting_('logo_file_id', '');
  var out = null;
  if (id) {
    try {
      var blob = DriveApp.getFileById(id).getBlob();
      var type = blob.getContentType();
      if (/^image\/(png|jpeg|svg\+xml|webp)$/.test(type)) out = 'data:' + type + ';base64,' + Utilities.base64Encode(blob.getBytes());
    } catch (e) { console.error('تعذر قراءة الشعار: ' + e); }
  }
  if (!out) { cache.put('logo', '-', 600); return null; }
  if (out.length <= 95000) cache.put('logo', out, 21600); // حد التخزين المؤقت 100KB
  return out;
}

/* ===== إدارة المستخدمين والإعدادات (مدير النظام فقط) ===== */
function listUsers_(c) {
  audit_(c, 'view_users', 'users', '');
  return rows_('users').map(function (u) { return { email: u.email, name: u.name, role: u.role, classes: u.classes, active: !inactive_(u.active) }; });
}
function saveUser_(c, a) {
  var email = str_(a.email, 120).toLowerCase();
  var domain = String(setting_('allowed_domain', '')).toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/.test(email)) fail_('بريد غير صالح');
  if (!domain || email.split('@')[1] !== domain) fail_('البريد يجب أن يكون على نطاق المدرسة ' + domain);
  if (ROLES.indexOf(a.role) < 0) fail_('دور غير صالح');
  var classes = [].concat(a.classes || []).map(function (x) { return str_(x, 20); }).filter(String);
  if (classes.indexOf('*') < 0) classes.forEach(function (k) { if (!find_('classrooms', 'id', k)) fail_('فصل غير معروف: ' + k); });
  if (a.role === 'teacher' && !classes.length) fail_('حدد فصلًا واحدًا على الأقل للمعلم');
  var name = str_(a.name, 80) || email;
  return withLock_(function () {
    var u = rows_('users').filter(function (x) { return String(x.email).toLowerCase() === email; })[0];
    var row = { email: email, name: name, role: a.role, classes: a.role === 'teacher' ? classes.join(',') : '*', active: a.active === false ? 'لا' : 'نعم', updated_at: nowIso_() };
    if (u && email === c.email && (row.role !== 'admin' || row.active === 'لا')) fail_('لا يمكنك إزالة صلاحية مدير النظام عن حسابك أو إيقافه');
    if (u) update_('users', u, row); else append_('users', [Object.assign({ created_at: nowIso_() }, row)]);
    audit_(c, u ? 'update_user' : 'add_user', email, row.role + ' ' + row.classes + ' ' + row.active);
    return listUsers_(c);
  });
}

/** الإعدادات التي يجوز تعديلها من الواجهة. النطاق المسموح يُعدَّل من الجدول فقط، عمدًا. */
var EDITABLE_SETTINGS = {
  notify_emails: 'emails', email_behavior: ['all', 'negative', 'urgent', 'none'], email_include_names: ['نعم', 'لا'],
  email_plans: ['نعم', 'لا'], email_plan_reviews: ['نعم', 'لا'], email_teacher_clarification: ['نعم', 'لا'],
  watch_threshold: 'int', motivational_messages: 'text', idle_title: 'line', daily_digest: ['نعم', 'لا'], app_url: 'url', display_url: 'url',
};
function getSettings_(c) {
  var out = {};
  Object.keys(EDITABLE_SETTINGS).forEach(function (k) { out[k] = setting_(k, ''); });
  out.allowed_domain = setting_('allowed_domain', '');
  out.mail_quota = (function () { try { return MailApp.getRemainingDailyQuota(); } catch (e) { return null; } })();
  out.digest_active = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'dailyDigest'; });
  return out;
}
function saveSettings_(c, a) {
  var patch = {};
  Object.keys(a || {}).forEach(function (k) {
    var rule = EDITABLE_SETTINGS[k]; if (!rule) fail_('إعداد غير قابل للتعديل: ' + k);
    var v = rule === 'text' ? text_(a[k], 2000) : str_(a[k], 500);
    if (Array.isArray(rule) && rule.indexOf(v) < 0) fail_('قيمة غير صالحة للإعداد ' + k);
    if (rule === 'int' && !(Number(v) >= 1 && Number(v) <= 50)) fail_('رقم غير صالح للإعداد ' + k);
    if (rule === 'url' && v && !/^https:\/\/script\.google\.com\//.test(v)) fail_('الرابط يجب أن يكون رابط تطبيق ويب من script.google.com');
    if (rule === 'emails' && v.split(/[,،\s]+/).filter(String).some(function (e) { return !/^[^@\s]+@[^@\s]+$/.test(e); })) fail_('قائمة بريد غير صالحة');
    patch[k] = v;
  });
  withLock_(function () {
    Object.keys(patch).forEach(function (k) {
      var row = find_('settings', 'key', k);
      if (row) update_('settings', row, { value: patch[k] }); else append_('settings', [{ key: k, value: patch[k], note: '' }]);
    });
  });
  if (patch.daily_digest !== undefined) setDigestTrigger_(patch.daily_digest === 'نعم');
  audit_(c, 'update_settings', 'settings', Object.keys(patch).join(','));
  resetCache_();
  return getSettings_(c);
}
function setDigestTrigger_(on) {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'dailyDigest') ScriptApp.deleteTrigger(t); });
  if (on) ScriptApp.newTrigger('dailyDigest').timeBased().everyDays(1).atHour(13).nearMinute(45).inTimezone(TZ).create();
}

/* ============ Data.gs ============ */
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

/* ============ Behavior.gs ============ */
/**
 * الإشراف السلوكي (منقول من V1.4): 16 فئة في ثلاث مجموعات، 7 حالات، متابعة بمسؤول وموعد، سجل كامل لكل تغيير.
 * لا تشخيص ولا أحكام على الشخصية ولا قرارات عقابية آلية: كل إجراء يكتبه إنسان ويُنسب إليه.
 */
var STATUSES = ['new', 'seen', 'needs_clarification', 'in_progress', 'following', 'resolved', 'closed'];
var OPEN_STATUSES = ['new', 'seen', 'needs_clarification', 'in_progress', 'following'];
var STATUS_AR = { new: 'جديد', seen: 'تم الاطلاع', needs_clarification: 'يحتاج استيضاحًا', in_progress: 'قيد المعالجة', following: 'قيد المتابعة', resolved: 'تمت المعالجة', closed: 'مغلق' };
var KIND_AR = { positive: 'إيجابي', followup: 'يحتاج متابعة', urgent: 'عاجل' };
var PRIORITIES = ['normal', 'high', 'urgent'];
var IMPROVEMENT = ['improved', 'no_change', 'worse'];

function logB_(c, rec, type, from, to, note) {
  append_('behavior_log', [{ id: uid_('l'), record_id: rec.id, at: nowIso_(), by_email: c.email, by_name: c.name, type: type, from: from || '', to: to || '', note: note || '' }]);
}

/** رصد سلوك: المعلم لفصوله، والمشرف لكل الفصول. الحصة والمادة تُستنتجان من الجدول عند غيابهما. */


function recordBehavior_(c, a) {
  return withLock_(function () {
    var st = find_('students', 'id', str_(a.student_id, 40));
    if (!st || !canClass_(c, st.class_id)) deny_();
    var cat = find_('categories', 'id', str_(a.category_id, 40));
    if (!cat) fail_('فئة سلوك غير معروفة');
    var clientId = str_(a.client_id, 60).replace(/[^\w-]/g, '');
    if (clientId) {
      var ex = rows_('behavior').filter(function (r) { return r.client_id === clientId && r.recorded_by === c.email; })[0];
      if (ex) return { id: ex.id, duplicate: true }; // إعادة الإرسال لا تكرر السجل
    }
    var t = today_();
    var date = isDate_(a.date) ? a.date : t;
    if (date > t || date < addDays_(t, -14)) fail_('تاريخ الرصد خارج المدى المسموح (أسبوعان)');
    var period = a.period === '' || a.period === null || a.period === undefined ? (date === t ? periodNow_() : null) : Number(a.period);
    if (period !== null && !validPeriod_(period)) fail_('الحصة غير صالحة');
    var slot = period ? slot_(st.class_id, date, period) : null;
    var subject = str_(a.subject, 80) || (slot ? slot.subject : '');
    var kind = cat.kind;
    var description = text_(a.description, 1000);
    if (kind !== 'positive' && description.length < 3) fail_('اكتب وصفًا موضوعيًا للموقف (ما حدث، دون أحكام على الشخصية)');
    var priority = kind === 'urgent' ? 'urgent' : (PRIORITIES.indexOf(a.priority) > -1 ? a.priority : 'normal');
    var rec = {
      id: uid_('b'), client_id: clientId, created_at: nowIso_(), updated_at: nowIso_(), date: date, period: period || '', class_id: st.class_id, subject: subject,
      student_id: st.id, category_id: cat.id, category: cat.label, kind: kind, priority: priority, status: kind === 'positive' ? 'closed' : 'new',
      description: description, action_taken: text_(a.action_taken, 500), recorded_by: c.email, recorded_by_name: c.name,
    };
    append_('behavior', [rec]);
    logB_(c, rec, 'created', '', rec.status, '');
    audit_(c, 'record_behavior', st.id, rec.id + ' ' + kind);
    var title = (kind === 'urgent' ? 'حالة عاجلة: ' : kind === 'positive' ? 'سلوك إيجابي: ' : 'رصد سلوك: ') + cat.label;
    var body = className_(st.class_id) + (period ? ' · الحصة ' + period : '') + (subject ? ' · ' + subject : '') + ' · رصدها ' + c.name;
    var mode = setting_('email_behavior', 'all'); // all | negative | urgent | none
    var send = mode === 'all' || (mode === 'negative' && kind !== 'positive') || (mode === 'urgent' && kind === 'urgent');
    // اسم الطالب لا يدخل البريد إلا إن فعّله مدير النظام صراحة؛ داخل المركز يظهر للمشرف وحده
    var who = yes_(setting_('email_include_names', 'لا')) ? st.name : 'طالب في ' + className_(st.class_id);
    notify_({ type: 'behavior_' + kind, class_id: st.class_id, title: title, body: body, ref: rec.id, dedupe: 'beh:' + rec.id,
      mail: send ? { to: supervisorEmails_(), subject: (kind === 'urgent' ? '[عاجل] ' : '') + title + ' | ' + className_(st.class_id),
        lines: [title, 'الطالب: ' + who, body, description ? 'الوصف: ' + description : '', rec.action_taken ? 'الإجراء: ' + rec.action_taken : ''], link: '?r=behavior&id=' + rec.id } : null });
    return { id: rec.id, duplicate: false };
  });
}

function shapeB_(c, r, names) {
  var o = {
    id: r.id, date: r.date, period: r.period, class_id: r.class_id, class_name: className_(r.class_id), subject: r.subject,
    student_id: r.student_id, student_name: (names[r.student_id] || {}).name || '—', category_id: r.category_id, category: r.category, kind: r.kind,
    priority: r.priority, status: r.status, status_ar: STATUS_AR[r.status] || r.status, description: r.description, action_taken: r.action_taken,
    recorded_by: r.recorded_by, recorded_by_name: r.recorded_by_name, owner_email: r.owner_email, owner_name: r.owner_name, review_date: r.review_date,
    outcome: r.outcome, improvement: r.improvement, clarification_q: r.clarification_q, clarification_a: r.clarification_a, corrected: !!r.corrected,
    created_at: r.created_at, updated_at: r.updated_at,
  };
  if (isSup_(c)) o.supervisor_notes = r.supervisor_notes; // ملاحظات المشرف لا تظهر للمعلم
  return o;
}

function listBehavior_(c, a) {
  var to = isDate_(a.to) ? a.to : today_();
  var from = isDate_(a.from) ? a.from : addDays_(to, -30);
  if (a.class_id && !canClass_(c, a.class_id)) deny_();
  var names = studentMap_();
  var list = rows_('behavior').filter(function (r) {
    if (!canClass_(c, r.class_id)) return false;
    if (c.role === 'teacher' && !a.all_mine_classes && r.recorded_by !== c.email) return false; // المعلم يرى ما رصده هو
    if (a.status === 'open') { if (r.kind === 'positive' || OPEN_STATUSES.indexOf(r.status) < 0) return false; }
    else if (a.status && r.status !== a.status) return false;
    if (a.student_id) return r.student_id === a.student_id; // سجل الطالب كاملًا بلا قيد تاريخ
    if (r.date < from || r.date > to) return false;
    if (a.class_id && r.class_id !== a.class_id) return false;
    if (a.kind && r.kind !== a.kind && !(a.kind === 'negative' && r.kind !== 'positive')) return false;
    if (a.priority && r.priority !== a.priority) return false;
    return true;
  }).sort(function (x, y) { return x.created_at < y.created_at ? 1 : -1; }).slice(0, 500);
  audit_(c, 'view_behavior', a.student_id || a.class_id || 'all', from + '..' + to + ' (' + list.length + ')');
  return list.map(function (r) { return shapeB_(c, r, names); });
}

/** فتح سجل بتفاصيله وتاريخه. اطلاع المشرف على سجل «جديد» يحوله إلى «تم الاطلاع». */
function getBehavior_(c, a) {
  return withLock_(function () {
    var r = find_('behavior', 'id', str_(a.id, 40));
    if (!r || !canClass_(c, r.class_id)) deny_();
    if (c.role === 'teacher' && r.recorded_by !== c.email) deny_();
    if (isSup_(c) && r.status === 'new') {
      update_('behavior', r, { status: 'seen', updated_at: nowIso_() });
      logB_(c, r, 'status', 'new', 'seen', 'اطلاع تلقائي');
    }
    var hist = rows_('behavior_log').filter(function (l) { return l.record_id === r.id && (isSup_(c) || l.type !== 'supervisor_note'); })
      .map(function (l) { return { at: l.at, by_name: l.by_name, type: l.type, from: STATUS_AR[l.from] || l.from, to: STATUS_AR[l.to] || l.to, note: l.note }; });
    audit_(c, 'view_behavior_record', r.student_id, r.id);
    var st = find_('students', 'id', r.student_id) || {};
    var prior = rows_('behavior').filter(function (x) { return x.student_id === r.student_id && x.id !== r.id; });
    return {
      record: shapeB_(c, r, studentMap_()), history: hist,
      student_stats: isSup_(c) ? { positive: prior.filter(function (x) { return x.kind === 'positive'; }).length, negative: prior.filter(function (x) { return x.kind !== 'positive'; }).length, roll: st.roll } : null,
    };
  });
}

/** تحديث المسار (المشرف): الحالة، الأولوية، ملاحظاته، مسؤول المتابعة وموعد المراجعة، النتيجة ومؤشر التحسن */
function updateBehavior_(c, a) {
  if (!isSup_(c)) deny_();
  return withLock_(function () {
    var r = find_('behavior', 'id', str_(a.id, 40));
    if (!r) fail_('السجل غير موجود');
    var note = text_(a.note, 1000);
    var up = {};
    if (a.status && a.status !== r.status) {
      if (STATUSES.indexOf(a.status) < 0) fail_('حالة غير صالحة');
      if (['needs_clarification', 'resolved', 'closed'].indexOf(a.status) > -1 && note.length < 2) fail_(a.status === 'needs_clarification' ? 'اكتب ما يحتاج استيضاحًا' : 'اكتب الإجراء المتخذ أو سبب الإغلاق');
      up.status = a.status;
      if (a.status === 'needs_clarification') { up.clarification_q = note; up.clarification_a = ''; }
      logB_(c, r, 'status', r.status, a.status, note);
    }
    if (a.priority && a.priority !== r.priority) {
      if (PRIORITIES.indexOf(a.priority) < 0) fail_('أولوية غير صالحة');
      up.priority = a.priority; logB_(c, r, 'priority', r.priority, a.priority, '');
    }
    if (a.supervisor_notes !== undefined && text_(a.supervisor_notes, 2000) !== r.supervisor_notes) {
      up.supervisor_notes = text_(a.supervisor_notes, 2000); logB_(c, r, 'supervisor_note', '', '', up.supervisor_notes);
    }
    if (a.outcome !== undefined && text_(a.outcome, 1000) !== r.outcome) { up.outcome = text_(a.outcome, 1000); logB_(c, r, 'outcome', '', '', up.outcome); }
    if (a.improvement !== undefined && a.improvement !== r.improvement) {
      if (a.improvement && IMPROVEMENT.indexOf(a.improvement) < 0) fail_('مؤشر تحسن غير صالح');
      up.improvement = a.improvement || ''; logB_(c, r, 'improvement', r.improvement, a.improvement, '');
    }
    if ((a.owner_email && a.owner_email !== r.owner_email) || (a.review_date !== undefined && a.review_date !== r.review_date)) {
      var ownerEmail = a.owner_email || r.owner_email;
      var owner = rows_('users').filter(function (u) { return u.email.toLowerCase() === String(ownerEmail).toLowerCase() && !inactive_(u.active); })[0];
      if (!owner || !isDate_(a.review_date)) fail_('حدد مسؤول المتابعة وموعد المراجعة معًا');
      up.owner_email = owner.email; up.owner_name = owner.name; up.review_date = a.review_date;
      if (!up.status && ['new', 'seen'].indexOf(r.status) > -1) { up.status = 'following'; logB_(c, r, 'status', r.status, 'following', 'تلقائي عند إسناد المتابعة'); }
      logB_(c, r, 'followup_assigned', '', '', owner.name + ' · ' + a.review_date + (note ? ' · ' + note : ''));
      if (owner.email.toLowerCase() !== c.email) {
        notify_({ audience: owner.role === 'teacher' ? owner.email.toLowerCase() : 'sup', type: 'followup_assigned', class_id: r.class_id, title: 'أُسندت إليك متابعة: ' + r.category,
          body: className_(r.class_id) + ' · موعد المراجعة ' + a.review_date, ref: r.id, dedupe: 'own:' + r.id + ':' + owner.email + ':' + a.review_date,
          mail: { to: owner.email, subject: 'أُسندت إليك متابعة سلوكية | ' + className_(r.class_id), lines: ['أُسندت إليك متابعة: ' + r.category, className_(r.class_id), 'موعد المراجعة: ' + a.review_date, note ? 'ملاحظة: ' + note : ''], link: '?r=' + (owner.role === 'teacher' ? 'mine' : 'behavior') + '&id=' + r.id } });
      }
    }
    if (note && !up.status && !a.status) logB_(c, r, 'note', '', '', note);
    if (!Object.keys(up).length && !note) return { changed: false };
    up.updated_at = nowIso_(); up.updated_by = c.email;
    update_('behavior', r, up);
    audit_(c, 'update_behavior', r.student_id, r.id + ' ' + Object.keys(up).join(','));
    if (up.status === 'needs_clarification') {
      var writer = rows_('users').filter(function (u) { return String(u.email).toLowerCase() === r.recorded_by; })[0];
      var toTeacher = !writer || writer.role === 'teacher';
      notify_({ audience: toTeacher ? r.recorded_by : 'sup', type: 'clarification_request', class_id: r.class_id, title: 'طلب استيضاح: ' + r.category,
        body: r.date + ' · ' + note, ref: r.id, dedupe: 'clar:' + r.id + ':' + up.updated_at,
        mail: yes_(setting_('email_teacher_clarification', 'نعم')) ? { to: r.recorded_by, subject: 'طلب استيضاح على رصد سلوك | ' + className_(r.class_id),
          lines: ['يطلب المشرف استيضاحًا بخصوص: ' + r.category + ' (' + r.date + ')', 'السؤال: ' + note], link: '?r=mine&id=' + r.id } : null });
    }
    return { changed: true };
  });
}

/** تصحيح سجل: من رصده (قبل بدء المعالجة) أو المشرف. يُحفظ ما قبل التعديل وما بعده وسببه. */
function correctBehavior_(c, a) {
  return withLock_(function () {
    var r = find_('behavior', 'id', str_(a.id, 40));
    if (!r) fail_('السجل غير موجود');
    var own = r.recorded_by === c.email && ['new', 'seen', 'needs_clarification'].indexOf(r.status) > -1;
    if (!(isSup_(c) || own)) deny_('لا يمكن التصحيح بعد بدء المعالجة؛ راجع المشرف');
    var reason = text_(a.reason, 500); if (reason.length < 3) fail_('اكتب سبب التصحيح');
    var ch = a.changes || {}; var up = {}; var before = [];
    if (ch.category_id && ch.category_id !== r.category_id) {
      var cat = find_('categories', 'id', ch.category_id); if (!cat) fail_('فئة غير معروفة');
      before.push('الفئة: ' + r.category + ' ← ' + cat.label);
      up.category_id = cat.id; up.category = cat.label; up.kind = cat.kind;
    }
    if (ch.description !== undefined && text_(ch.description, 1000) !== r.description) { before.push('الوصف السابق: ' + r.description); up.description = text_(ch.description, 1000); }
    if (ch.action_taken !== undefined && text_(ch.action_taken, 500) !== r.action_taken) { before.push('الإجراء السابق: ' + r.action_taken); up.action_taken = text_(ch.action_taken, 500); }
    if (!Object.keys(up).length) return { changed: false };
    up.corrected = 'نعم'; up.updated_at = nowIso_(); up.updated_by = c.email;
    update_('behavior', r, up);
    logB_(c, r, 'correction', '', '', reason + ' | ' + before.join(' | '));
    audit_(c, 'correct_behavior', r.student_id, r.id);
    if (!isSup_(c)) notify_({ type: 'behavior_corrected', class_id: r.class_id, title: 'تصحيح رصد: ' + (up.category || r.category), body: c.name + ' · ' + reason, ref: r.id, dedupe: 'corr:' + r.id + ':' + up.updated_at });
    return { changed: true };
  });
}

/** ردّ المعلم على طلب الاستيضاح */
function answerClarification_(c, a) {
  return withLock_(function () {
    var r = find_('behavior', 'id', str_(a.id, 40));
    if (!r || !canClass_(c, r.class_id) || (c.role === 'teacher' && r.recorded_by !== c.email)) deny_();
    if (r.status !== 'needs_clarification') fail_('السجل لا ينتظر استيضاحًا');
    var ans = text_(a.answer, 1000); if (ans.length < 2) fail_('اكتب الإيضاح');
    update_('behavior', r, { status: 'in_progress', clarification_a: ans, updated_at: nowIso_(), updated_by: c.email });
    logB_(c, r, 'clarification', 'needs_clarification', 'in_progress', ans);
    notify_({ type: 'behavior_clarified', class_id: r.class_id, title: 'وصل الإيضاح المطلوب: ' + r.category, body: c.name + ' · ' + ans.slice(0, 120), ref: r.id, dedupe: 'ans:' + r.id + ':' + r.updated_at });
    return { ok: true };
  });
}


/** ملخص المشرف: مؤشرات، توزيع الفصول، أكثر الفئات، قائمة المتابعة، العاجل، المتابعات المستحقة */
function behaviorSummary_(c, a) {
  if (!isSup_(c)) deny_();
  var t = today_();
  var to = isDate_(a.to) ? a.to : t; var from = isDate_(a.from) ? a.from : addDays_(to, -30);
  var all = rows_('behavior'); var names = studentMap_();
  var R = all.filter(function (r) { return r.date >= from && r.date <= to; });
  var open = all.filter(function (r) { return r.kind !== 'positive' && OPEN_STATUSES.indexOf(r.status) > -1; });
  var threshold = Number(setting_('watch_threshold', 3)) || 3;
  var per = {};
  R.forEach(function (r) {
    var e = per[r.student_id] || (per[r.student_id] = { student_id: r.student_id, name: (names[r.student_id] || {}).name || '—', class_name: className_(r.class_id), positive: 0, negative: 0, urgent: 0 });
    if (r.kind === 'positive') e.positive++; else { e.negative++; if (r.kind === 'urgent') e.urgent++; }
  });
  var cats = {};
  R.forEach(function (r) { var k = r.category; cats[k] = cats[k] || { label: k, kind: r.kind, n: 0 }; cats[k].n++; });
  audit_(c, 'view_behavior_summary', 'all', from + '..' + to);
  return {
    from: from, to: to,
    kpis: {
      today: R.filter(function (r) { return r.date === t; }).length,
      positive: R.filter(function (r) { return r.kind === 'positive'; }).length,
      negative: R.filter(function (r) { return r.kind !== 'positive'; }).length,
      new: open.filter(function (r) { return r.status === 'new'; }).length,
      open: open.length,
      urgent: open.filter(function (r) { return r.priority === 'urgent'; }).length,
      clarification: open.filter(function (r) { return r.status === 'needs_clarification'; }).length,
      due: open.filter(function (r) { return r.review_date && r.review_date <= t; }).length,
      improved: R.filter(function (r) { return r.improvement === 'improved'; }).length,
    },
    by_class: classes_().map(function (cl) {
      var rs = R.filter(function (r) { return r.class_id === cl.id; });
      return { id: cl.id, name: cl.name, positive: rs.filter(function (r) { return r.kind === 'positive'; }).length, followup: rs.filter(function (r) { return r.kind === 'followup'; }).length,
        urgent: rs.filter(function (r) { return r.kind === 'urgent'; }).length, open: open.filter(function (r) { return r.class_id === cl.id; }).length };
    }),
    top_categories: Object.keys(cats).map(function (k) { return cats[k]; }).sort(function (x, y) { return y.n - x.n; }).slice(0, 8),
    watchlist: Object.keys(per).map(function (k) { return per[k]; }).filter(function (s) { return s.negative >= threshold || s.urgent > 0; })
      .sort(function (x, y) { return y.urgent - x.urgent || y.negative - x.negative; }),
    due: open.filter(function (r) { return r.review_date && r.review_date <= t; }).map(function (r) { return shapeB_(c, r, names); }),
    threshold: threshold,
  };
}

/* ============ Plans.gs ============ */
/**
 * التحضير ومراجعة المشرف، والحضور.
 * حالات التحضير: sent مرسل، seen مُطّلع عليه (تلقائيًا عند فتح المشرف له)، approved معتمد، needs_revision يحتاج تعديل.
 */
var PLAN_AR = { sent: 'مرسل', seen: 'مُطّلع عليه', approved: 'معتمد', needs_revision: 'يحتاج تعديل' };
var DRIVE_URL = /^https:\/\/(drive|docs)\.google\.com\/[\w\-\/?=&.%#]+$/;

function submitPlan_(c, a) {
  var cid = str_(a.class_id, 20);
  if (!canClass_(c, cid)) deny_('غير مصرح لهذا الفصل');
  var date = isDate_(a.date) ? a.date : fail_('حدد تاريخ الحصة');
  if (date < addDays_(today_(), -30) || date > addDays_(today_(), 30)) fail_('تاريخ الحصة خارج المدى المسموح (شهر قبل أو بعد اليوم)');
  var period = a.period ? Number(a.period) : '';
  if (period !== '' && !validPeriod_(period)) fail_('الحصة غير صالحة');
  var objective = text_(a.objective, 2000);
  if (objective.length < 3) fail_('اكتب هدف الحصة');
  var attachment = str_(a.attachment, 400);
  if (attachment && !DRIVE_URL.test(attachment)) fail_('المرفق يكون رابط ملف من Google Drive');
  return withLock_(function () {
    var slot = period ? slot_(cid, date, period) : null;
    var fields = {
      class_id: cid, subject: str_(a.subject, 80) || (slot ? slot.subject : ''), date: date, period: period,
      objective: objective, opening: text_(a.opening, 2000), assessment: text_(a.assessment, 2000), attachment: attachment, updated_at: nowIso_(),
    };
    var clientId = str_(a.client_id, 60).replace(/[^\w-]/g, '');
    var existing = a.id ? find_('plans', 'id', str_(a.id, 40)) : null;
    if (a.id && !existing) fail_('التحضير غير موجود');
    if (!existing && clientId) {
      var dup = rows_('plans').filter(function (p) { return p.client_id === clientId && p.teacher_email === c.email; })[0];
      if (dup) return { id: dup.id, duplicate: true }; // إعادة الإرسال لا تكرر التحضير
    }
    if (existing) {
      if (existing.teacher_email !== c.email) deny_();
      if (['sent', 'needs_revision'].indexOf(existing.status) < 0) fail_('لا يمكن تعديل تحضير معتمد أو مُطّلع عليه');
      fields.status = 'sent';
      update_('plans', existing, fields);
      audit_(c, 'resubmit_plan', existing.id, cid);
      notifyPlan_(c, existing.id, fields, true);
      return { id: existing.id, updated: true };
    }
    var p = Object.assign({ id: uid_('p'), client_id: clientId, created_at: nowIso_(), teacher_email: c.email, teacher_name: c.name, status: 'sent' }, fields);
    append_('plans', [p]);
    audit_(c, 'submit_plan', p.id, cid);
    notifyPlan_(c, p.id, p, false);
    return { id: p.id };
  });
}

function notifyPlan_(c, id, p, revised) {
  var title = (revised ? 'تحضير معدَّل: ' : 'تحضير جديد: ') + (p.subject || '') + ' · ' + className_(p.class_id);
  notify_({ type: revised ? 'plan_resubmitted' : 'plan_submitted', class_id: p.class_id, title: title,
    body: c.name + ' · ' + p.date + (p.period ? ' · الحصة ' + p.period : ''), ref: id, dedupe: 'plan:' + id + ':' + p.updated_at,
    mail: yes_(setting_('email_plans', 'نعم')) ? { to: supervisorEmails_(), subject: (revised ? 'تحضير معدَّل' : 'تحضير جديد') + ' | ' + c.name + ' · ' + className_(p.class_id),
      lines: ['المعلم: ' + c.name, 'الفصل: ' + className_(p.class_id) + (p.subject ? ' · ' + p.subject : ''), 'التاريخ: ' + p.date + (p.period ? ' · الحصة ' + p.period : ''), 'الهدف: ' + p.objective,
        p.opening ? 'نشاط البداية: ' + p.opening : '', p.assessment ? 'التقويم: ' + p.assessment : ''], link: '?r=plans&id=' + id } : null });
}

function shapePlan_(p) {
  return { id: p.id, teacher_name: p.teacher_name, teacher_email: p.teacher_email, class_id: p.class_id, class_name: className_(p.class_id), subject: p.subject, date: p.date, period: p.period,
    objective: p.objective, opening: p.opening, assessment: p.assessment, attachment: p.attachment, status: p.status, status_ar: PLAN_AR[p.status] || p.status,
    review_note: p.review_note, reviewed_by: p.reviewed_by, reviewed_at: p.reviewed_at, seen_at: p.seen_at, created_at: p.created_at, updated_at: p.updated_at };
}

function listPlans_(c, a) {
  if (a.class_id && !canClass_(c, a.class_id)) deny_();
  var list = rows_('plans').filter(function (p) {
    if (c.role === 'teacher' && p.teacher_email !== c.email) return false; // المعلم يرى تحضيره فقط
    if (!canClass_(c, p.class_id)) return false;
    if (a.class_id && p.class_id !== a.class_id) return false;
    if (a.status && p.status !== a.status) return false;
    if (isDate_(a.from) && p.date < a.from) return false;
    if (isDate_(a.to) && p.date > a.to) return false;
    return true;
  }).sort(function (x, y) { return x.created_at < y.created_at ? 1 : -1; }).slice(0, 300);
  return list.map(shapePlan_);
}

/** فتح تحضير: فتح المشرف لتحضير «مرسل» يسجّله «مُطّلع عليه» على الخادم تلقائيًا ويُشعر المعلم داخل المركز */
function getPlan_(c, a) {
  return withLock_(function () {
    var p = find_('plans', 'id', str_(a.id, 40));
    if (!p || !canClass_(c, p.class_id)) deny_();
    if (c.role === 'teacher' && p.teacher_email !== c.email) deny_();
    if (isSup_(c) && p.status === 'sent') {
      update_('plans', p, { status: 'seen', seen_at: nowIso_(), reviewed_by: c.name });
      notify_({ audience: p.teacher_email, type: 'plan_seen', class_id: p.class_id, title: 'اطّلع المشرف على تحضيرك: ' + (p.subject || ''), body: className_(p.class_id) + ' · ' + p.date, ref: p.id, dedupe: 'pseen:' + p.id + ':' + p.updated_at });
    }
    audit_(c, 'view_plan', p.id, p.status);
    return shapePlan_(p);
  });
}

/** مراجعة المشرف: approved معتمد أو needs_revision يحتاج تعديلًا (مع ملاحظة إلزامية) */
function reviewPlan_(c, a) {
  if (!isSup_(c)) deny_();
  return withLock_(function () {
    var p = find_('plans', 'id', str_(a.id, 40));
    if (!p) fail_('التحضير غير موجود');
    var status = a.status;
    if (['approved', 'needs_revision'].indexOf(status) < 0) fail_('حالة غير صالحة');
    var note = text_(a.note, 1000);
    if (status === 'needs_revision' && note.length < 3) fail_('اكتب ما يحتاج تعديلًا');
    var at = nowIso_();
    update_('plans', p, { status: status, review_note: note, reviewed_by: c.name, reviewed_at: at, seen_at: p.seen_at || at });
    audit_(c, 'review_plan', p.id, status);
    notify_({ audience: p.teacher_email, type: 'plan_reviewed', class_id: p.class_id, title: 'تحضيرك: ' + PLAN_AR[status] + ' · ' + (p.subject || ''),
      body: className_(p.class_id) + ' · ' + p.date + (note ? ' · ' + note : ''), ref: p.id, dedupe: 'prev:' + p.id + ':' + status + ':' + at,
      mail: yes_(setting_('email_plan_reviews', 'نعم')) ? { to: p.teacher_email, subject: 'تحضيرك: ' + PLAN_AR[status] + ' | ' + className_(p.class_id) + ' · ' + p.date,
        lines: ['حالة التحضير: ' + PLAN_AR[status], p.subject + ' · ' + className_(p.class_id) + ' · ' + p.date, note ? 'ملاحظة المشرف: ' + note : ''], link: '?r=plans&id=' + p.id } : null });
    return { changed: true };
  });
}

/* ===== الحضور ===== */
var ATT = ['present', 'absent', 'late', 'excused'];
var ATT_AR = { present: 'حاضر', absent: 'غائب', late: 'متأخر', excused: 'مستأذن' };

function getAttendance_(c, a) {
  var cid = str_(a.class_id, 20); if (!canClass_(c, cid)) deny_();
  var date = isDate_(a.date) ? a.date : today_(); var period = Number(a.period) || 0;
  var m = {};
  rows_('attendance').forEach(function (r) { if (r.class_id === cid && r.date === date && Number(r.period) === period) m[r.student_id] = r.status; });
  audit_(c, 'view_attendance', cid, date + ' ح' + period);
  return { marks: m, taken: Object.keys(m).length > 0 };
}

/**
 * حفظ حضور حصة. المفتاح الفريد: التاريخ|الحصة|الطالب، فلا يتكرر الطالب في الحصة نفسها.
 * إعادة الحفظ تعديلٌ للسجل نفسه: يُحفظ عدد التعديلات والحالة السابقة، ويُكتب كل تغيير في «سجل الاطلاع».
 */
function saveAttendance_(c, a) {
  var cid = str_(a.class_id, 20); if (!canClass_(c, cid)) deny_();
  var date = isDate_(a.date) ? a.date : today_();
  if (date > today_()) fail_('لا يُرصد حضور لتاريخ قادم');
  if (date < addDays_(today_(), -14)) fail_('لا يُعدَّل حضور أقدم من أسبوعين إلا من جدول البيانات بمعرفة مدير النظام');
  var period = Number(a.period); if (!validPeriod_(period)) fail_('حدد الحصة');
  var marks = a.marks && typeof a.marks === 'object' ? a.marks : {};
  return withLock_(function () {
    var valid = {}; rows_('students').forEach(function (s) { if (s.class_id === cid && !inactive_(s.active)) valid[s.id] = 1; });
    var idx = {}; rows_('attendance').forEach(function (r) { idx[r.key] = r; });
    var add = []; var changes = []; var ignored = 0; var now = nowIso_();
    Object.keys(marks).forEach(function (sid) {
      if (!valid[sid] || ATT.indexOf(marks[sid]) < 0) { ignored++; return; }
      var key = date + '|' + period + '|' + sid;
      var ex = idx[key];
      if (ex) {
        if (ex.status !== marks[sid]) {
          changes.push(sid + ': ' + ex.status + '→' + marks[sid]);
          update_('attendance', ex, { status: marks[sid], by_email: c.email, at: now, edits: (Number(ex.edits) || 0) + 1, prev_status: ex.status });
        }
      } else {
        idx[key] = { key: key };
        add.push({ key: key, date: date, period: period, class_id: cid, student_id: sid, status: marks[sid], by_email: c.email, at: now, created_at: now, created_by: c.email, edits: 0, prev_status: '' });
      }
    });
    append_('attendance', add);
    audit_(c, 'save_attendance', cid, date + ' ح' + period + ' جديد ' + add.length + ' · معدَّل ' + changes.length + (changes.length ? ' [' + changes.join('; ').slice(0, 380) + ']' : ''));
    if (add.length) {
      var absent = add.filter(function (r) { return r.status === 'absent'; }).length, late = add.filter(function (r) { return r.status === 'late'; }).length;
      notify_({ type: 'attendance', class_id: cid, title: 'رُصد حضور ' + className_(cid) + ' · الحصة ' + period, body: c.name + ' · غياب ' + absent + ' · تأخر ' + late, ref: date + '|' + period, dedupe: 'att:' + cid + ':' + date + ':' + period });
    }
    return { added: add.length, changed: changes.length, ignored: ignored };
  });
}

/** ملخص الحضور ليوم: لكل فصل وحصة، مع أسماء الغائبين والمتأخرين والمستأذنين (للمشرف ومدير النظام فقط) */
function attendanceSummary_(c, a) {
  if (!isSup_(c)) deny_();
  var date = isDate_(a.date) ? a.date : today_();
  var names = studentMap_();
  var rows = rows_('attendance').filter(function (r) { return r.date === date && (!a.class_id || r.class_id === a.class_id); });
  var out = classes_().filter(function (cl) { return !a.class_id || cl.id === a.class_id; }).map(function (cl) {
    var periods = {};
    rows.filter(function (r) { return r.class_id === cl.id; }).forEach(function (r) {
      var p = periods[r.period] || (periods[r.period] = { period: Number(r.period), present: 0, absent: 0, late: 0, excused: 0, absent_names: [], late_names: [], excused_names: [], edited: 0 });
      p[r.status]++;
      if (Number(r.edits) > 0) p.edited++;
      var nm = (names[r.student_id] || {}).name || '—';
      if (r.status === 'absent') p.absent_names.push(nm);
      if (r.status === 'late') p.late_names.push(nm);
      if (r.status === 'excused') p.excused_names.push(nm);
    });
    var total = rows_('students').filter(function (s) { return s.class_id === cl.id && !inactive_(s.active); }).length;
    return { id: cl.id, name: cl.name, total: total, periods: Object.keys(periods).map(function (k) { return periods[k]; }).sort(function (x, y) { return x.period - y.period; }) };
  });
  audit_(c, 'view_attendance_summary', a.class_id || 'all', date);
  return { date: date, classes: out };
}

/* ============ Display.gs ============ */
/**
 * شاشات الفصول: الأنشطة والإعلانات، والاستطلاع الدوري (كل 4 ثوانٍ) بدل الاتصال اللحظي.
 * الشاشة لا تتلقى أي بيانات طلاب: لا أسماء ولا حضور ولا سلوك ولا ملاحظات.
 * الشاشة تُعرَّف بمفتاح اقتران خاص بفصلها؛ مفتاح فصل لا يفتح بيانات فصل آخر.
 *
 * مراحل الجلسة: sent أُرسل ← received استلمته الشاشة ← started بدأ ← completed اكتمل | stopped أوقف | replaced استُبدل
 */
var TYPES = { opening_question: 'سؤال بداية الحصة', mcq: 'اختيار من متعدد', true_false: 'صواب وخطأ', exit_ticket: 'تذكرة الخروج', message: 'رسالة تحفيزية' };
var SESSION_AR = { sent: 'أُرسل', received: 'استلمته الشاشة', started: 'جارٍ', completed: 'اكتمل', stopped: 'أُوقف', replaced: 'استُبدل' };
var LIVE = ['sent', 'received', 'started'];

function bump_(classId) {
  var v = String(Date.now());
  PropertiesService.getScriptProperties().setProperty('ver_' + classId, v);
  CacheService.getScriptCache().put('ver_' + classId, v, 21600);
}
function version_(classId) {
  var cache = CacheService.getScriptCache();
  var v = cache.get('ver_' + classId);
  if (v) return v;
  v = PropertiesService.getScriptProperties().getProperty('ver_' + classId) || '0';
  cache.put('ver_' + classId, v, 21600);
  return v;
}

/** إرسال نشاط إلى فصل أو عدة فصول */
function sendActivity_(c, a) {
  var type = TYPES[a.type] ? a.type : fail_('نوع نشاط غير معروف');
  var targets = [].concat(a.targets || []).map(function (x) { return str_(x, 20); }).filter(String);
  if (!targets.length) fail_('اختر فصلًا واحدًا على الأقل');
  targets.forEach(function (t) { if (!canClass_(c, t) || !find_('classrooms', 'id', t)) deny_('غير مصرح لفصل ' + t); });
  var title = str_(a.title, 150); var body = text_(a.body, 1500);
  if (!title && !body) fail_('اكتب عنوان النشاط أو نصه');
  var options = [];
  if (type === 'mcq') {
    options = [].concat(a.options || []).map(function (o) { return str_(o, 200); }).filter(String).slice(0, 6);
    if (options.length < 2) fail_('اكتب خيارين على الأقل');
  }
  if (type === 'true_false') options = ['صواب', 'خطأ'];
  var correct = a.correct === '' || a.correct === null || a.correct === undefined ? '' : Number(a.correct);
  if (correct !== '' && !(correct >= 0 && correct < options.length)) fail_('حدد الإجابة الصحيحة');
  var duration = Math.max(0, Math.min(60, Number(a.duration) || 0));
  return withLock_(function () {
    var act = { id: uid_('a'), created_at: nowIso_(), by_email: c.email, by_name: c.name, type: type, title: title, body: body, options: options,
      correct: correct, answer: text_(a.answer, 1000), duration: duration, show_results: a.show_results ? 'نعم' : '' };
    append_('activities', [act]);
    var now = new Date();
    var sessions = targets.map(function (t) {
      closeLive_(t, 'replaced');
      var s = { id: uid_('s'), activity_id: act.id, class_id: t, status: 'sent', sent_at: now.toISOString(), by_name: c.name, show_results: act.show_results };
      if (a.autostart) { s.status = 'started'; s.started_at = now.toISOString(); if (duration) s.ends_at = new Date(now.getTime() + duration * 60000).toISOString(); }
      return s;
    });
    append_('sessions', sessions);
    targets.forEach(bump_);
    audit_(c, 'send_activity', targets.join(','), act.id + ' ' + type);
    return { activity_id: act.id, sessions: sessions.map(function (s) { return s.id; }) };
  });
}

function closeLive_(classId, status) {
  rows_('sessions').forEach(function (s) {
    if (s.class_id === classId && LIVE.indexOf(s.status) > -1) update_('sessions', s, { status: status, completed_at: nowIso_() });
  });
}

/** تحكم المشرف أو المعلم: بدء، إيقاف، إعادة تشغيل، تمديد المدة، إظهار/إخفاء النتائج، مسح الشاشة */
function controlSession_(c, a) {
  return withLock_(function () {
    var cid = str_(a.class_id, 20);
    if (!canClass_(c, cid)) deny_();
    var s = a.session_id ? find_('sessions', 'id', str_(a.session_id, 40)) : null;
    if (s && s.class_id !== cid) deny_();
    var now = new Date();
    switch (a.action) {
      case 'start':
        if (!s || ['sent', 'received'].indexOf(s.status) < 0) fail_('لا يوجد نشاط بانتظار البدء');
        startSession_(s, now); break;
      case 'stop':
        if (!s || LIVE.indexOf(s.status) < 0) fail_('لا يوجد نشاط جارٍ');
        update_('sessions', s, { status: 'stopped', completed_at: now.toISOString() }); break;
      case 'restart': {
        if (!s) fail_('حدد النشاط');
        closeLive_(cid, 'replaced');
        var ns = { id: uid_('s'), activity_id: s.activity_id, class_id: cid, status: 'sent', sent_at: now.toISOString(), by_name: c.name, show_results: s.show_results };
        append_('sessions', [ns]); s = ns; break;
      }
      case 'extend': {
        if (!s || s.status !== 'started' || !s.ends_at) fail_('لا يوجد مؤقت جارٍ');
        var mins = Math.max(-30, Math.min(30, Number(a.minutes) || 1));
        var base = Math.max(new Date(s.ends_at).getTime(), now.getTime());
        update_('sessions', s, { ends_at: new Date(base + mins * 60000).toISOString() }); break;
      }
      case 'results':
        if (!s) fail_('حدد النشاط');
        update_('sessions', s, { show_results: a.show ? 'نعم' : '' }); break;
      case 'clear':
        closeLive_(cid, 'stopped'); break;
      default: fail_('إجراء غير معروف');
    }
    bump_(cid);
    audit_(c, 'control_session', cid, a.action + ' ' + (s ? s.id : ''));
    return { ok: true };
  });
}

function startSession_(s, now) {
  var act = find_('activities', 'id', s.activity_id);
  var d = act ? Number(act.duration) || 0 : 0;
  update_('sessions', s, { status: 'started', started_at: now.toISOString(), ends_at: d ? new Date(now.getTime() + d * 60000).toISOString() : '' });
}

/** إعلان نصي يظهر شريطًا على الشاشات المحددة لمدة محددة */
function sendAnnouncement_(c, a) {
  var targets = [].concat(a.targets || []).filter(function (t) { return canClass_(c, t); });
  if (!targets.length) fail_('اختر فصلًا');
  var text = str_(a.text, 300); if (text.length < 2) fail_('اكتب نص الإعلان');
  var mins = Math.max(1, Math.min(480, Number(a.minutes) || 10));
  return withLock_(function () {
    append_('announcements', [{ id: uid_('m'), created_at: nowIso_(), by_name: c.name, text: text, targets: targets.join(','), expires_at: new Date(Date.now() + mins * 60000).toISOString() }]);
    targets.forEach(bump_);
    audit_(c, 'send_announcement', targets.join(','), text.slice(0, 60));
    return { ok: true };
  });
}

/* ===== واجهة الشاشة (بلا حساب مستخدم، بمفتاح الاقتران) ===== */

/**
 * مفاتيح الشاشات محفوظة في خصائص السكربت (ScriptProperties) لا في جدول البيانات، فلا تظهر في أي ورقة أو سجل.
 * ورقة «الفصول» تحفظ أول أربعة أحرف من المفتاح (key_hint) وتاريخ آخر تجديد فقط، للتعرف دون كشف.
 */
function displayKey_(classId) { return PropertiesService.getScriptProperties().getProperty('dkey_' + classId) || ''; }
function displayKeys_() {
  var cache = CacheService.getScriptCache();
  var keys = parse_(cache.get('display_keys'), null);
  if (!keys) {
    keys = {}; classes_().forEach(function (r) { var k = displayKey_(r.id); if (k) keys[r.id] = k; });
    cache.put('display_keys', JSON.stringify(keys), 600);
  }
  return keys;
}
function checkDisplay_(classId, key) {
  // المفتاح الصحيح يمر دائمًا، فلا تستطيع شاشة قديمة مُبطلة أن تحجب الشاشة الجديدة بمحاولاتها
  var keys = displayKeys_();
  if (classId && key && String(key).length >= 32 && keys[classId] === key) return;
  var cache = CacheService.getScriptCache();
  var bad = Number(cache.get('dbad_' + classId) || 0);
  cache.put('dbad_' + classId, String(bad + 1), 600);
  if (bad >= 30) throw new Error('محاولات كثيرة برابط غير صالح. انتظر عشر دقائق أو اطلب رابطًا جديدًا.');
  throw new Error('رابط الشاشة غير صالح أو أُبطل. اطلب رابطًا جديدًا من مدير النظام.');
}
function rotateDisplayKey_(classId) {
  var k = key_() + key_();
  PropertiesService.getScriptProperties().setProperty('dkey_' + classId, k);
  var cl = find_('classrooms', 'id', classId);
  if (cl) update_('classrooms', cl, { key_hint: k.slice(0, 4) + '…', key_rotated_at: nowIso_() });
  CacheService.getScriptCache().remove('display_keys');
  bump_(classId); // الشاشة القديمة تُرفض في استطلاعها التالي
  return k;
}

/** google.script.run.displayApi(op, classId, key, args) */
function displayApi(op, classId, key, args) {
  try {
    checkDisplay_(classId, key);
    args = args || {};
    var cache = CacheService.getScriptCache();
    cache.put('seen_' + classId, String(Date.now()), 21600); // نبضة الاتصال
    if (op === 'poll') {
      var v = version_(classId);
      var day = today_();
      if (args.ver === v && args.day === day) return { ok: true, same: true, now: Date.now() };
      return { ok: true, now: Date.now(), ver: v, day: day, state: displayState_(classId) };
    }
    if (op === 'ack' || op === 'start' || op === 'answer' || op === 'tap' || op === 'complete') return { ok: true, now: Date.now(), data: displayAction_(op, classId, args) };
    return { ok: false, error: 'عملية غير معروفة' };
  } catch (e) {
    return { ok: false, error: String(e && e.message || e) };
  }
}

/** حالة الشاشة: الفصل، جدول اليوم وأوقات الحصص، النشاط الجاري، الإعلانات. بلا بيانات طلاب. */
function displayState_(classId) {
  var cl = find_('classrooms', 'id', classId);
  var s = rows_('sessions').filter(function (x) { return x.class_id === classId && LIVE.concat(['completed']).indexOf(x.status) > -1; })
    .sort(function (x, y) { return x.sent_at < y.sent_at ? 1 : -1; })[0] || null;
  // النشاط المكتمل يبقى معروضًا 10 دقائق فقط
  if (s && s.status === 'completed' && Date.now() - new Date(s.completed_at).getTime() > 600000) s = null;
  var act = s ? find_('activities', 'id', s.activity_id) : null;
  var now = nowIso_();
  var ann = rows_('announcements').filter(function (m) { return m.expires_at > now && m.targets.split(',').indexOf(classId) > -1; })
    .sort(function (x, y) { return x.created_at < y.created_at ? 1 : -1; }).slice(0, 3).map(function (m) { return { id: m.id, text: m.text, by: m.by_name }; });
  var showRes = s && yes_(s.show_results);
  return {
    class_name: cl ? cl.name : classId, school_name: setting_('school_name', 'مدارس الإيمان – قسم البنين'), app_name: setting_('app_name', ''),
    logo: logo_(), periods: periodsCfg_(), school_days: schoolDays_(), schedule: daySchedule_(classId, today_()),
    messages: settingList_('motivational_messages'), idle_title: setting_('idle_title', 'بانتظار نشاط الحصة'),
    session: s && act ? {
      id: s.id, status: s.status, started_at: s.started_at, ends_at: s.ends_at,
      type: act.type, type_ar: TYPES[act.type], title: act.title, body: act.body, options: parse_(act.options, []), duration: Number(act.duration) || 0,
      result: parse_(s.result, null), show_results: showRes,
      // الإجابة الصحيحة والنموذجية لا تُرسل إلى الشاشة إلا بعد الإجابة أو عند السماح بعرض النتائج
      correct: (showRes || s.status === 'completed' || s.result) && act.correct !== '' ? Number(act.correct) : null,
      answer: showRes || s.status === 'completed' ? act.answer : '',
      has_answer: !!act.answer,
    } : null,
    announcements: ann,
  };
}


function displayAction_(op, classId, a) {
  return withLock_(function () {
    var s = find_('sessions', 'id', str_(a.session_id, 40));
    if (!s || s.class_id !== classId) fail_('النشاط غير موجود');
    var act = find_('activities', 'id', s.activity_id);
    var now = new Date();
    if (op === 'ack') {
      if (s.status === 'sent') { update_('sessions', s, { status: 'received', received_at: now.toISOString() }); }
      else if (!s.received_at) update_('sessions', s, { received_at: now.toISOString() });
      return { status: s.status };
    }
    if (op === 'start') {
      if (['sent', 'received'].indexOf(s.status) > -1) { startSession_(s, now); bump_(classId); }
      return { status: s.status };
    }
    if (op === 'answer') {
      // إجابة الفصل الجماعية تُسجَّل مرة واحدة؛ الإرسال المكرر يعيد النتيجة نفسها
      if (s.result) return parse_(s.result, null);
      if (['started', 'received', 'sent'].indexOf(s.status) < 0) fail_('انتهى النشاط');
      var choice = Number(a.choice);
      var opts = parse_(act.options, []);
      if (!(choice >= 0 && choice < opts.length)) fail_('اختيار غير صالح');
      var res = { choice: choice, label: opts[choice], correct: act.correct === '' ? null : choice === Number(act.correct), at: now.toISOString() };
      update_('sessions', s, { result: res, status: 'completed', completed_at: now.toISOString(), started_at: s.started_at || now.toISOString() });
      bump_(classId);
      notify_({ type: 'activity_result', class_id: classId, title: 'نتيجة نشاط: ' + (act.title || TYPES[act.type]), body: className_(classId) + ' · ' + (res.correct === null ? 'اختار: ' + res.label : res.correct ? 'إجابة صحيحة' : 'إجابة غير صحيحة'), ref: s.id, dedupe: 'res:' + s.id });
      return res;
    }
    if (op === 'tap') {
      // تذكرة الخروج: كل ضغطة طالب تُعد مرة واحدة (معرّف الضغطة يمنع العدّ المكرر عند إعادة الإرسال)
      var level = ['high', 'mid', 'low'].indexOf(a.level) > -1 ? a.level : fail_('مستوى غير صالح');
      var tapId = str_(a.tap_id, 40);
      var cache = CacheService.getScriptCache();
      if (tapId && cache.get('tap_' + tapId)) return parse_(s.result, {});
      var r = parse_(s.result, { high: 0, mid: 0, low: 0 });
      r[level] = (r[level] || 0) + 1;
      update_('sessions', s, { result: r });
      if (tapId) cache.put('tap_' + tapId, '1', 21600);
      return r;
    }
    if (op === 'complete') {
      if (LIVE.indexOf(s.status) > -1) {
        update_('sessions', s, { status: 'completed', completed_at: now.toISOString() });
        bump_(classId);
        var r2 = parse_(s.result, null);
        if (act.type === 'exit_ticket' && r2) notify_({ type: 'activity_result', class_id: classId, title: 'تذكرة الخروج: ' + (act.title || ''), body: className_(classId) + ' · فهمت ' + (r2.high || 0) + ' · بحاجة توضيح ' + (r2.mid || 0) + ' · لم أفهم ' + (r2.low || 0), ref: s.id, dedupe: 'res:' + s.id });
      }
      return { status: s.status };
    }
  });
}

/* ===== لوحة المشرف: حالة الفصول الأربعة ===== */
function overview_(c) {
  var cache = CacheService.getScriptCache();
  var t = today_(); var per = periodNow_();
  var acts = {}; rows_('activities').forEach(function (x) { acts[x.id] = x; });
  var beh = rows_('behavior').filter(function (r) { return r.date === t; });
  var att = rows_('attendance').filter(function (r) { return r.date === t; });
  var plans = rows_('plans').filter(function (p) { return p.date === t; });
  var classes = myClasses_(c).map(function (cl) {
    var seen = Number(cache.get('seen_' + cl.id) || 0);
    var s = rows_('sessions').filter(function (x) { return x.class_id === cl.id; }).sort(function (x, y) { return x.sent_at < y.sent_at ? 1 : -1; })[0] || null;
    var act = s ? acts[s.activity_id] : null;
    var slot = per ? slot_(cl.id, t, per) : null;
    var attTaken = per ? att.some(function (r) { return r.class_id === cl.id && Number(r.period) === per; }) : null;
    return {
      id: cl.id, name: cl.name, online: seen > 0 && Date.now() - seen < 20000, last_seen: seen ? new Date(seen).toISOString() : null,
      subject_now: slot ? slot.subject : '', teacher_now: slot ? slot.teacher : '',
      session: s && act ? { id: s.id, status: s.status, status_ar: SESSION_AR[s.status] || s.status, title: act.title || TYPES[act.type], type_ar: TYPES[act.type],
        sent_at: s.sent_at, received_at: s.received_at, started_at: s.started_at, ends_at: s.ends_at, result: parse_(s.result, null), show_results: yes_(s.show_results),
        correct: act.correct === '' ? null : Number(act.correct), options: parse_(act.options, []) } : null,
      behavior_today: { positive: beh.filter(function (r) { return r.class_id === cl.id && r.kind === 'positive'; }).length, negative: beh.filter(function (r) { return r.class_id === cl.id && r.kind !== 'positive'; }).length,
        urgent: beh.filter(function (r) { return r.class_id === cl.id && r.kind === 'urgent'; }).length },
      attendance_now: attTaken,
      absent_today: isSup_(c) ? att.filter(function (r) { return r.class_id === cl.id && r.status === 'absent'; }).length : null,
      plans_today: plans.filter(function (p) { return p.class_id === cl.id; }).length,
    };
  });
  return { now: Date.now(), today: t, period: per, classes: classes, unread: unreadCount_(c),
    plans_pending: isSup_(c) ? rows_('plans').filter(function (p) { return p.status === 'sent'; }).length : 0 };
}

/** روابط الشاشات (مدير النظام فقط). الرابط يحمل مفتاح الشاشة: لا يُنشر خارج جهاز الفصل. */
function displayLinks_(c) {
  if (!isAdmin_(c)) deny_();
  var url = (yes_(setting_('public_display', 'لا')) && setting_('display_url', '')) || appUrl_();
  audit_(c, 'view_display_links', 'all', '');
  return classes_().map(function (cl) {
    var k = displayKey_(cl.id);
    return { id: cl.id, name: cl.name, rotated_at: cl.key_rotated_at, url: k ? url + '?page=display&c=' + encodeURIComponent(cl.id) + '&k=' + encodeURIComponent(k) : '' };
  });
}
/** رابط جديد لشاشة فصل: يبطل الرابط القديم فورًا */
function newDisplayKey_(c, a) {
  if (!isAdmin_(c)) deny_();
  return withLock_(function () {
    var cl = find_('classrooms', 'id', str_(a.class_id, 20)); if (!cl) fail_('فصل غير موجود');
    rotateDisplayKey_(cl.id);
    audit_(c, 'rotate_display_key', cl.id, ''); // المفتاح نفسه لا يُكتب في السجل
    return displayLinks_(c);
  });
}

/**
 * لوحة القيادة (المشرف ومدير النظام): أرقام فعلية من الأوراق ليوم أو مدة، ولفصل أو للكل. لا أرقام تقديرية.
 * كل رقم يحمل وجهته (view + filter) لتنتقل البطاقة إلى التفاصيل.
 */
function dashboard_(c, a) {
  if (!isSup_(c)) deny_();
  var t = today_();
  var to = isDate_(a.to) ? a.to : (isDate_(a.date) ? a.date : t);
  var from = isDate_(a.from) ? a.from : to;
  if (from > to) { var x = from; from = to; to = x; }
  var cid = a.class_id ? str_(a.class_id, 20) : '';
  if (cid && !canClass_(c, cid)) deny_();
  var inRange = function (d) { return d >= from && d <= to; };
  var inClass = function (r) { return !cid || r.class_id === cid; };
  var beh = rows_('behavior').filter(function (r) { return inClass(r) && inRange(r.date); });
  var open = rows_('behavior').filter(function (r) { return inClass(r) && r.kind !== 'positive' && OPEN_STATUSES.indexOf(r.status) > -1; });
  var plans = rows_('plans').filter(function (p) { return inClass(p) && inRange(p.date); });
  var att = rows_('attendance').filter(function (r) { return inClass(r) && inRange(r.date); });
  var count = function (list, f) { return list.filter(f).length; };
  var live = rows_('sessions').filter(function (s) { return inClass(s) && LIVE.indexOf(s.status) > -1; });
  var acts = {}; rows_('activities').forEach(function (x) { acts[x.id] = x; });
  audit_(c, 'view_dashboard', cid || 'all', from + '..' + to);
  return {
    now: Date.now(), today: t, from: from, to: to, class_id: cid, period: periodNow_(),
    plans: { total: plans.length, sent: count(plans, function (p) { return p.status === 'sent'; }), seen: count(plans, function (p) { return p.status === 'seen'; }),
      approved: count(plans, function (p) { return p.status === 'approved'; }), needs_revision: count(plans, function (p) { return p.status === 'needs_revision'; }),
      pending_all: count(rows_('plans'), function (p) { return inClass(p) && p.status === 'sent'; }) },
    attendance: { marks: att.length, present: count(att, function (r) { return r.status === 'present'; }), absent: count(att, function (r) { return r.status === 'absent'; }),
      late: count(att, function (r) { return r.status === 'late'; }), excused: count(att, function (r) { return r.status === 'excused'; }),
      periods_taken: Object.keys(att.reduce(function (m, r) { m[r.date + '|' + r.class_id + '|' + r.period] = 1; return m; }, {})).length },
    behavior: { total: beh.length, positive: count(beh, function (r) { return r.kind === 'positive'; }), followup: count(beh, function (r) { return r.kind === 'followup'; }),
      urgent: count(beh, function (r) { return r.kind === 'urgent'; }), open: open.length, new_: count(open, function (r) { return r.status === 'new'; }),
      urgent_open: count(open, function (r) { return r.priority === 'urgent'; }), clarification: count(open, function (r) { return r.status === 'needs_clarification'; }),
      due: count(open, function (r) { return r.review_date && r.review_date <= t; }) },
    screens: live.map(function (s) { var ac = acts[s.activity_id] || {}; return { class_id: s.class_id, class_name: className_(s.class_id), status: s.status, status_ar: SESSION_AR[s.status], title: ac.title || TYPES[ac.type] || '', type_ar: TYPES[ac.type] || '' }; }),
    unread: unreadCount_(c),
  };
}

/* ============ Setup.gs ============ */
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

/* ============ الصفحات المضمّنة ============ */
var HTML_BUNDLE = {
  App: "<!DOCTYPE html>\n<html lang=\"ar\" dir=\"rtl\">\n<head>\n  <base target=\"_top\">\n  <meta charset=\"utf-8\">\n  <?!= include('Styles') ?>\n  <style>\n    header.top { background: var(--navy); color: #fff; padding: 10px 20px; display: flex; align-items: center; gap: 14px; }\n    header.top img { height: 38px; background: #fff; border-radius: 6px; padding: 2px; }\n    header.top .title { font-weight: 800; font-size: 17px; }\n    header.top .sub { font-size: 12px; opacity: .85; }\n    header.top .me { margin-inline-start: auto; font-size: 13px; text-align: left; }\n    nav.tabs { background: #fff; border-bottom: 1px solid var(--line); display: flex; gap: 2px; padding: 0 14px; overflow-x: auto; }\n    nav.tabs button { background: none; border: 0; padding: 12px 14px; cursor: pointer; font-weight: 700; color: var(--muted); border-bottom: 3px solid transparent; white-space: nowrap; }\n    nav.tabs button.on { color: var(--navy); border-bottom-color: var(--red); }\n    @media (max-width: 640px) { header.top { padding: 8px 12px; } header.top .sub, header.top .me span.muted { display: none; } main { padding: 12px !important; } }\n    nav.tabs .badge { background: var(--red); color: #fff; border-radius: 999px; padding: 0 7px; font-size: 12px; margin-inline-start: 4px; }\n    main { padding: 18px; max-width: 1280px; margin: 0 auto; }\n    .classcard h3 { display: flex; align-items: center; gap: 8px; }\n    .timer { font-size: 22px; font-weight: 800; }\n  </style>\n</head>\n<body>\n  <header class=\"top\">\n    <img id=\"logo\" class=\"hidden\" alt=\"شعار المدرسة\">\n    <div><div class=\"title\" id=\"appName\">مركز الإشراف الصفي الذكي</div><div class=\"sub\" id=\"schoolName\">مدارس الإيمان – قسم البنين</div></div>\n    <div class=\"me\" id=\"me\">جارٍ التحميل…</div>\n  </header>\n  <nav class=\"tabs\" id=\"tabs\"></nav>\n  <main id=\"view\"><div class=\"card\">جارٍ التحميل…</div></main>\n  <div id=\"modal\"></div>\n\n<script>\nvar ROUTE = <?!= JSON.stringify(route || '') ?>, REF = <?!= JSON.stringify(refId || '') ?>;\nvar B = null, CUR = '', TIMER = null, OV = null, OFFSET = 0;\n\n/* ===== أدوات ===== */\nfunction call(op, args) {\n  return new Promise(function (res, rej) {\n    google.script.run.withSuccessHandler(function (r) { if (r && r.ok) res(r.data); else rej(new Error(r ? r.error : 'خطأ غير معروف')); })\n      .withFailureHandler(function (e) { rej(new Error('تعذر الاتصال بالخادم. تحقق من الشبكة ثم أعد المحاولة؛ ما كتبته لم يُفقد.')); }).api(op, args || {});\n  });\n}\nfunction h(s) { return String(s == null ? '' : s).replace(/[&<>\"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '\"': '&quot;', \"'\": '&#39;' }[c]; }); }\nfunction $(id) { return document.getElementById(id); }\nfunction toast(msg, err) { var t = document.createElement('div'); t.className = 'toast' + (err ? ' err' : ''); t.textContent = msg; document.body.appendChild(t); setTimeout(function () { t.remove(); }, err ? 5000 : 2600); }\nfunction fail(e) { toast(e && e.message ? e.message : String(e), true); }\nfunction cid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }\nfunction fmtTime(iso) { if (!iso) return ''; var d = new Date(iso); return d.toLocaleTimeString('ar-BH-u-nu-latn', { hour: '2-digit', minute: '2-digit' }); }\nfunction fmtDT(iso) { if (!iso) return ''; var d = new Date(iso); return d.toLocaleDateString('ar-BH-u-nu-latn', { day: 'numeric', month: 'short' }) + ' ' + fmtTime(iso); }\nfunction classOpts(sel, all) { return (all ? '<option value=\"\">كل الفصول</option>' : '') + B.classes.map(function (c) { return '<option value=\"' + c.id + '\"' + (c.id === sel ? ' selected' : '') + '>' + h(c.name) + '</option>'; }).join(''); }\nfunction periodOpts(sel) { return '<option value=\"\">—</option>' + B.periods.map(function (p) { return '<option value=\"' + p.period + '\"' + (Number(sel) === p.period ? ' selected' : '') + '>الحصة ' + p.period + ' (' + p.start + ')</option>'; }).join(''); }\nfunction isAdmin() { return B.me.role === 'supervisor' || B.me.role === 'admin'; } // مستوى الإشراف\nfunction isSysAdmin() { return B.me.role === 'admin'; }\n/** يمنع النقر المكرر: يعطّل الزر حتى تنتهي العملية، ويُظهر حالة التنفيذ */\nfunction busy(btn, p) { if (!btn) return p; if (btn.disabled) return Promise.reject(new Error('جارٍ التنفيذ…')); var t = btn.textContent; btn.disabled = true; btn.textContent = 'جارٍ التنفيذ…'; return p.then(function (r) { btn.disabled = false; btn.textContent = t; return r; }, function (e) { btn.disabled = false; btn.textContent = t; throw e; }); }\nfunction empty(msg) { return '<div class=\"empty\">' + h(msg) + '</div>'; }\nfunction modal(html) { $('modal').innerHTML = '<div class=\"modal-bg\" onclick=\"if(event.target===this)closeModal()\"><div class=\"modal\">' + html + '</div></div>'; }\nfunction closeModal() { $('modal').innerHTML = ''; }\nfunction val(id) { var e = $(id); return e ? e.value : ''; }\nvar KIND_AR = { positive: 'إيجابي', followup: 'يحتاج متابعة', urgent: 'عاجل' };\nvar PRI_AR = { normal: 'عادية', high: 'مرتفعة', urgent: 'عاجلة' };\nvar ST_AR = { new: 'جديد', seen: 'تم الاطلاع', needs_clarification: 'يحتاج استيضاحًا', in_progress: 'قيد المعالجة', following: 'قيد المتابعة', resolved: 'تمت المعالجة', closed: 'مغلق' };\nvar IMP_AR = { improved: 'تحسّن', no_change: 'لا تغيير', worse: 'تراجع' };\nvar TYPES = { opening_question: 'سؤال بداية الحصة', mcq: 'اختيار من متعدد', true_false: 'صواب وخطأ', exit_ticket: 'تذكرة الخروج', message: 'رسالة تحفيزية' };\n\n/* ===== التنقل ===== */\nvar VIEWS_ADMIN = [['home', 'لوحة القيادة'], ['behavior', 'السلوك'], ['attendance', 'الحضور'], ['plans', 'التحضير'], ['screens', 'الشاشات والأنشطة'], ['inbox', 'الوارد'], ['help', 'الإعدادات']];\nvar VIEWS_TEACHER = [['record', 'رصد سلوك'], ['attendance', 'الحضور'], ['plans', 'التحضير'], ['screens', 'شاشة الفصل'], ['mine', 'سجلاتي'], ['inbox', 'إشعاراتي']];\n\nfunction tabs() {\n  var v = isAdmin() ? VIEWS_ADMIN : VIEWS_TEACHER;\n  $('tabs').innerHTML = v.map(function (x) { return '<button data-v=\"' + x[0] + '\" class=\"' + (x[0] === CUR ? 'on' : '') + '\" onclick=\"go(\\'' + x[0] + '\\')\">' + x[1] + (x[0] === 'inbox' ? ' <span class=\"badge hidden\" id=\"unread\"></span>' : '') + '</button>'; }).join('');\n}\nvar GOF = null;\nfunction go(v, ref, filter) {\n  CUR = v; clearInterval(TIMER); TIMER = null; GOF = filter || null; tabs(); window.scrollTo(0, 0); closeModal();\n  var map = { behavior: vBehavior, attendance: isAdmin() ? vAttendanceAdmin : vAttendance, plans: vPlans, screens: vScreens, inbox: vInbox, record: vRecord, mine: vMine };\n  if (isAdmin()) { map.home = vHome; map.help = vHelp; }\n  (map[v] || (isAdmin() ? vHome : vRecord))(ref);\n}\nfunction setUnread(n) { var e = $('unread'); if (!e) return; e.textContent = n; e.classList.toggle('hidden', !n); }\n\ncall('boot').then(function (b) {\n  B = b;\n  $('appName').textContent = b.app_name; $('schoolName').textContent = b.school_name;\n  if (b.logo) { $('logo').src = b.logo; $('logo').classList.remove('hidden'); }\n  $('me').innerHTML = h(b.me.name) + '<br><span style=\"opacity:.8\">' + h(b.me.role_ar) + '</span>';\n  var r = ROUTE || (isAdmin() ? 'home' : 'record');\n  go(r, REF);\n  setInterval(function () { if (CUR !== 'home' && CUR !== 'screens' && CUR !== 'inbox') call('overview').then(function (o) { setUnread(o.unread); }).catch(function () {}); }, 30000);\n}).catch(function (e) {\n  $('me').textContent = '';\n  $('view').innerHTML = '<div class=\"card\"><h2>تعذر الدخول</h2><p>' + h(e.message || e) + '</p></div>';\n});\n\n/* ===== لوحة القيادة (المشرف ومدير النظام) ===== */\nvar DF = null;\nfunction vHome() {\n  DF = DF || { from: B.today, to: B.today, class_id: '' };\n  $('view').innerHTML = '<div class=\"row\" style=\"justify-content:space-between\"><h2>لوحة القيادة <span class=\"muted\" id=\"clockNow\"></span></h2>' +\n    '<div class=\"row\"><label class=\"muted\">من</label><input type=\"date\" id=\"dFrom\" value=\"' + DF.from + '\" style=\"width:auto\"><label class=\"muted\">إلى</label><input type=\"date\" id=\"dTo\" value=\"' + DF.to + '\" style=\"width:auto\">' +\n    '<select id=\"dClass\" style=\"width:auto\">' + classOpts(DF.class_id, true) + '</select><button class=\"btn sm\" onclick=\"loadDash()\">تطبيق</button></div></div>' +\n    '<div id=\"dash\" class=\"grid g4\"><div class=\"kpi skeleton\">جارٍ التحميل…</div></div>' +\n    '<h2 style=\"margin-top:18px\">الفصول الآن <span class=\"muted\" id=\"perNow\"></span></h2><div class=\"grid g2\" id=\"classes\"><div class=\"card skeleton\">جارٍ التحميل…</div></div>';\n  loadDash();\n  var load = function () { call('overview').then(renderOverview).catch(function (e) { $('perNow').textContent = '(تعذر التحديث: ' + (e.message || e) + ')'; }); };\n  load(); TIMER = setInterval(function () { load(); if ($('clockNow')) $('clockNow').textContent = clockText(); }, 6000);\n  $('clockNow').textContent = clockText();\n}\nfunction clockText() { var d = new Date(Date.now() + OFFSET); return d.toLocaleDateString('ar-BH-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Bahrain' }) + ' · ' + d.toLocaleTimeString('ar-BH-u-nu-latn', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bahrain' }); }\nfunction loadDash() {\n  DF = { from: val('dFrom') || B.today, to: val('dTo') || B.today, class_id: val('dClass') };\n  call('dashboard', DF).then(function (d) {\n    var p = d.plans, a = d.attendance, b = d.behavior;\n    var card = function (label, n, sub, go2, alert) { return '<button class=\"kpi' + (alert ? ' alert' : '') + '\" onclick=\"' + go2 + '\"><b>' + n + '</b>' + label + (sub ? '<span class=\"muted\">' + sub + '</span>' : '') + '</button>'; };\n    var bq = \"go('behavior',null,{from:'\" + d.from + \"',to:'\" + d.to + \"',class_id:'\" + d.class_id + \"'\";\n    $('dash').innerHTML =\n      card('سلوك إيجابي', b.positive, '', bq + \",kind:'positive',status:''})\") +\n      card('يحتاج متابعة', b.followup, '', bq + \",kind:'followup',status:''})\") +\n      card('حالات عاجلة', b.urgent, 'مفتوح الآن: ' + b.urgent_open, bq + \",kind:'urgent',status:''})\", b.urgent_open > 0) +\n      card('جديد لم يُطّلع عليه', b.new_, 'مفتوح إجمالًا: ' + b.open, bq + \",status:'new'})\", b.new_ > 0) +\n      card('متابعات مستحقة', b.due, 'ينتظر استيضاحًا: ' + b.clarification, bq + \",status:'open'})\", b.due > 0) +\n      card('التحضير', p.total, 'مرسل ' + p.sent + ' · مُطّلع ' + p.seen + ' · معتمد ' + p.approved + ' · تعديل ' + p.needs_revision, \"go('plans',null,{status:'sent'})\", p.pending_all > 0) +\n      card('الحضور المرصود', a.marks ? Math.round(100 * (a.present + a.late) / a.marks) + '%' : '—', a.marks ? 'غياب ' + a.absent + ' · تأخر ' + a.late + ' · مستأذن ' + a.excused + ' · ' + a.periods_taken + ' حصة' : 'لم يُرصد حضور في المدة', \"go('attendance')\") +\n      card('إشعارات غير مقروءة', d.unread, '', \"go('inbox')\", d.unread > 0) +\n      card('أنشطة على الشاشات', d.screens.length, d.screens.map(function (x) { return h(x.class_name) + ': ' + h(x.status_ar); }).join(' · '), \"go('screens')\");\n  }).catch(fail);\n}\nfunction renderOverview(o) {\n  OV = o; OFFSET = o.now - Date.now();\n  if (CUR !== 'home' && CUR !== 'screens') return;\n  setUnread(o.unread);\n  if ($('perNow')) $('perNow').textContent = o.period ? '· الحصة ' + o.period : '· خارج وقت الحصص';\n  var box = $('classes'); if (!box) return;\n  box.innerHTML = o.classes.map(classCard).join('');\n}\nfunction classCard(c) {\n  var s = c.session;\n  var steps = s ? ['sent', 'received', 'started', 'completed'].map(function (st, i) {\n    var reached = { sent: 1, received: 2, started: 3, completed: 4, stopped: 4, replaced: 4 }[s.status] || 0;\n    return '<span class=\"' + (reached > i ? 'done' : '') + '\">' + ['أُرسل', 'استُلم', 'بدأ', 'انتهى'][i] + '</span>';\n  }).join('') : '';\n  var remain = s && s.status === 'started' && s.ends_at ? Math.max(0, Math.round((new Date(s.ends_at).getTime() - (Date.now() + OFFSET)) / 1000)) : null;\n  var res = '';\n  if (s && s.result) {\n    if (s.result.choice !== undefined) res = 'إجابة الفصل: <b>' + h(s.result.label) + '</b> ' + (s.result.correct === true ? '<span class=\"pill ok\">صحيحة</span>' : s.result.correct === false ? '<span class=\"pill red\">غير صحيحة</span>' : '');\n    else res = 'فهمت ' + (s.result.high || 0) + ' · بحاجة توضيح ' + (s.result.mid || 0) + ' · لم أفهم ' + (s.result.low || 0);\n  }\n  var live = s && ['sent', 'received', 'started'].indexOf(s.status) > -1;\n  var bt = function (act, label, cls, extra) { return '<button class=\"btn sm ' + (cls || 'ghost') + '\" onclick=\"ctl(\\'' + c.id + '\\',\\'' + (s ? s.id : '') + '\\',\\'' + act + '\\'' + (extra || '') + ')\">' + label + '</button>'; };\n  return '<div class=\"card classcard\"><h3><span class=\"dot ' + (c.online ? 'on' : 'off') + '\"></span>' + h(c.name) +\n    ' <span class=\"muted\">' + (c.online ? 'متصلة' : c.last_seen ? 'منقطعة منذ ' + fmtTime(c.last_seen) : 'لم تتصل اليوم') + '</span></h3>' +\n    '<div class=\"muted\">' + (c.subject_now ? 'الحصة الآن: ' + h(c.subject_now) + (c.teacher_now ? ' · ' + h(c.teacher_now) : '') : 'لا حصة الآن') +\n    (c.attendance_now === false ? ' · <span style=\"color:var(--red)\">لم يُرصد حضور الحصة</span>' : c.attendance_now ? ' · رُصد الحضور' : '') + '</div>' +\n    '<div style=\"margin:10px 0\">' + (s ? '<div><b>' + h(s.title) + '</b> <span class=\"pill\">' + h(s.type_ar) + '</span> <span class=\"pill' + (live ? '' : ' ok') + '\">' + h(s.status_ar) + '</span></div><div class=\"steps\" style=\"margin:6px 0\">' + steps + '</div>' +\n      (remain !== null ? '<div class=\"timer\">' + Math.floor(remain / 60) + ':' + ('0' + remain % 60).slice(-2) + '</div>' : '') + (res ? '<div>' + res + '</div>' : '') : '<span class=\"muted\">لا نشاط على الشاشة</span>') + '</div>' +\n    '<div class=\"row\">' + (s ? (['sent', 'received'].indexOf(s.status) > -1 ? bt('start', 'بدء', 'btn') : '') + (live ? bt('stop', 'إيقاف', 'red') : '') + (s.status === 'started' && s.ends_at ? bt('extend', '+1 دقيقة', '', ',1') : '') +\n      bt('restart', 'إعادة') + bt('results', s.show_results ? 'إخفاء النتائج' : 'إظهار النتائج', '', ',' + (!s.show_results)) + bt('clear', 'مسح الشاشة') : '') + '</div>' +\n    '<div class=\"muted\" style=\"margin-top:8px\">اليوم: إيجابي ' + c.behavior_today.positive + ' · ملاحظات ' + c.behavior_today.negative + (c.behavior_today.urgent ? ' · <b style=\"color:var(--red)\">عاجل ' + c.behavior_today.urgent + '</b>' : '') +\n    (c.absent_today !== null ? ' · غياب ' + c.absent_today : '') + ' · تحضير ' + c.plans_today + '</div></div>';\n}\nfunction ctl(classId, sid, action, extra) {\n  var a = { class_id: classId, session_id: sid, action: action };\n  if (action === 'extend') a.minutes = extra; if (action === 'results') a.show = extra;\n  call('controlSession', a).then(function () { toast('تم'); return call('overview'); }).then(renderOverview).catch(fail);\n}\n\n/* ===== رصد السلوك (المعلم والمشرف) ===== */\nvar REC = {};\nfunction vRecord() {\n  REC = { client_id: cid() };\n  var cats = function (kind) { return B.categories.filter(function (c) { return c.kind === kind; }).map(function (c) { return '<button class=\"chip ' + kind + '\" data-cat=\"' + c.id + '\" onclick=\"pickCat(this)\">' + h(c.label) + '</button>'; }).join(''); };\n  $('view').innerHTML = '<div class=\"card\" style=\"max-width:860px;margin:auto\"><h2>رصد سلوك</h2>' +\n    '<div class=\"row\"><div style=\"flex:1;min-width:200px\"><label class=\"f\">الفصل</label><select id=\"rClass\" onchange=\"loadStudents()\">' + classOpts(B.classes[0] && B.classes[0].id) + '</select></div>' +\n    '<div style=\"flex:1;min-width:160px\"><label class=\"f\">الحصة</label><select id=\"rPeriod\">' + periodOpts(B.current_period) + '</select></div>' +\n    '<div style=\"flex:1;min-width:160px\"><label class=\"f\">التاريخ</label><input type=\"date\" id=\"rDate\" value=\"' + B.today + '\" max=\"' + B.today + '\"></div></div>' +\n    '<label class=\"f\">الطالب</label><input type=\"text\" id=\"rSearch\" placeholder=\"ابحث بالاسم…\" oninput=\"filterStudents()\"><div class=\"chips\" id=\"rStudents\" style=\"margin-top:8px;max-height:220px;overflow:auto\"></div>' +\n    '<label class=\"f\">السلوك</label><div class=\"muted\">إيجابي</div><div class=\"chips\">' + cats('positive') + '</div>' +\n    '<div class=\"muted\" style=\"margin-top:6px\">يحتاج متابعة</div><div class=\"chips\">' + cats('followup') + '</div>' +\n    '<div class=\"muted\" style=\"margin-top:6px\">عاجل (يصل المشرف فورًا)</div><div class=\"chips\">' + cats('urgent') + '</div>' +\n    '<label class=\"f\">وصف موضوعي لما حدث <span class=\"muted\">(الفعل لا الحكم على الشخص؛ مطلوب لغير الإيجابي)</span></label><textarea id=\"rDesc\"></textarea>' +\n    '<label class=\"f\">الإجراء المتخذ في الحصة (اختياري)</label><input type=\"text\" id=\"rAction\">' +\n    '<div class=\"row\" style=\"margin-top:14px\"><button class=\"btn\" id=\"rSend\" onclick=\"sendRecord()\">إرسال الرصد</button><span class=\"muted\">يصل إلى المشرف مباشرة. لا يظهر أي رصد على شاشات الفصول.</span></div></div>';\n  loadStudents();\n}\nvar STUDENTS = [];\nfunction loadStudents() {\n  $('rStudents').innerHTML = '<span class=\"muted\">جارٍ التحميل…</span>'; REC.student = null;\n  call('students', { class_id: val('rClass') }).then(function (l) { STUDENTS = l; filterStudents(); }).catch(fail);\n}\nfunction filterStudents() {\n  var q = val('rSearch').trim();\n  $('rStudents').innerHTML = STUDENTS.filter(function (s) { return !q || s.name.indexOf(q) > -1; }).map(function (s) {\n    return '<button class=\"chip' + (REC.student === s.id ? ' on' : '') + '\" onclick=\"pickStudent(\\'' + s.id + '\\')\">' + h(s.name) + '</button>';\n  }).join('') || '<span class=\"muted\">لا يوجد طلاب في هذا الفصل بعد</span>';\n}\nfunction pickStudent(id) { REC.student = id; filterStudents(); }\nfunction pickCat(el) { document.querySelectorAll('[data-cat]').forEach(function (x) { x.classList.remove('on'); }); el.classList.add('on'); REC.cat = el.getAttribute('data-cat'); }\nfunction sendRecord() {\n  if (!REC.student) return toast('اختر الطالب', true);\n  if (!REC.cat) return toast('اختر السلوك', true);\n  $('rSend').disabled = true;\n  call('recordBehavior', { client_id: REC.client_id, student_id: REC.student, category_id: REC.cat, period: val('rPeriod'), date: val('rDate'), description: val('rDesc'), action_taken: val('rAction') })\n    .then(function (r) {\n      toast(r.duplicate ? 'سبق إرسال هذا الرصد' : 'تم الرصد وأُبلغ المشرف');\n      REC = { client_id: cid() }; $('rDesc').value = ''; $('rAction').value = ''; filterStudents();\n      document.querySelectorAll('[data-cat]').forEach(function (x) { x.classList.remove('on'); });\n    }).catch(fail).then(function () { $('rSend').disabled = false; });\n}\n\n/* ===== السلوك (المشرف) ===== */\nfunction vBehavior(ref) {\n  var to = B.today; var d = new Date(B.today); d.setDate(d.getDate() - 30); var from = d.toISOString().slice(0, 10);\n  var F = GOF || {}; if (F.from) from = F.from; if (F.to) to = F.to;\n  $('view').innerHTML = '<div class=\"row\" style=\"justify-content:space-between\"><h2>الإشراف السلوكي</h2><button class=\"btn\" onclick=\"go(\\'record\\')\">+ رصد جديد</button></div>' +\n    '<div class=\"card\"><div class=\"row\">' +\n    '<div><label class=\"f\">من</label><input type=\"date\" id=\"bFrom\" value=\"' + from + '\"></div><div><label class=\"f\">إلى</label><input type=\"date\" id=\"bTo\" value=\"' + to + '\"></div>' +\n    '<div><label class=\"f\">الفصل</label><select id=\"bClass\">' + classOpts(F.class_id || '', true) + '</select></div>' +\n    '<div><label class=\"f\">الحالة</label><select id=\"bStatus\"><option value=\"\">الكل</option><option value=\"open\">المفتوحة</option>' + Object.keys(ST_AR).map(function (k) { return '<option value=\"' + k + '\">' + ST_AR[k] + '</option>'; }).join('') + '</select></div>' +\n    '<div><label class=\"f\">النوع</label><select id=\"bKind\"><option value=\"\">الكل</option><option value=\"positive\">إيجابي</option><option value=\"negative\">غير الإيجابي</option><option value=\"followup\">يحتاج متابعة</option><option value=\"urgent\">عاجل</option></select></div>' +\n    '<div><label class=\"f\">بحث بالاسم أو الفئة</label><input type=\"text\" id=\"bQ\" oninput=\"filterBList()\" placeholder=\"اكتب للتصفية…\"></div>' +\n    '<div><label class=\"f\">&nbsp;</label><button class=\"btn\" onclick=\"loadBehavior()\">عرض</button></div></div></div>' +\n    '<div class=\"grid g2\" style=\"margin-top:14px\"><div class=\"card\" id=\"bByClass\"></div><div class=\"card\" id=\"bWatch\"></div></div>' +\n    '<div class=\"card\" style=\"margin-top:14px;padding:0;overflow:auto\" id=\"bList\"></div>';\n  $('bStatus').value = F.status !== undefined ? F.status : 'open'; $('bKind').value = F.kind || '';\n  loadBehavior();\n  if (ref) openBehavior(ref);\n}\nvar BLIST = [];\nfunction filterBList() { var q = val('bQ').trim(); $('bList').innerHTML = behaviorTable(BLIST.filter(function (r) { return !q || (r.student_name + ' ' + r.category + ' ' + r.recorded_by_name).indexOf(q) > -1; }), true); }\nfunction loadBehavior() {\n  var a = { from: val('bFrom'), to: val('bTo'), class_id: val('bClass'), status: val('bStatus'), kind: val('bKind') };\n  $('bList').innerHTML = '<div style=\"padding:14px\">جارٍ التحميل…</div>';\n  call('listBehavior', a).then(function (l) { BLIST = l; filterBList(); }).catch(fail);\n  call('behaviorSummary', { from: a.from, to: a.to }).then(function (s) {\n    $('bByClass').innerHTML = '<h3>توزيع الفصول</h3><table><tr><th>الفصل</th><th>إيجابي</th><th>متابعة</th><th>عاجل</th><th>مفتوح</th></tr>' +\n      s.by_class.map(function (c) { return '<tr><td>' + h(c.name) + '</td><td>' + c.positive + '</td><td>' + c.followup + '</td><td>' + c.urgent + '</td><td>' + c.open + '</td></tr>'; }).join('') + '</table>' +\n      '<h3 style=\"margin-top:12px\">أكثر الفئات</h3>' + (s.top_categories.map(function (c) { return '<span class=\"pill ' + c.kind + '\" style=\"margin:2px\">' + h(c.label) + ' ' + c.n + '</span>'; }).join(' ') || '<span class=\"muted\">لا رصد</span>');\n    $('bWatch').innerHTML = '<h3>قائمة المتابعة <span class=\"muted\">(' + s.threshold + ' ملاحظات فأكثر أو حالة عاجلة؛ للمشرف فقط)</span></h3>' +\n      (s.watchlist.length ? '<table><tr><th>الطالب</th><th>الفصل</th><th>ملاحظات</th><th>عاجل</th><th>إيجابي</th></tr>' + s.watchlist.map(function (w) {\n        return '<tr class=\"click\" onclick=\"studentHistory(\\'' + w.student_id + '\\',\\'' + h(w.name).replace(/'/g, '') + '\\')\"><td>' + h(w.name) + '</td><td>' + h(w.class_name) + '</td><td>' + w.negative + '</td><td>' + w.urgent + '</td><td>' + w.positive + '</td></tr>';\n      }).join('') + '</table>' : '<span class=\"muted\">لا أحد في قائمة المتابعة</span>') +\n      (s.due.length ? '<h3 style=\"margin-top:12px;color:var(--red)\">متابعات حان موعدها</h3>' + s.due.map(function (r) { return '<div class=\"click\" style=\"cursor:pointer\" onclick=\"openBehavior(\\'' + r.id + '\\')\">• ' + h(r.student_name) + ' · ' + h(r.category) + ' · ' + h(r.owner_name) + ' · ' + r.review_date + '</div>'; }).join('') : '');\n  }).catch(fail);\n}\nfunction behaviorTable(l, admin) {\n  if (!l.length) return empty('لا سجلات تطابق التصفية');\n  return '<table><tr><th>التاريخ</th><th>الطالب</th><th>الفصل</th><th>السلوك</th><th>الحالة</th>' + (admin ? '<th>رصدها</th><th>المتابعة</th>' : '') + '</tr>' + l.map(function (r) {\n    return '<tr class=\"click\" onclick=\"openBehavior(\\'' + r.id + '\\')\"><td>' + r.date + (r.period ? ' · ح' + r.period : '') + '</td><td>' + h(r.student_name) + '</td><td>' + h(r.class_name) + '</td>' +\n      '<td><span class=\"pill ' + r.kind + '\">' + h(r.category) + '</span>' + (r.priority === 'urgent' && r.kind !== 'urgent' ? ' <span class=\"pill red\">عاجلة</span>' : '') + '</td><td>' + h(r.status_ar) + (r.corrected ? ' <span class=\"muted\">(مُصحّح)</span>' : '') + '</td>' +\n      (admin ? '<td>' + h(r.recorded_by_name) + '</td><td>' + (r.owner_name ? h(r.owner_name) + ' · ' + r.review_date : '') + '</td>' : '') + '</tr>';\n  }).join('') + '</table>';\n}\nfunction studentHistory(id, name) {\n  call('listBehavior', { student_id: id }).then(function (l) { modal('<h2>سجل ' + h(name) + '</h2>' + behaviorTable(l, true) + '<div class=\"row\" style=\"margin-top:12px\"><button class=\"btn ghost\" onclick=\"closeModal()\">إغلاق</button></div>'); }).catch(fail);\n}\nfunction openBehavior(id) {\n  modal('جارٍ التحميل…');\n  call('getBehavior', { id: id }).then(function (d) {\n    var r = d.record; var admin = isAdmin();\n    var info = '<h2><span class=\"pill ' + r.kind + '\">' + h(KIND_AR[r.kind]) + '</span> ' + h(r.category) + '</h2>' +\n      '<div><b>' + h(r.student_name) + '</b> · ' + h(r.class_name) + ' · ' + r.date + (r.period ? ' · الحصة ' + r.period : '') + (r.subject ? ' · ' + h(r.subject) : '') + '</div>' +\n      '<div class=\"muted\">رصدها ' + h(r.recorded_by_name) + ' · ' + fmtDT(r.created_at) + (d.student_stats ? ' · للطالب سابقًا: إيجابي ' + d.student_stats.positive + '، ملاحظات ' + d.student_stats.negative : '') + '</div>' +\n      (r.description ? '<p><b>الوصف:</b> ' + h(r.description) + '</p>' : '') + (r.action_taken ? '<p><b>الإجراء في الحصة:</b> ' + h(r.action_taken) + '</p>' : '') +\n      '<p><b>الحالة:</b> ' + h(r.status_ar) + ' · <b>الأولوية:</b> ' + h(PRI_AR[r.priority] || r.priority) + (r.owner_name ? ' · <b>المتابعة:</b> ' + h(r.owner_name) + ' حتى ' + r.review_date : '') + '</p>' +\n      (r.clarification_q ? '<p><b>طلب استيضاح:</b> ' + h(r.clarification_q) + (r.clarification_a ? '<br><b>الإيضاح:</b> ' + h(r.clarification_a) : '') + '</p>' : '') +\n      (r.outcome ? '<p><b>النتيجة:</b> ' + h(r.outcome) + (r.improvement ? ' · ' + IMP_AR[r.improvement] : '') + '</p>' : '');\n    var form = '';\n    if (admin && r.kind !== 'positive') {\n      form = '<hr><h3>إجراء المشرف</h3><div class=\"row\"><div style=\"flex:1\"><label class=\"f\">الحالة</label><select id=\"uStatus\">' + Object.keys(ST_AR).map(function (k) { return '<option value=\"' + k + '\"' + (k === r.status ? ' selected' : '') + '>' + ST_AR[k] + '</option>'; }).join('') + '</select></div>' +\n        '<div style=\"flex:1\"><label class=\"f\">الأولوية</label><select id=\"uPri\">' + Object.keys(PRI_AR).map(function (k) { return '<option value=\"' + k + '\"' + (k === r.priority ? ' selected' : '') + '>' + PRI_AR[k] + '</option>'; }).join('') + '</select></div></div>' +\n        '<label class=\"f\">ملاحظة الإجراء <span class=\"muted\">(مطلوبة عند طلب الاستيضاح أو المعالجة أو الإغلاق)</span></label><textarea id=\"uNote\"></textarea>' +\n        '<div class=\"row\"><div style=\"flex:1\"><label class=\"f\">مسؤول المتابعة</label><select id=\"uOwner\"><option value=\"\">—</option>' + B.staff.map(function (s) { return '<option value=\"' + h(s.email) + '\"' + (s.email === r.owner_email ? ' selected' : '') + '>' + h(s.name) + '</option>'; }).join('') + '</select></div>' +\n        '<div style=\"flex:1\"><label class=\"f\">موعد المراجعة</label><input type=\"date\" id=\"uDue\" value=\"' + (r.review_date || '') + '\"></div></div>' +\n        '<div class=\"row\"><div style=\"flex:2\"><label class=\"f\">النتيجة</label><input type=\"text\" id=\"uOutcome\" value=\"' + h(r.outcome || '') + '\"></div><div style=\"flex:1\"><label class=\"f\">مؤشر التحسن</label><select id=\"uImp\"><option value=\"\">—</option>' +\n        Object.keys(IMP_AR).map(function (k) { return '<option value=\"' + k + '\"' + (k === r.improvement ? ' selected' : '') + '>' + IMP_AR[k] + '</option>'; }).join('') + '</select></div></div>' +\n        '<label class=\"f\">ملاحظات المشرف الخاصة <span class=\"muted\">(لا يراها المعلم)</span></label><textarea id=\"uSup\">' + h(r.supervisor_notes || '') + '</textarea>' +\n        '<div class=\"row\" style=\"margin-top:10px\"><button class=\"btn\" onclick=\"saveBehavior(this,\\'' + r.id + '\\')\">حفظ</button></div>';\n    }\n    if (!admin && r.status === 'needs_clarification') {\n      form = '<hr><h3>الرد على الاستيضاح</h3><textarea id=\"cAns\"></textarea><button class=\"btn\" style=\"margin-top:8px\" onclick=\"answerClar(\\'' + r.id + '\\')\">إرسال الإيضاح</button>';\n    }\n    if (!admin && ['new', 'seen', 'needs_clarification'].indexOf(r.status) > -1) {\n      form += '<hr><h3>تصحيح الرصد <span class=\"muted\">(متاح قبل بدء المعالجة فقط)</span></h3><select id=\"xCat\">' + B.categories.map(function (c) { return '<option value=\"' + c.id + '\"' + (c.id === r.category_id ? ' selected' : '') + '>' + h(c.label) + ' (' + KIND_AR[c.kind] + ')</option>'; }).join('') + '</select>' +\n        '<label class=\"f\">الوصف</label><textarea id=\"xDesc\">' + h(r.description || '') + '</textarea><label class=\"f\">سبب التصحيح</label><input type=\"text\" id=\"xReason\"><button class=\"btn ghost\" style=\"margin-top:8px\" onclick=\"correctRec(\\'' + r.id + '\\')\">حفظ التصحيح</button>';\n    }\n    var hist = '<hr><h3>سجل الإجراءات</h3>' + d.history.map(function (x) {\n      return '<div class=\"muted\">• ' + fmtDT(x.at) + ' · ' + h(x.by_name) + ' · ' + h({ created: 'إنشاء', status: 'تغيير الحالة', priority: 'الأولوية', supervisor_note: 'ملاحظة خاصة', outcome: 'النتيجة', improvement: 'مؤشر التحسن', followup_assigned: 'إسناد متابعة', note: 'ملاحظة', correction: 'تصحيح', clarification: 'إيضاح' }[x.type] || x.type) +\n        (x.from || x.to ? ' ' + h(x.from) + (x.to ? ' ← ' + h(x.to) : '') : '') + (x.note ? ': ' + h(x.note) : '') + '</div>';\n    }).join('');\n    modal(info + form + hist + '<div class=\"row\" style=\"margin-top:12px\"><button class=\"btn ghost\" onclick=\"closeModal()\">إغلاق</button></div>');\n  }).catch(function (e) { closeModal(); fail(e); });\n}\nfunction saveBehavior(btn, id) {\n  var a = { id: id, status: val('uStatus'), priority: val('uPri'), note: val('uNote'), outcome: val('uOutcome'), improvement: val('uImp'), supervisor_notes: val('uSup') };\n  if (val('uOwner') || val('uDue')) { a.owner_email = val('uOwner'); a.review_date = val('uDue'); }\n  busy(btn, call('updateBehavior', a)).then(function (r) { toast(r.changed ? 'تم الحفظ' : 'لا تغييرات'); openBehavior(id); if ($('bList')) loadBehavior(); }).catch(fail);\n}\nfunction answerClar(id) { call('answerClarification', { id: id, answer: val('cAns') }).then(function () { toast('أُرسل الإيضاح'); closeModal(); if (CUR === 'mine') vMine(); }).catch(fail); }\nfunction correctRec(id) {\n  call('correctBehavior', { id: id, reason: val('xReason'), changes: { category_id: val('xCat'), description: val('xDesc') } }).then(function (r) { toast(r.changed ? 'تم التصحيح' : 'لا تغييرات'); openBehavior(id); }).catch(fail);\n}\n\n/* ===== سجلاتي (المعلم) ===== */\nfunction vMine(ref) {\n  $('view').innerHTML = '<h2>ما رصدته</h2><div class=\"card\" style=\"padding:0;overflow:auto\" id=\"mList\">جارٍ التحميل…</div>';\n  var d = new Date(B.today); d.setDate(d.getDate() - 60);\n  call('listBehavior', { from: d.toISOString().slice(0, 10), to: B.today }).then(function (l) { $('mList').innerHTML = behaviorTable(l, false); }).catch(fail);\n  if (ref) openBehavior(ref);\n}\n\n/* ===== الحضور ===== */\nvar ATT = {}, ATT_LIST = [];\nfunction vAttendance() {\n  $('view').innerHTML = '<div class=\"card\" style=\"max-width:860px;margin:auto\"><h2>رصد الحضور</h2><div class=\"row\">' +\n    '<div style=\"flex:1\"><label class=\"f\">الفصل</label><select id=\"aClass\" onchange=\"loadAtt()\">' + classOpts(B.classes[0] && B.classes[0].id) + '</select></div>' +\n    '<div style=\"flex:1\"><label class=\"f\">التاريخ</label><input type=\"date\" id=\"aDate\" value=\"' + B.today + '\" max=\"' + B.today + '\" onchange=\"loadAtt()\"></div>' +\n    '<div style=\"flex:1\"><label class=\"f\">الحصة</label><select id=\"aPeriod\" onchange=\"loadAtt()\">' + periodOpts(B.current_period || 1) + '</select></div></div>' +\n    '<div class=\"row\" style=\"margin:12px 0\"><button class=\"btn ghost sm\" onclick=\"allPresent()\">الكل حاضر</button><span class=\"muted\" id=\"aInfo\"></span></div><div id=\"aList\"></div>' +\n    '<div class=\"row\" style=\"margin-top:12px\"><button class=\"btn\" id=\"aSave\" onclick=\"saveAtt()\">حفظ الحضور</button><span class=\"muted\">الحضور لا يظهر على شاشات الفصول.</span></div></div>';\n  loadAtt();\n}\nfunction loadAtt() {\n  if (!val('aPeriod')) { $('aList').innerHTML = '<span class=\"muted\">اختر الحصة</span>'; return; }\n  $('aList').innerHTML = 'جارٍ التحميل…';\n  var a = { class_id: val('aClass'), date: val('aDate'), period: val('aPeriod') };\n  Promise.all([call('students', { class_id: a.class_id }), call('getAttendance', a)]).then(function (r) {\n    ATT_LIST = r[0]; ATT = {};\n    ATT_LIST.forEach(function (s) { ATT[s.id] = r[1].marks[s.id] || 'present'; });\n    $('aInfo').textContent = r[1].taken ? 'رُصد حضور هذه الحصة سابقًا، ويمكن التعديل' : 'لم يُرصد بعد';\n    renderAtt();\n  }).catch(fail);\n}\nfunction renderAtt() {\n  var L = { present: 'حاضر', absent: 'غائب', late: 'متأخر', excused: 'مستأذن' };\n  $('aList').innerHTML = ATT_LIST.length ? '<table>' + ATT_LIST.map(function (s, i) {\n    return '<tr><td style=\"width:40px\">' + (i + 1) + '</td><td>' + h(s.name) + '</td><td style=\"text-align:left\"><div class=\"seg\">' + Object.keys(L).map(function (k) {\n      return '<button class=\"' + (ATT[s.id] === k ? 'on ' + k : '') + '\" onclick=\"ATT[\\'' + s.id + '\\']=\\'' + k + '\\';renderAtt()\">' + L[k] + '</button>';\n    }).join('') + '</div></td></tr>';\n  }).join('') + '</table>' : '<span class=\"muted\">لا يوجد طلاب</span>';\n}\nfunction allPresent() { ATT_LIST.forEach(function (s) { ATT[s.id] = 'present'; }); renderAtt(); }\nfunction saveAtt() {\n  $('aSave').disabled = true;\n  call('saveAttendance', { class_id: val('aClass'), date: val('aDate'), period: val('aPeriod'), marks: ATT }).then(function (r) { toast('حُفظ الحضور (' + (r.added + r.changed) + ')'); $('aInfo').textContent = 'محفوظ'; })\n    .catch(fail).then(function () { $('aSave').disabled = false; });\n}\nfunction vAttendanceAdmin() {\n  $('view').innerHTML = '<div class=\"row\" style=\"justify-content:space-between\"><h2>الحضور</h2><div class=\"row\"><input type=\"date\" id=\"asDate\" value=\"' + B.today + '\" onchange=\"loadAttSum()\"><button class=\"btn ghost\" onclick=\"vAttendance()\">رصد حضور حصة</button></div></div><div class=\"grid g2\" id=\"asBox\">جارٍ التحميل…</div>';\n  loadAttSum();\n}\nfunction loadAttSum() {\n  call('attendanceSummary', { date: val('asDate') }).then(function (s) {\n    $('asBox').innerHTML = s.classes.map(function (c) {\n      return '<div class=\"card\"><h3>' + h(c.name) + ' <span class=\"muted\">(' + c.total + ' طالبًا)</span></h3>' + (c.periods.length ? '<table><tr><th>الحصة</th><th>حاضر</th><th>غائب</th><th>متأخر</th><th>مستأذن</th></tr>' +\n        c.periods.map(function (p) { return '<tr><td>' + p.period + '</td><td>' + p.present + '</td><td>' + p.absent + '</td><td>' + p.late + '</td><td>' + p.excused + '</td></tr>' +\n          (p.absent_names.length || p.late_names.length ? '<tr><td></td><td colspan=\"4\" class=\"muted\">' + (p.absent_names.length ? 'غياب: ' + h(p.absent_names.join('، ')) : '') + (p.late_names.length ? ' · تأخر: ' + h(p.late_names.join('، ')) : '') + '</td></tr>' : ''); }).join('') + '</table>'\n        : '<span class=\"muted\">لم يُرصد حضور</span>') + '</div>';\n    }).join('');\n  }).catch(fail);\n}\n\n/* ===== التحضير ===== */\nvar PLANS = [];\nfunction vPlans(ref) {\n  var admin = isAdmin();\n  $('view').innerHTML = (admin ? '' : '<div class=\"card\" id=\"pForm\"></div>') +\n    '<div class=\"row\" style=\"justify-content:space-between;margin-top:14px\"><h2>' + (admin ? 'تحضير المعلمين' : 'تحضيري') + '</h2><div class=\"row\">' +\n    (admin ? '<select id=\"pClass\" onchange=\"loadPlans()\">' + classOpts((GOF && GOF.class_id) || '', true) + '</select>' : '') +\n    '<select id=\"pStatus\" onchange=\"loadPlans()\"><option value=\"\">كل الحالات</option><option value=\"sent\"' + (admin ? ' selected' : '') + '>مرسل</option><option value=\"seen\">مُطّلع عليه</option><option value=\"approved\">معتمد</option><option value=\"needs_revision\">يحتاج تعديل</option></select></div></div>' +\n    '<div class=\"card\" style=\"padding:0;overflow:auto\" id=\"pList\">جارٍ التحميل…</div>';\n  if (!admin) planForm();\n  loadPlans(ref);\n}\nfunction planForm(p) {\n  p = p || {};\n  $('pForm').innerHTML = '<h2>' + (p.id ? 'تعديل التحضير' : 'رفع تحضير حصة') + '</h2>' + (p.review_note ? '<div class=\"pill red\">ملاحظة المشرف: ' + h(p.review_note) + '</div>' : '') +\n    '<div class=\"row\"><div style=\"flex:1\"><label class=\"f\">الفصل</label><select id=\"fClass\">' + classOpts(p.class_id || (B.classes[0] && B.classes[0].id)) + '</select></div>' +\n    '<div style=\"flex:1\"><label class=\"f\">المادة</label><input type=\"text\" id=\"fSubject\" list=\"subjList\" value=\"' + h(p.subject || '') + '\" placeholder=\"تُستنتج من الجدول إن تُركت\"><datalist id=\"subjList\">' + B.subjects.map(function (s) { return '<option value=\"' + h(s) + '\">'; }).join('') + '</datalist></div>' +\n    '<div style=\"flex:1\"><label class=\"f\">التاريخ</label><input type=\"date\" id=\"fDate\" value=\"' + (p.date || B.today) + '\"></div>' +\n    '<div style=\"flex:1\"><label class=\"f\">الحصة</label><select id=\"fPeriod\">' + periodOpts(p.period) + '</select></div></div>' +\n    '<label class=\"f\">هدف الحصة</label><textarea id=\"fObj\">' + h(p.objective || '') + '</textarea>' +\n    '<label class=\"f\">نشاط البداية</label><textarea id=\"fOpen\">' + h(p.opening || '') + '</textarea>' +\n    '<label class=\"f\">التقويم</label><textarea id=\"fAssess\">' + h(p.assessment || '') + '</textarea>' +\n    '<label class=\"f\">مرفق (رابط ملف من Google Drive، اختياري)</label><input type=\"url\" id=\"fAtt\" value=\"' + h(p.attachment || '') + '\" placeholder=\"https://drive.google.com/…\">' +\n    '<div class=\"row\" style=\"margin-top:12px\"><button class=\"btn\" id=\"fSend\" onclick=\"sendPlan(\\'' + (p.id || '') + '\\')\">' + (p.id ? 'إعادة الإرسال' : 'إرسال إلى المشرف') + '</button>' + (p.id ? '<button class=\"btn ghost\" onclick=\"planForm()\">إلغاء</button>' : '') + '</div>';\n  $('pForm').dataset.cid = cid();\n}\nfunction sendPlan(id) {\n  $('fSend').disabled = true;\n  call('submitPlan', { id: id || undefined, client_id: $('pForm').dataset.cid, class_id: val('fClass'), subject: val('fSubject'), date: val('fDate'), period: val('fPeriod'), objective: val('fObj'), opening: val('fOpen'), assessment: val('fAssess'), attachment: val('fAtt') })\n    .then(function (r) { toast(r.duplicate ? 'سبق الإرسال' : 'وصل التحضير إلى المشرف'); planForm(); loadPlans(); }).catch(fail).then(function () { if ($('fSend')) $('fSend').disabled = false; });\n}\nfunction loadPlans(ref) {\n  call('listPlans', { class_id: val('pClass'), status: val('pStatus') }).then(function (l) {\n    PLANS = l;\n    $('pList').innerHTML = l.length ? '<table><tr><th>التاريخ</th><th>الفصل والمادة</th>' + (isAdmin() ? '<th>المعلم</th>' : '') + '<th>الهدف</th><th>الحالة</th></tr>' + l.map(function (p) {\n      return '<tr class=\"click\" onclick=\"openPlan(\\'' + p.id + '\\')\"><td>' + p.date + (p.period ? ' · ح' + p.period : '') + '</td><td>' + h(p.class_name) + ' · ' + h(p.subject) + '</td>' + (isAdmin() ? '<td>' + h(p.teacher_name) + '</td>' : '') +\n        '<td>' + h(p.objective.slice(0, 80)) + '</td><td><span class=\"pill' + (p.status === 'approved' ? ' ok' : p.status === 'needs_revision' ? ' red' : '') + '\">' + h(p.status_ar) + '</span></td></tr>';\n    }).join('') + '</table>' : '<div style=\"padding:14px\" class=\"muted\">لا يوجد تحضير</div>';\n    if (ref) openPlan(ref);\n  }).catch(fail);\n}\nfunction openPlan(id) {\n  modal('<div class=\"skeleton\">جارٍ التحميل…</div>');\n  var admin = isAdmin();\n  call('getPlan', { id: id }).then(function (p) {\n    PLANS = PLANS.filter(function (x) { return x.id !== id; }).concat([p]);\n    modal('<h2>تحضير ' + h(p.subject) + ' · ' + h(p.class_name) + ' <span class=\"pill' + (p.status === 'approved' ? ' ok' : p.status === 'needs_revision' ? ' red' : '') + '\">' + h(p.status_ar) + '</span></h2><div class=\"muted\">' + h(p.teacher_name) + ' · ' + p.date + (p.period ? ' · الحصة ' + p.period : '') + ' · أُرسل ' + fmtDT(p.created_at) + (p.seen_at ? ' · اطُّلع عليه ' + fmtDT(p.seen_at) : '') + '</div>' +\n      '<p><b>هدف الدرس:</b><br>' + h(p.objective) + '</p>' + (p.opening ? '<p><b>نشاط بداية الحصة:</b><br>' + h(p.opening) + '</p>' : '') + (p.assessment ? '<p><b>التقويم:</b><br>' + h(p.assessment) + '</p>' : '') +\n      (p.attachment ? '<p><a href=\"' + h(p.attachment) + '\" target=\"_blank\" rel=\"noopener\">فتح المرفق في Drive</a></p>' : '') +\n      (p.review_note ? '<p><b>ملاحظة المشرف:</b> ' + h(p.review_note) + ' <span class=\"muted\">(' + h(p.reviewed_by) + ')</span></p>' : '') +\n      (admin ? '<hr><label class=\"f\">ملاحظة المشرف <span class=\"muted\">(إلزامية عند طلب التعديل)</span></label><textarea id=\"rvNote\"></textarea><div class=\"row\" style=\"margin-top:10px\"><button class=\"btn\" onclick=\"review(this,\\'' + id + '\\',\\'approved\\')\">اعتماد</button><button class=\"btn red\" onclick=\"review(this,\\'' + id + '\\',\\'needs_revision\\')\">يحتاج تعديلًا</button><button class=\"btn ghost\" onclick=\"closeModal()\">إغلاق</button></div>'\n        : '<div class=\"row\" style=\"margin-top:10px\">' + (['sent', 'needs_revision'].indexOf(p.status) > -1 ? '<button class=\"btn\" onclick=\"closeModal();editPlan(\\'' + id + '\\')\">تعديل</button>' : '') + '<button class=\"btn ghost\" onclick=\"closeModal()\">إغلاق</button></div>'));\n    if (admin && $('pList')) loadPlans();\n  }).catch(function (e) { closeModal(); fail(e); });\n}\nfunction editPlan(id) { var p = PLANS.filter(function (x) { return x.id === id; })[0]; planForm(p); window.scrollTo(0, 0); }\nfunction review(btn, id, status) { busy(btn, call('reviewPlan', { id: id, status: status, note: val('rvNote') })).then(function () { toast(status === 'approved' ? 'اعتُمد التحضير وأُشعر المعلم' : 'أُعيد للتعديل وأُشعر المعلم'); closeModal(); loadPlans(); }).catch(fail); }\n\n/* ===== الشاشات والأنشطة ===== */\nfunction vScreens() {\n  var admin = isAdmin();\n  $('view').innerHTML = '<div class=\"grid g2\"><div class=\"card\"><h2>إرسال نشاط إلى الشاشة</h2>' +\n    '<label class=\"f\">الفصول</label><div class=\"chips\" id=\"tgt\">' + B.classes.map(function (c, i) { return '<button class=\"chip' + (!admin && i === 0 ? ' on' : '') + '\" data-t=\"' + c.id + '\" onclick=\"this.classList.toggle(\\'on\\')\">' + h(c.name) + '</button>'; }).join('') +\n    (admin ? '<button class=\"chip\" onclick=\"document.querySelectorAll(\\'[data-t]\\').forEach(function(x){x.classList.add(\\'on\\')})\">الكل</button>' : '') + '</div>' +\n    '<label class=\"f\">نوع النشاط</label><select id=\"sType\" onchange=\"typeFields()\">' + Object.keys(TYPES).map(function (k) { return '<option value=\"' + k + '\">' + TYPES[k] + '</option>'; }).join('') + '</select>' +\n    '<label class=\"f\">العنوان</label><input type=\"text\" id=\"sTitle\"><label class=\"f\">النص أو السؤال</label><textarea id=\"sBody\"></textarea><div id=\"sExtra\"></div>' +\n    '<div class=\"row\"><div style=\"flex:1\"><label class=\"f\">المدة بالدقائق (0 بلا مؤقت)</label><input type=\"number\" id=\"sDur\" value=\"3\" min=\"0\" max=\"60\"></div>' +\n    '<div style=\"flex:1\"><label class=\"f\">&nbsp;</label><label><input type=\"checkbox\" id=\"sShow\"> إظهار النتيجة للفصل</label><br><label><input type=\"checkbox\" id=\"sAuto\"> ابدأ فورًا</label></div></div>' +\n    '<button class=\"btn\" style=\"margin-top:12px\" onclick=\"sendAct(this)\">إرسال</button></div>' +\n    '<div class=\"card\"><h2>إعلان على الشاشات</h2><label class=\"f\">النص</label><textarea id=\"anText\" maxlength=\"300\"></textarea><label class=\"f\">يظهر لمدة (دقائق)</label><input type=\"number\" id=\"anMin\" value=\"10\" min=\"1\" max=\"480\">' +\n    '<p class=\"muted\">يُرسل إلى الفصول المختارة في القائمة المجاورة.</p><button class=\"btn\" onclick=\"sendAnn(this)\">نشر الإعلان</button>' +\n    (isSysAdmin() ? '<hr><h3>روابط شاشات الفصول</h3><div id=\"links\" class=\"muted\">…</div>' : '') + '</div></div>' +\n    '<h2 style=\"margin-top:18px\">حالة الشاشات</h2><div class=\"grid g2\" id=\"classes\"></div>';\n  typeFields();\n  if (isSysAdmin()) call('displayLinks').then(renderLinks).catch(fail);\n  var load = function () { call('overview').then(renderOverview).catch(function () {}); };\n  load(); TIMER = setInterval(load, 6000);\n}\nfunction typeFields() {\n  var t = val('sType'); var x = '';\n  if (t === 'mcq') x = '<label class=\"f\">الخيارات (سطر لكل خيار)</label><textarea id=\"sOpts\"></textarea><label class=\"f\">رقم الخيار الصحيح (1، 2، …)</label><input type=\"number\" id=\"sCorrect\" min=\"1\" max=\"6\">';\n  if (t === 'true_false') x = '<label class=\"f\">الإجابة الصحيحة</label><select id=\"sCorrect\"><option value=\"1\">صواب</option><option value=\"2\">خطأ</option></select>';\n  if (t === 'opening_question' || t === 'exit_ticket') x = '<label class=\"f\">إجابة نموذجية (تُكشف عند الطلب، اختياري)</label><textarea id=\"sAnswer\"></textarea>';\n  $('sExtra').innerHTML = x;\n  $('sDur').value = t === 'message' ? 0 : 3;\n}\nfunction sendAct(btn) {\n  var tg = Array.prototype.map.call(document.querySelectorAll('[data-t].on'), function (x) { return x.getAttribute('data-t'); });\n  var c = val('sCorrect');\n  busy(btn, call('sendActivity', { targets: tg, type: val('sType'), title: val('sTitle'), body: val('sBody'), options: val('sOpts').split('\\n'), correct: c ? Number(c) - 1 : '', answer: val('sAnswer'), duration: val('sDur'), show_results: $('sShow').checked, autostart: $('sAuto').checked }))\n    .then(function () { toast('أُرسل النشاط'); $('sTitle').value = ''; $('sBody').value = ''; return call('overview'); }).then(renderOverview).catch(fail);\n}\nfunction sendAnn(btn) {\n  var tg = Array.prototype.map.call(document.querySelectorAll('[data-t].on'), function (x) { return x.getAttribute('data-t'); });\n  busy(btn, call('sendAnnouncement', { targets: tg, text: val('anText'), minutes: val('anMin') })).then(function () { toast('نُشر الإعلان'); $('anText').value = ''; }).catch(fail);\n}\nfunction renderLinks(l) {\n  $('links').innerHTML = l.map(function (x) {\n    return '<div style=\"margin:6px 0\"><b>' + h(x.name) + '</b><div class=\"row\"><input type=\"text\" readonly value=\"' + h(x.url) + '\" onclick=\"this.select()\" style=\"flex:1\"><a class=\"btn sm ghost\" href=\"' + h(x.url) + '\" target=\"_blank\">معاينة</a>' +\n      '<button class=\"btn sm ghost\" onclick=\"if(confirm(\\'سيتوقف الرابط القديم لهذه الشاشة فورًا. متابعة؟\\'))busy(this,call(\\'newDisplayKey\\',{class_id:\\'' + x.id + '\\'})).then(function(l){toast(\\'أُبطل الرابط القديم\\');renderLinks(l);}).catch(fail)\">رابط جديد</button></div>' + (x.rotated_at ? '<div class=\"muted\">آخر تجديد: ' + fmtDT(x.rotated_at) + '</div>' : '') + '</div>';\n  }).join('') + '<p class=\"muted\">افتح كل رابط على شاشة فصله فقط. الرابط مفتاح دخول الشاشة؛ لا ينشر في مجموعات.</p>';\n}\n\n/* ===== الوارد (المشرف: وارد الإدارة · المعلم: إشعاراته الخاصة) ===== */\nvar NT = { behavior: 'السلوك', clarification: 'الاستيضاح', followup: 'المتابعات', plan: 'التحضير', attendance: 'الحضور', activity: 'نتائج الأنشطة', digest: 'الملخص اليومي' };\nfunction vInbox() {\n  $('view').innerHTML = '<div class=\"row\" style=\"justify-content:space-between\"><h2>' + (isAdmin() ? 'الوارد' : 'إشعاراتي') + '</h2><div class=\"row\"><select id=\"iClass\" onchange=\"loadInbox()\" style=\"width:auto\">' + classOpts('', true) + '</select>' +\n    '<select id=\"iType\" onchange=\"loadInbox()\" style=\"width:auto\"><option value=\"\">كل الأنواع</option>' + Object.keys(NT).map(function (k) { return '<option value=\"' + k + '\">' + NT[k] + '</option>'; }).join('') + '</select>' +\n    '<label><input type=\"checkbox\" id=\"iUnread\" onchange=\"loadInbox()\"> غير المقروء</label><button class=\"btn ghost sm\" onclick=\"busy(this,call(\\'markRead\\',{all:true})).then(loadInbox).catch(fail)\">تعليم الكل مقروءًا</button></div></div>' +\n    '<div class=\"card\" style=\"padding:0\" id=\"iList\"><div class=\"skeleton\" style=\"padding:14px\">جارٍ التحميل…</div></div>';\n  loadInbox();\n  TIMER = setInterval(loadInbox, 20000);\n}\nfunction loadInbox() {\n  call('inbox', { class_id: val('iClass'), type: val('iType'), unread: $('iUnread') && $('iUnread').checked }).then(function (l) {\n    setUnread(l.filter(function (n) { return !n.read; }).length);\n    $('iList').innerHTML = l.length ? '<table>' + l.map(function (n) {\n      var kind = n.type.indexOf('urgent') > -1 ? 'urgent' : n.type.indexOf('positive') > -1 ? 'positive' : '';\n      var mail = n.email_status === 'failed' ? ' <span class=\"pill red\" title=\"' + h(n.email_error) + '\">تعذر البريد</span>' : n.email_status === 'sent' ? ' <span class=\"muted\">· بريد ✓</span>' : '';\n      return '<tr class=\"click\" style=\"' + (n.read ? '' : 'font-weight:700') + '\" onclick=\"openNote(\\'' + n.id + '\\',\\'' + h(n.type) + '\\',\\'' + h(n.ref) + '\\')\"><td style=\"width:120px\" class=\"muted\">' + fmtDT(n.at) + '</td><td>' +\n        (kind ? '<span class=\"pill ' + kind + '\">' + (kind === 'urgent' ? 'عاجل' : 'إيجابي') + '</span> ' : '') + h(n.title) + mail + '<div class=\"muted\">' + h(n.body) + '</div></td><td>' + h(n.class_name) + '</td></tr>';\n    }).join('') + '</table>' : empty('لا إشعارات بهذه التصفية');\n  }).catch(fail);\n}\nfunction openNote(id, type, ref) {\n  call('markRead', { ids: [id] }).catch(function () {});\n  if (type.indexOf('behavior') === 0 || type === 'followup_assigned' || type === 'clarification_request') { if (isAdmin()) go('behavior', ref); else go('mine', ref); }\n  else if (type.indexOf('plan') === 0) go('plans', ref);\n  else if (type === 'attendance') go('attendance');\n  else if (type === 'activity_result') go(isAdmin() ? 'home' : 'screens');\n  else setTimeout(loadInbox, 600);\n}\n\n/* ===== الإعدادات (المشرف: دليل مختصر · مدير النظام: المستخدمون والإعدادات والشاشات) ===== */\nfunction vHelp() {\n  var guide = '<div class=\"card\"><h2>دليل مختصر</h2><ul><li>كل بطاقة في لوحة القيادة تنقلك إلى تفاصيلها مصفّاة.</li><li>فتح سجل سلوك «جديد» يجعله «تم الاطلاع»، وفتح تحضير «مرسل» يجعله «مُطّلع عليه»، تلقائيًا.</li>' +\n    '<li>طلب الاستيضاح والمعالجة والإغلاق تتطلب ملاحظة مكتوبة. ملاحظاتك الخاصة لا يراها المعلم.</li><li>الشاشات لا تعرض أي اسم طالب ولا حضورًا ولا سلوكًا ولا ملاحظات.</li><li>كل اطلاع أو تعديل على بيانات الطلاب يُسجَّل في «سجل الاطلاع».</li></ul></div>';\n  if (!isSysAdmin()) { $('view').innerHTML = guide; return; }\n  $('view').innerHTML = '<div class=\"grid g2\"><div class=\"card\"><h2>المستخدمون</h2><div id=\"uList\" class=\"skeleton\">جارٍ التحميل…</div><hr><h3>إضافة أو تعديل</h3>' +\n    '<div class=\"row\"><div style=\"flex:2;min-width:220px\"><label class=\"f\">البريد المدرسي</label><input type=\"text\" id=\"uEmail\" dir=\"ltr\"></div><div style=\"flex:2;min-width:180px\"><label class=\"f\">الاسم</label><input type=\"text\" id=\"uName\"></div></div>' +\n    '<div class=\"row\"><div style=\"flex:1\"><label class=\"f\">الدور</label><select id=\"uRole\" onchange=\"$(\\'uCls\\').classList.toggle(\\'hidden\\',this.value!==\\'teacher\\')\"><option value=\"teacher\">معلم</option><option value=\"supervisor\">المشرف الإداري</option><option value=\"admin\">مدير النظام</option></select></div>' +\n    '<div style=\"flex:1\"><label class=\"f\">الحالة</label><select id=\"uActive\"><option value=\"1\">نشط</option><option value=\"0\">موقوف</option></select></div></div>' +\n    '<div id=\"uCls\"><label class=\"f\">الفصول المسندة</label><div class=\"chips\">' + B.all_classes.map(function (c) { return '<button class=\"chip\" data-uc=\"' + c.id + '\" onclick=\"this.classList.toggle(\\'on\\')\">' + h(c.name) + '</button>'; }).join('') + '</div></div>' +\n    '<div class=\"row\" style=\"margin-top:12px\"><button class=\"btn\" onclick=\"saveUser(this)\">حفظ المستخدم</button><span class=\"muted\">لا حذف للحسابات حفاظًا على السجل؛ الإيقاف يمنع الدخول فورًا.</span></div></div>' +\n    '<div class=\"card\"><h2>إعدادات الإشعارات والشاشات</h2><div id=\"sBox\" class=\"skeleton\">جارٍ التحميل…</div></div>' +\n    '<div class=\"card\"><h2>روابط شاشات الفصول</h2><div id=\"links\" class=\"muted\">…</div></div>' + guide.replace('class=\"card\"', 'class=\"card\"') + '</div>' +\n    '<p class=\"muted\" style=\"margin-top:12px\">الاستيراد والإعداد الأولي والأرشفة والحذف من قائمة «المركز» داخل <a href=\"' + h(B.sheet_url) + '\" target=\"_blank\" rel=\"noopener\">جدول البيانات</a>. لا تشاركه مع المعلمين.</p>';\n  call('listUsers').then(renderUsers).catch(fail);\n  call('getSettings').then(renderSettings).catch(fail);\n  call('displayLinks').then(renderLinks).catch(fail);\n}\nvar USERS_L = [];\nfunction renderUsers(l) {\n  USERS_L = l;\n  $('uList').classList.remove('skeleton');\n  $('uList').innerHTML = '<table><tr><th>المستخدم</th><th>الدور</th><th>الفصول</th><th></th></tr>' + l.map(function (u, i) {\n    return '<tr' + (u.active ? '' : ' style=\"opacity:.55\"') + '><td>' + h(u.name) + '<div class=\"muted\" dir=\"ltr\" style=\"text-align:right\">' + h(u.email) + '</div></td><td>' + h({ admin: 'مدير النظام', supervisor: 'المشرف', teacher: 'معلم' }[u.role] || u.role) + (u.active ? '' : ' · موقوف') + '</td><td>' + h(u.classes === '*' ? 'كل الفصول' : String(u.classes).split(',').map(function (k) { var c = B.all_classes.filter(function (x) { return x.id === k; })[0]; return c ? c.name : k; }).join('، ')) + '</td><td><button class=\"btn sm ghost\" onclick=\"editUser(' + i + ')\">تعديل</button></td></tr>';\n  }).join('') + '</table>';\n}\nfunction editUser(i) {\n  var u = USERS_L[i]; $('uEmail').value = u.email; $('uName').value = u.name; $('uRole').value = u.role; $('uActive').value = u.active ? '1' : '0';\n  $('uCls').classList.toggle('hidden', u.role !== 'teacher');\n  var cls = String(u.classes).split(','); document.querySelectorAll('[data-uc]').forEach(function (x) { x.classList.toggle('on', cls.indexOf(x.getAttribute('data-uc')) > -1); });\n  $('uEmail').scrollIntoView({ behavior: 'smooth', block: 'center' });\n}\nfunction saveUser(btn) {\n  var cls = Array.prototype.map.call(document.querySelectorAll('[data-uc].on'), function (x) { return x.getAttribute('data-uc'); });\n  var a = { email: val('uEmail').trim(), name: val('uName').trim(), role: val('uRole'), classes: cls, active: val('uActive') === '1' };\n  if (a.active === false && !confirm('سيُمنع هذا الحساب من الدخول فورًا. متابعة؟')) return;\n  busy(btn, call('saveUser', a)).then(function (l) { toast('حُفظ المستخدم'); renderUsers(l); $('uEmail').value = ''; $('uName').value = ''; }).catch(fail);\n}\nvar SET_LABELS = [\n  ['notify_emails', 'بريد المشرف لاستقبال الإشعارات (افصل بفاصلة)', 'text'],\n  ['email_behavior', 'بريد عند رصد السلوك', [['all', 'كل رصد'], ['negative', 'غير الإيجابي فقط'], ['urgent', 'العاجل فقط'], ['none', 'بلا بريد']]],\n  ['email_include_names', 'إظهار اسم الطالب في البريد', [['لا', 'لا (موصى به)'], ['نعم', 'نعم']]],\n  ['email_plans', 'بريد للمشرف عند رفع تحضير', [['نعم', 'نعم'], ['لا', 'لا']]],\n  ['email_plan_reviews', 'بريد للمعلم عند مراجعة تحضيره', [['نعم', 'نعم'], ['لا', 'لا']]],\n  ['email_teacher_clarification', 'بريد للمعلم عند طلب استيضاح', [['نعم', 'نعم'], ['لا', 'لا']]],\n  ['daily_digest', 'الملخص اليومي قرابة 1:45 م', [['لا', 'متوقف'], ['نعم', 'مفعّل']]],\n  ['watch_threshold', 'حد قائمة المتابعة (ملاحظات غير إيجابية)', 'number'],\n  ['idle_title', 'عنوان الشاشة حين لا يوجد نشاط', 'text'],\n  ['motivational_messages', 'الرسائل التحفيزية على الشاشات (سطر لكل رسالة)', 'area'],\n];\nfunction renderSettings(st) {\n  $('sBox').classList.remove('skeleton');\n  $('sBox').innerHTML = SET_LABELS.map(function (x) {\n    var k = x[0], v = st[k] == null ? '' : st[k], inp;\n    if (Array.isArray(x[2])) inp = '<select data-s=\"' + k + '\">' + x[2].map(function (o) { return '<option value=\"' + h(o[0]) + '\"' + (o[0] === v ? ' selected' : '') + '>' + h(o[1]) + '</option>'; }).join('') + '</select>';\n    else if (x[2] === 'area') inp = '<textarea data-s=\"' + k + '\">' + h(v) + '</textarea>';\n    else inp = '<input type=\"' + (x[2] === 'number' ? 'number' : 'text') + '\" data-s=\"' + k + '\" value=\"' + h(v) + '\"' + (k === 'notify_emails' ? ' dir=\"ltr\"' : '') + '>';\n    return '<label class=\"f\">' + h(x[1]) + '</label>' + inp;\n  }).join('') + '<p class=\"muted\">النطاق المسموح: <b dir=\"ltr\">' + h(st.allowed_domain) + '</b> (يُعدَّل من جدول البيانات فقط) · حصة البريد المتبقية اليوم: ' + (st.mail_quota == null ? '—' : st.mail_quota) + ' · الملخص اليومي: ' + (st.digest_active ? 'مفعّل' : 'متوقف') + '</p>' +\n    '<button class=\"btn\" onclick=\"saveSettings(this)\">حفظ الإعدادات</button>';\n}\nfunction saveSettings(btn) {\n  var a = {}; document.querySelectorAll('[data-s]').forEach(function (e) { a[e.getAttribute('data-s')] = e.value; });\n  busy(btn, call('saveSettings', a)).then(function (st) { toast('حُفظت الإعدادات'); renderSettings(st); }).catch(fail);\n}\n</script>\n</body>\n</html>\n\n",
  Display: "<!DOCTYPE html>\n<html lang=\"ar\" dir=\"rtl\">\n<head>\n  <base target=\"_top\">\n  <meta charset=\"utf-8\">\n  <?!= include('Styles') ?>\n  <style>\n    html, body { height: 100%; overflow: hidden; background: var(--navy); }\n    #screen { position: fixed; inset: 0; display: flex; flex-direction: column; background: #fff; }\n    .bar { background: var(--navy); color: #fff; display: flex; align-items: center; gap: 2vw; padding: 1.2vh 2.5vw; min-height: 11vh; }\n    .bar img { height: 8vh; background: #fff; border-radius: .6vh; padding: .3vh; }\n    .bar .cls { font-size: 4.2vh; font-weight: 800; }\n    .bar .sch { font-size: 2.2vh; opacity: .85; }\n    .bar .clock { margin-inline-start: auto; text-align: left; }\n    .bar .clock b { font-size: 5vh; display: block; line-height: 1; }\n    .bar .clock span { font-size: 2.2vh; opacity: .85; }\n    .stage { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 3vh 5vw; text-align: center; overflow: hidden; }\n    .type { color: var(--red); font-weight: 800; font-size: 3vh; letter-spacing: .02em; }\n    .title { font-size: 6vh; font-weight: 800; margin: 1vh 0 2vh; line-height: 1.3; }\n    .body { font-size: 4.4vh; line-height: 1.55; max-width: 85vw; white-space: pre-wrap; }\n    .opts { display: grid; grid-template-columns: repeat(2, minmax(30vw, 1fr)); gap: 2vh 2vw; margin-top: 4vh; width: 80vw; }\n    .opt { font-size: 4vh; font-weight: 700; padding: 2.6vh 2vw; border-radius: 1.6vh; border: .4vh solid var(--navy); background: #fff; color: var(--navy); cursor: pointer; }\n    .opt.chosen { background: var(--navy); color: #fff; }\n    .opt.right { background: var(--green); border-color: var(--green); color: #fff; }\n    .opt.wrong { background: var(--red); border-color: var(--red); color: #fff; }\n    .big { font-size: 4vh; padding: 2vh 5vw; border-radius: 1.6vh; }\n    .timer { font-size: 12vh; font-weight: 800; font-variant-numeric: tabular-nums; line-height: 1; margin-top: 3vh; }\n    .timer.low { color: var(--red); }\n    .foot { display: flex; align-items: center; gap: 2vw; padding: 1.2vh 2.5vw; background: var(--soft); font-size: 2.6vh; min-height: 7vh; }\n    .foot .msg { flex: 1; text-align: center; font-weight: 700; }\n    .ann { background: var(--red); color: #fff; font-size: 4vh; font-weight: 800; padding: 2vh 3vw; text-align: center; }\n    .idle .now { font-size: 4vh; color: var(--muted); }\n    .idle .subj { font-size: 9vh; font-weight: 800; margin: 1vh 0; }\n    .idle .next { font-size: 3.4vh; color: var(--muted); }\n    .conn { position: fixed; top: 1.5vh; left: 1.5vw; font-size: 2vh; padding: .5vh 1.2vw; border-radius: 999px; background: var(--red); color: #fff; font-weight: 700; z-index: 5; }\n    .fsbtn { position: fixed; bottom: 9vh; left: 1.5vw; opacity: .35; font-size: 1.8vh; }\n    .result { font-size: 5vh; font-weight: 800; margin-top: 3vh; }\n    .taps { display: flex; gap: 3vw; margin-top: 4vh; }\n    .taps button { font-size: 4vh; padding: 3vh 3vw; border-radius: 2vh; border: 0; color: #fff; cursor: pointer; min-width: 22vw; font-weight: 800; }\n    .counts { margin-top: 3vh; font-size: 3.4vh; }\n    .error { color: var(--red); font-size: 3.4vh; }\n  </style>\n</head>\n<body>\n<div id=\"screen\">\n  <div class=\"bar\"><img id=\"logo\" class=\"hidden\" alt=\"شعار المدرسة\"><div><div class=\"cls\" id=\"cls\">شاشة الفصل</div><div class=\"sch\" id=\"sch\"></div></div>\n    <div class=\"clock\"><b id=\"clock\">--:--</b><span id=\"date\"></span></div></div>\n  <div id=\"ann\"></div>\n  <div class=\"stage\" id=\"stage\"><div class=\"title\">جارٍ الاتصال…</div></div>\n  <div class=\"foot\"><span id=\"period\"></span><span class=\"msg\" id=\"msg\"></span></div>\n</div>\n<div class=\"conn hidden\" id=\"conn\">انقطع الاتصال، جارٍ إعادة المحاولة…</div>\n<button class=\"btn ghost fsbtn\" onclick=\"fs()\">ملء الشاشة</button>\n\n<script>\nvar CLASS_ID = <?!= JSON.stringify(classId) ?>, KEY = <?!= JSON.stringify(key) ?>;\nvar REVOKED = false, ST = null, VER = '', DAY = '', OFFSET = 0, FAILS = 0, ACKED = {}, MSG_I = 0, RENDER_KEY = '', REVEAL = {}, COMPLETING = {};\nvar STORE = 'iman_display_' + CLASS_ID;\n\nfunction $(id) { return document.getElementById(id); }\nfunction h(s) { return String(s == null ? '' : s).replace(/[&<>\"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '\"': '&quot;', \"'\": '&#39;' }[c]; }); }\nfunction now() { return Date.now() + OFFSET; }\nfunction fs() { var e = document.documentElement; if (e.requestFullscreen) e.requestFullscreen(); }\n\nfunction dapi(op, args) {\n  return new Promise(function (res, rej) {\n    google.script.run.withSuccessHandler(function (r) { if (r && r.ok) { if (r.now) OFFSET = r.now - Date.now(); res(r); } else rej(new Error(r ? r.error : 'خطأ')); })\n      .withFailureHandler(rej).displayApi(op, CLASS_ID, KEY, args || {});\n  });\n}\n\n/* الاستطلاع كل 4 ثوانٍ؛ عند الانقطاع يبقى آخر نشاط معروضًا ويُعاد الاتصال تلقائيًا */\nfunction poll() {\n  dapi('poll', { ver: VER, day: DAY }).then(function (r) {\n    FAILS = 0; $('conn').classList.add('hidden');\n    if (!r.same) {\n      ST = r.state; VER = r.ver; DAY = r.day;\n      try { localStorage.setItem(STORE, JSON.stringify({ st: ST, ver: VER, day: DAY })); } catch (e) {}\n      render();\n      var s = ST.session;\n      if (s && !ACKED[s.id] && (s.status === 'sent')) { ACKED[s.id] = 1; dapi('ack', { session_id: s.id }).catch(function () { ACKED[s.id] = 0; }); }\n    }\n  }).catch(function (e) {\n    FAILS++;\n    if (/غير صالح|أُبطل/.test(String(e && e.message))) {\n      // رابط مُبطل: تُمسح الحالة المحفوظة ويتوقف الاستطلاع نهائيًا\n      REVOKED = true; ST = null; try { localStorage.removeItem(STORE); } catch (x) {}\n      $('stage').innerHTML = '<div class=\"error\">' + h(e.message) + '</div>'; return;\n    }\n    if (FAILS >= 2) $('conn').classList.remove('hidden');\n  }).then(function () { if (!REVOKED) setTimeout(poll, FAILS ? Math.min(30000, 4000 * FAILS) : 4000); });\n}\n\nfunction tick() {\n  var d = new Date(now());\n  $('clock').textContent = d.toLocaleTimeString('ar-BH-u-nu-latn', { hour: '2-digit', minute: '2-digit', hour12: true, timeZone: 'Asia/Bahrain' });\n  $('date').textContent = d.toLocaleDateString('ar-BH-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Bahrain' });\n  if (!ST) return;\n  var s = ST.session;\n  if (s && s.status === 'started' && s.ends_at) {\n    var left = Math.max(0, Math.round((new Date(s.ends_at).getTime() - now()) / 1000));\n    var t = $('tm'); if (t) { t.textContent = Math.floor(left / 60) + ':' + ('0' + left % 60).slice(-2); t.className = 'timer' + (left <= 10 ? ' low' : ''); }\n    if (left === 0 && !COMPLETING[s.id]) { COMPLETING[s.id] = 1; dapi('complete', { session_id: s.id }).then(function () { VER = ''; poll1(); }).catch(function () { COMPLETING[s.id] = 0; }); }\n  }\n  var key = renderKey(); if (key !== RENDER_KEY) render();\n}\nfunction poll1() { dapi('poll', { ver: '', day: '' }).then(function (r) { ST = r.state; VER = r.ver; DAY = r.day; render(); }).catch(function () {}); }\n\n/* الحصة الحالية من جدول اليوم وأوقات الحصص (بتوقيت البحرين) */\nfunction bhHM() { return new Date(now()).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Bahrain' }); }\nfunction currentPeriod() {\n  if (!ST) return null; var hm = bhHM(); var ps = ST.periods || [];\n  for (var i = 0; i < ps.length; i++) if (hm >= ps[i].start && hm < ps[i].end) return ps[i];\n  return null;\n}\nfunction nextPeriod() { var hm = bhHM(); var ps = ST.periods || []; for (var i = 0; i < ps.length; i++) if (ps[i].start > hm) return ps[i]; return null; }\nfunction subjectOf(p) { if (!p) return ''; var s = (ST.schedule || []).filter(function (x) { return x.period === p.period; })[0]; return s ? s.subject : ''; }\nfunction renderKey() { var p = currentPeriod(); var n = nextPeriod(); return VER + '|' + (p ? p.period : '-') + '|' + (n ? n.period : '-') + '|' + Math.floor(now() / 20000); }\n\nfunction render() {\n  if (!ST) return;\n  RENDER_KEY = renderKey();\n  $('cls').textContent = ST.class_name; $('sch').textContent = ST.school_name;\n  if (ST.logo) { $('logo').src = ST.logo; $('logo').classList.remove('hidden'); }\n  $('ann').innerHTML = (ST.announcements || []).map(function (a) { return '<div class=\"ann\">' + h(a.text) + '</div>'; }).join('');\n  var p = currentPeriod();\n  $('period').textContent = p ? 'الحصة ' + p.period + ' · ' + subjectOf(p) + ' · حتى ' + p.end : '';\n  var msgs = ST.messages || []; $('msg').textContent = msgs.length ? msgs[Math.floor(now() / 20000) % msgs.length] : '';\n  var s = ST.session;\n  if (!s) return idle(p);\n  var html = '<div class=\"type\">' + h(s.type_ar) + '</div>' + (s.title ? '<div class=\"title\">' + h(s.title) + '</div>' : '') + (s.body ? '<div class=\"body\">' + h(s.body) + '</div>' : '');\n  var waiting = s.status === 'sent' || s.status === 'received';\n  if (waiting && s.type !== 'message') {\n    html += '<button class=\"btn big\" style=\"margin-top:4vh\" onclick=\"startNow()\">ابدأ النشاط</button>';\n  } else if (s.type === 'mcq' || s.type === 'true_false') {\n    var res = s.result;\n    html += '<div class=\"opts\">' + s.options.map(function (o, i) {\n      var cls = 'opt';\n      if (res && res.choice === i) cls += s.correct === null ? ' chosen' : (i === s.correct ? ' right' : ' wrong');\n      else if (res && s.correct === i) cls += ' right';\n      return '<button class=\"' + cls + '\"' + (res || s.status !== 'started' ? ' disabled' : ' onclick=\"answer(' + i + ')\"') + '>' + h(o) + '</button>';\n    }).join('') + '</div>';\n    if (res && s.correct !== null) html += '<div class=\"result\" style=\"color:' + (res.correct ? 'var(--green)' : 'var(--red)') + '\">' + (res.correct ? 'إجابة صحيحة، أحسنتم' : 'لنراجع الإجابة معًا') + '</div>';\n  } else if (s.type === 'exit_ticket') {\n    if (s.status === 'started') html += '<div class=\"taps\"><button style=\"background:var(--green)\" onclick=\"tap(\\'high\\')\">فهمت</button><button style=\"background:var(--navy)\" onclick=\"tap(\\'mid\\')\">بحاجة توضيح</button><button style=\"background:var(--red)\" onclick=\"tap(\\'low\\')\">لم أفهم</button></div>';\n    if (s.result && s.show_results) html += '<div class=\"counts\">فهمت ' + (s.result.high || 0) + ' · بحاجة توضيح ' + (s.result.mid || 0) + ' · لم أفهم ' + (s.result.low || 0) + '</div>';\n    html += '<div id=\"tapok\" class=\"counts\"></div>';\n  }\n  if ((s.type === 'opening_question' || s.type === 'exit_ticket') && s.has_answer) {\n    html += s.answer ? '<div class=\"body\" style=\"margin-top:3vh;color:var(--green)\"><b>الإجابة النموذجية:</b> ' + h(s.answer) + '</div>' : '';\n  }\n  if (s.status === 'started' && s.ends_at) html += '<div class=\"timer\" id=\"tm\"></div>';\n  if (s.status === 'started' && s.type !== 'message') html += '<button class=\"btn ghost\" style=\"margin-top:2vh\" onclick=\"finish()\">إنهاء النشاط</button>';\n  if (s.status === 'completed') html += '<div class=\"muted\" style=\"font-size:2.6vh;margin-top:2vh\">انتهى النشاط</div>';\n  $('stage').innerHTML = html;\n  tick();\n}\nfunction idle(p) {\n  var n = nextPeriod();\n  $('stage').innerHTML = '<div class=\"idle\">' + (p ? '<div class=\"now\">الحصة ' + p.period + '</div><div class=\"subj\">' + h(subjectOf(p) || ST.idle_title) + '</div>' : '<div class=\"subj\" style=\"font-size:7vh\">' + h(ST.idle_title) + '</div>') +\n    (n ? '<div class=\"next\">التالية: الحصة ' + n.period + ' · ' + h(subjectOf(n)) + ' · ' + n.start + '</div>' : '') + '</div>';\n}\nfunction startNow() { var s = ST.session; dapi('start', { session_id: s.id }).then(function () { VER = ''; poll1(); }).catch(showErr); }\nfunction answer(i) {\n  var s = ST.session; var btns = document.querySelectorAll('.opt'); btns.forEach(function (b) { b.disabled = true; }); btns[i].classList.add('chosen');\n  dapi('answer', { session_id: s.id, choice: i }).then(function () { poll1(); }).catch(function (e) { showErr(e); btns.forEach(function (b) { b.disabled = false; }); });\n}\nfunction tap(level) {\n  var s = ST.session; var id = Date.now().toString(36) + Math.random().toString(36).slice(2, 7);\n  var ok = $('tapok'); if (ok) ok.textContent = 'شكرًا، سُجّل اختيارك';\n  dapi('tap', { session_id: s.id, level: level, tap_id: id }).catch(showErr);\n  setTimeout(function () { if ($('tapok')) $('tapok').textContent = ''; }, 1500);\n}\nfunction finish() { var s = ST.session; dapi('complete', { session_id: s.id }).then(function () { VER = ''; poll1(); }).catch(showErr); }\nfunction showErr(e) { var d = document.createElement('div'); d.className = 'toast err'; d.textContent = e && e.message ? e.message : String(e); document.body.appendChild(d); setTimeout(function () { d.remove(); }, 4000); }\n\n/* استعادة آخر حالة محفوظة فورًا عند تحديث الصفحة، ثم مزامنتها من الخادم */\ntry { var saved = JSON.parse(localStorage.getItem(STORE) || 'null'); if (saved && saved.st) { ST = saved.st; render(); } } catch (e) {}\nsetInterval(tick, 1000); tick(); poll();\n</script>\n</body>\n</html>\n",
  Styles: "<link rel=\"preconnect\" href=\"https://fonts.googleapis.com\">\n<link href=\"https://fonts.googleapis.com/css2?family=Almarai:wght@400;700;800&display=swap\" rel=\"stylesheet\">\n<style>\n  :root { --navy: #0B1F4D; --navy2: #16306b; --red: #C62828; --white: #fff; --bg: #F4F6FA; --line: #DDE3EE; --muted: #5B6680; --green: #2E7D32; --soft: #EAF0FA; }\n  * { box-sizing: border-box; }\n  html, body { margin: 0; padding: 0; }\n  body { font-family: 'Almarai', Tahoma, Arial, sans-serif; direction: rtl; background: var(--bg); color: var(--navy); font-size: 15px; line-height: 1.6; }\n  button, input, select, textarea { font-family: inherit; font-size: inherit; color: inherit; }\n  a { color: var(--navy2); }\n  .hidden { display: none !important; }\n  .btn { background: var(--navy); color: #fff; border: 0; border-radius: 8px; padding: 9px 16px; cursor: pointer; font-weight: 700; }\n  .btn:hover { background: var(--navy2); }\n  .btn.red { background: var(--red); }\n  .btn.ghost { background: #fff; color: var(--navy); border: 1px solid var(--line); }\n  .btn.sm { padding: 5px 10px; font-size: 13px; }\n  .btn:disabled { opacity: .5; cursor: default; }\n  input[type=text], input[type=date], input[type=number], input[type=url], select, textarea { border: 1px solid var(--line); border-radius: 8px; padding: 8px 10px; background: #fff; width: 100%; }\n  textarea { min-height: 70px; resize: vertical; }\n  label.f { display: block; margin: 10px 0 4px; font-weight: 700; font-size: 14px; }\n  .card { background: #fff; border: 1px solid var(--line); border-radius: 12px; padding: 16px; }\n  .grid { display: grid; gap: 14px; }\n  .g2 { grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); }\n  .g4 { grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); }\n  .row { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }\n  .muted { color: var(--muted); font-size: 13px; }\n  .pill { display: inline-block; border-radius: 999px; padding: 2px 10px; font-size: 12px; font-weight: 700; background: var(--soft); color: var(--navy); }\n  .pill.positive { background: #E6F2E7; color: var(--green); }\n  .pill.followup { background: var(--soft); color: var(--navy); }\n  .pill.urgent, .pill.red { background: #FBE9E9; color: var(--red); }\n  .pill.ok { background: #E6F2E7; color: var(--green); }\n  .dot { width: 10px; height: 10px; border-radius: 50%; display: inline-block; background: #B9C2D3; }\n  .dot.on { background: var(--green); }\n  .dot.off { background: var(--red); }\n  table { width: 100%; border-collapse: collapse; background: #fff; }\n  th, td { text-align: right; padding: 8px 10px; border-bottom: 1px solid var(--line); vertical-align: top; }\n  th { background: var(--soft); font-size: 13px; }\n  tr.click { cursor: pointer; }\n  tr.click:hover td { background: #F8FAFE; }\n  .kpi { background: #fff; border: 1px solid var(--line); border-radius: 12px; padding: 12px 14px; }\n  .kpi b { display: block; font-size: 28px; line-height: 1.2; }\n  .kpi.alert b { color: var(--red); }\n  .toast { position: fixed; bottom: 20px; left: 50%; transform: translateX(-50%); background: var(--navy); color: #fff; padding: 10px 20px; border-radius: 8px; z-index: 99; box-shadow: 0 4px 14px rgba(0,0,0,.2); }\n  .toast.err { background: var(--red); }\n  .modal-bg { position: fixed; inset: 0; background: rgba(11,31,77,.45); z-index: 50; display: flex; align-items: flex-start; justify-content: center; overflow: auto; padding: 30px 10px; }\n  .modal { background: #fff; border-radius: 14px; width: min(760px, 100%); padding: 20px; }\n  .seg { display: inline-flex; border: 1px solid var(--line); border-radius: 8px; overflow: hidden; }\n  .seg button { border: 0; background: #fff; padding: 6px 12px; cursor: pointer; border-inline-start: 1px solid var(--line); }\n  .seg button:first-child { border-inline-start: 0; }\n  .seg button.on { background: var(--navy); color: #fff; }\n  .seg button.on.absent { background: var(--red); }\n  .chips { display: flex; flex-wrap: wrap; gap: 8px; }\n  .chip { border: 1px solid var(--line); background: #fff; border-radius: 999px; padding: 6px 14px; cursor: pointer; }\n  .chip.on { background: var(--navy); color: #fff; border-color: var(--navy); }\n  .chip.positive.on { background: var(--green); border-color: var(--green); }\n  .chip.urgent.on { background: var(--red); border-color: var(--red); }\n  .steps { display: flex; gap: 4px; font-size: 12px; }\n  .steps span { flex: 1; text-align: center; padding: 3px 0; border-radius: 4px; background: #EEF1F6; color: var(--muted); }\n  .steps span.done { background: var(--navy); color: #fff; }\n  h1, h2, h3 { margin: 0 0 10px; }\n  h2 { font-size: 20px; }\n  h3 { font-size: 16px; }\n\n  button.kpi { font: inherit; color: inherit; text-align: right; cursor: pointer; width: 100%; transition: border-color .15s, box-shadow .15s; }\n  button.kpi:hover, button.kpi:focus-visible { border-color: var(--navy); box-shadow: 0 2px 8px rgba(11,31,77,.12); outline: none; }\n  .kpi .lbl { display: block; font-weight: 700; }\n  .kpi .muted { display: block; margin-top: 4px; line-height: 1.5; }\n  .empty { text-align: center; color: var(--muted); padding: 28px 12px; }\n  .empty::before { content: ''; display: block; width: 44px; height: 44px; margin: 0 auto 10px; border-radius: 50%; background: var(--soft); border: 2px dashed var(--line); }\n  .skeleton { color: var(--muted); animation: pulse 1.2s ease-in-out infinite; }\n  @keyframes pulse { 50% { opacity: .45; } }\n  button[disabled], .btn[disabled] { opacity: .6; cursor: wait; }\n  /* الهاتف واللوح الصغير */\n  @media (max-width: 640px) {\n    body { font-size: 15px; }\n    .g2 { grid-template-columns: 1fr; }\n    .g4 { grid-template-columns: repeat(2, 1fr); }\n    .card { padding: 12px; border-radius: 10px; }\n    table { display: block; overflow-x: auto; white-space: normal; }\n    th, td { padding: 7px 6px; }\n    .btn { padding: 11px 16px; } /* هدف لمس أكبر */\n    .seg button { padding: 9px 10px; }\n    .modal-bg { padding: 0; }\n    .modal { border-radius: 0; min-height: 100%; }\n    .kpi b { font-size: 24px; }\n  }\n</style>\n"
};

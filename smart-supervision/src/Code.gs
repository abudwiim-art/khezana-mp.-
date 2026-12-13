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

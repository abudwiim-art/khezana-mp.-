/**
 * مركز الإشراف الصفي الذكي | مدارس الإيمان – قسم البنين
 * النسخة التجريبية المجانية على Google Apps Script (فصل دراسي واحد).
 * نقطة الدخول، الصلاحيات، الوارد، البريد، وسجل الاطلاع.
 */

function doGet(e) {
  var p = (e && e.parameter) || {};
  if (p.page === 'display') {
    var t = HtmlService.createTemplate(page_('Display'));
    t.classId = clean_(p.c, 20); t.key = clean_(p.k, 80);
    return t.evaluate().setTitle('شاشة الفصل | مدارس الإيمان')
      .addMetaTag('viewport', 'width=device-width, initial-scale=1').setXFrameOptionsMode(HtmlService.XFrameOptionsMode.DEFAULT);
  }
  var t2 = HtmlService.createTemplate(page_('App'));
  t2.route = clean_(p.r, 30); t2.refId = clean_(p.id, 60); t2.userKey = clean_(p.u, 80);
  return t2.evaluate().setTitle(setting_('app_name', 'مركز الإشراف الصفي الذكي') + ' | مدارس الإيمان')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/** قيم الرابط تُحقن في الصفحة، فلا يُقبل منها إلا الحروف اللاتينية والأرقام و - _ */
function clean_(v, max) { return String(v || '').replace(/[^\w-]/g, '').slice(0, max); }

function include(name) { return page_(name); }
/** الصفحات مقسمة على عدة أجزاء؛ تُجمع هنا بالترتيب */
function page_(name) { var out = ''; for (var i = 0; HTML_PARTS[name + '_' + i] !== undefined; i++) out += HTML_PARTS[name + '_' + i]; return out; }
var HTML_PARTS = HTML_PARTS || {};

/* ===== الهوية والصلاحيات ===== */

/**
 * المستخدم الحالي ودوره من ورقة «المستخدمون». طريقتان:
 * - حساب Google (حين يُنشر من حساب المدرسة): Google تكشف بريد الزائر من النطاق نفسه.
 * - رابط دخول شخصي (حين يُنشر من حساب Gmail): مفتاح سري خاص بكل مستخدم في رابطه.
 */
function caller_(key) {
  var active = function (x) { return !/^(لا|no|false|0)$/i.test(x.active); };
  var email = String(Session.getActiveUser().getEmail() || '').toLowerCase();
  var domain = String(setting_('allowed_domain', '')).toLowerCase();
  var u = null;
  if (email && (!domain || email.split('@')[1] === domain)) u = rows_('users').filter(function (x) { return x.email.toLowerCase() === email && active(x); })[0] || null;
  key = String(key || '').replace(/[^\w-]/g, '');
  if (!u && key.length >= 24) u = rows_('users').filter(function (x) { return x.login_key && x.login_key === key && active(x); })[0] || null;
  if (!u) return { email: email, role: null };
  email = u.email.toLowerCase();
  var role = { 'مشرف': 'supervisor', 'مدير': 'admin', 'معلم': 'teacher' }[u.role] || u.role;
  if (['supervisor', 'admin', 'teacher'].indexOf(role) < 0) return { email: email, role: null };
  var cls = String(u.classes || '').split(/[,،\s]+/).filter(String);
  return { email: email, name: u.name || email, role: role, classes: cls };
}
function isAdmin_(c) { return c.role === 'supervisor' || c.role === 'admin'; }
function canClass_(c, classId) {
  if (!c.role) return false;
  if (isAdmin_(c)) return true;
  return c.classes.indexOf('*') > -1 || c.classes.indexOf(classId) > -1;
}
function myClasses_(c) { return classes_().filter(function (x) { return canClass_(c, x.id); }); }

/* ===== البوابة الموحدة لكل طلبات الموظفين ===== */
var OPS = {
  boot: function (c) { return boot_(c); },
  students: function (c, a) { return studentsOf_(c, a); },
  recordBehavior: function (c, a) { return recordBehavior_(c, a); },
  listBehavior: function (c, a) { return listBehavior_(c, a); },
  getBehavior: function (c, a) { return getBehavior_(c, a); },
  updateBehavior: function (c, a) { return updateBehavior_(c, a); },
  correctBehavior: function (c, a) { return correctBehavior_(c, a); },
  answerClarification: function (c, a) { return answerClarification_(c, a); },
  behaviorSummary: function (c, a) { return behaviorSummary_(c, a); },
  getAttendance: function (c, a) { return getAttendance_(c, a); },
  saveAttendance: function (c, a) { return saveAttendance_(c, a); },
  attendanceSummary: function (c, a) { return attendanceSummary_(c, a); },
  submitPlan: function (c, a) { return submitPlan_(c, a); },
  listPlans: function (c, a) { return listPlans_(c, a); },
  reviewPlan: function (c, a) { return reviewPlan_(c, a); },
  sendActivity: function (c, a) { return sendActivity_(c, a); },
  controlSession: function (c, a) { return controlSession_(c, a); },
  sendAnnouncement: function (c, a) { return sendAnnouncement_(c, a); },
  overview: function (c) { return overview_(c); },
  inbox: function (c, a) { return inbox_(c, a); },
  markRead: function (c, a) { return markRead_(c, a); },
  displayLinks: function (c) { return displayLinks_(c); },
  newDisplayKey: function (c, a) { return newDisplayKey_(c, a); },
};

/** تُستدعى من المتصفح: google.script.run.api(op, args, key) */
function api(op, args, key) {
  var c = caller_(key);
  if (!c.role) {
    if (setting_('auth_mode', 'google') === 'link') return { ok: false, error: 'افتح رابط الدخول الخاص بك الذي وصلك بالبريد، أو اطلبه من مدير النظام.' };
    return { ok: false, error: c.email ? 'حسابك (' + c.email + ') غير مسجل في النظام. اطلب من المشرف إضافته.' : 'سجّل الدخول بحساب المدرسة.' };
  }
  if (!OPS.hasOwnProperty(op)) return { ok: false, error: 'عملية غير معروفة' };
  try {
    return { ok: true, data: OPS[op](c, args || {}) };
  } catch (err) {
    return { ok: false, error: String(err && err.message || err) };
  }
}

function boot_(c) {
  var cats = rows_('categories').filter(function (x) { return !/^(لا|no|false|0)$/i.test(x.active); })
    .sort(function (a, b) { return Number(a.sort) - Number(b.sort); })
    .map(function (x) { return { id: x.id, label: x.label, kind: x.kind }; });
  var cur = periodNow_();
  return {
    me: { email: c.email, name: c.name, role: c.role },
    app_name: setting_('app_name', 'مركز الإشراف الصفي الذكي'), school_name: setting_('school_name', 'مدارس الإيمان – قسم البنين'),
    classes: myClasses_(c).map(function (x) { return { id: x.id, name: x.name }; }),
    categories: cats, periods: periodsCfg_(), current_period: cur, today: today_(),
    subjects: uniqueSubjects_(), logo: logo_(),
    sheet_url: isAdmin_(c) ? ss_().getUrl() : null,
    staff: isAdmin_(c) ? rows_('users').filter(function (u) { return !/^(لا|no|false|0)$/i.test(u.active); }).map(function (u) { return { email: u.email, name: u.name }; }) : [],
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
  var list = rows_('students').filter(function (s) { return s.class_id === cid && !/^(لا|no|false|0)$/i.test(s.active); })
    .sort(function (x, y) { return (Number(x.roll) || 999) - (Number(y.roll) || 999) || (x.name < y.name ? -1 : 1); })
    .map(function (s) { return { id: s.id, name: s.name, roll: s.roll }; });
  audit_(c, 'view_students', cid, list.length + ' طالب');
  return list;
}
function studentMap_() { var m = {}; rows_('students').forEach(function (s) { m[s.id] = s; }); return m; }

/* ===== الوارد والإشعارات ===== */
function notify_(type, classId, title, body, ref) {
  append_('notifications', [{ id: uid_('n'), at: nowIso_(), type: type, class_id: classId || '', title: title, body: body || '', ref: ref || '', read: '' }]);
  CacheService.getScriptCache().remove('unread');
}

function inbox_(c, a) {
  if (!isAdmin_(c)) deny_();
  var from = isDate_(a.from) ? a.from : addDays_(today_(), -14);
  var list = rows_('notifications').filter(function (n) {
    if (n.at.slice(0, 10) < from) return false;
    if (a.class_id && n.class_id !== a.class_id) return false;
    if (a.type && n.type.indexOf(a.type) !== 0) return false;
    if (a.unread && n.read) return false;
    return true;
  }).sort(function (x, y) { return x.at < y.at ? 1 : -1; }).slice(0, 300);
  return list.map(function (n) { return { id: n.id, at: n.at, type: n.type, class_id: n.class_id, class_name: n.class_id ? className_(n.class_id) : '', title: n.title, body: n.body, ref: n.ref, read: !!n.read }; });
}
function markRead_(c, a) {
  if (!isAdmin_(c)) deny_();
  return withLock_(function () {
    var ids = a.all ? null : [].concat(a.ids || []);
    rows_('notifications').forEach(function (n) { if (!n.read && (!ids || ids.indexOf(n.id) > -1)) update_('notifications', n, { read: nowIso_() }); });
    CacheService.getScriptCache().remove('unread');
    return { ok: true };
  });
}
function unreadCount_() {
  var cache = CacheService.getScriptCache(); var v = cache.get('unread');
  if (v !== null) return Number(v);
  var n = rows_('notifications').filter(function (x) { return !x.read; }).length;
  cache.put('unread', String(n), 60);
  return n;
}

/* ===== البريد ===== */
function appUrl_() {
  var u = setting_('app_url', '');
  if (u) return u;
  try { return ScriptApp.getService().getUrl(); } catch (e) { return ''; }
}
function supervisorEmails_() { return settingList_('notify_emails'); }

function mail_(to, subject, lines, link) {
  if (!to || (Array.isArray(to) && !to.length)) return false;
  var url = appUrl_();
  var html = '<div dir="rtl" style="font-family:Tahoma,Arial;font-size:15px;line-height:1.8;color:#0B1F4D">' +
    lines.map(function (l) { return '<div>' + esc_(l) + '</div>'; }).join('') +
    (url && link ? '<p><a href="' + url + link + '" style="background:#0B1F4D;color:#fff;padding:8px 16px;border-radius:6px;text-decoration:none">فتح في المركز</a></p>' : '') +
    '<p style="color:#666;font-size:12px">' + esc_(setting_('school_name', 'مدارس الإيمان')) + ' · ' + esc_(setting_('app_name', 'مركز الإشراف الصفي الذكي')) + '</p></div>';
  try {
    MailApp.sendEmail({ to: [].concat(to).join(','), subject: subject, htmlBody: html, name: setting_('app_name', 'مركز الإشراف الصفي') });
    return true;
  } catch (e) {
    console.error('تعذر إرسال البريد: ' + e);
    return false;
  }
}
function esc_(s) { return String(s).replace(/[&<>"']/g, function (ch) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]; }); }

/** ملخص يومي للمشرف (يُفعَّل بمشغل زمني من قائمة «المركز») */
function dailyDigest() {
  DB_ = {}; SETTINGS_ = null;
  var t = today_();
  if (schoolDays_().indexOf(dow_(t)) < 0) return;
  var b = rows_('behavior').filter(function (r) { return r.date === t; });
  var open = rows_('behavior').filter(function (r) { return r.kind !== 'positive' && OPEN_STATUSES.indexOf(r.status) > -1; });
  var plans = rows_('plans').filter(function (p) { return p.created_at.slice(0, 10) === t || p.date === t; });
  var lines = ['ملخص اليوم ' + t,
    'السلوك المرصود اليوم: ' + b.length + ' (إيجابي ' + b.filter(function (r) { return r.kind === 'positive'; }).length + '، يحتاج متابعة ' + b.filter(function (r) { return r.kind === 'followup'; }).length + '، عاجل ' + b.filter(function (r) { return r.kind === 'urgent'; }).length + ')',
    'حالات مفتوحة إجمالًا: ' + open.length,
    'تحضير اليوم: ' + plans.length + ' (بانتظار المراجعة ' + plans.filter(function (p) { return p.status === 'sent'; }).length + ')'];
  classes_().forEach(function (c) {
    var n = b.filter(function (r) { return r.class_id === c.id; }).length;
    lines.push(c.name + ': ' + n + ' رصد');
  });
  mail_(supervisorEmails_(), 'ملخص اليوم | ' + setting_('app_name', 'مركز الإشراف'), lines, '?r=home');
}

/* ===== سجل الاطلاع والتعديل ===== */
function audit_(c, action, target, detail) {
  try {
    // appendRow ذرّي في Sheets، فيصلح خارج القفل للقراءات المتزامنة
    sheet_('audit').appendRow([nowIso_(), c.email || 'display', action, String(target || ''), String(detail || '')]);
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
      out = 'data:' + blob.getContentType() + ';base64,' + Utilities.base64Encode(blob.getBytes());
    } catch (e) { console.error('تعذر قراءة الشعار: ' + e); }
  }
  if (!out) { cache.put('logo', '-', 600); return null; }
  if (out.length <= 95000) cache.put('logo', out, 21600); // حد التخزين المؤقت 100KB
  return out;
}

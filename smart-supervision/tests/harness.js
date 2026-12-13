/**
 * أدوات الاختبار: تحميل التطبيق في المحاكاة، الإعداد، بيانات اصطناعية، ومشغّل اختبارات بسيط.
 * كل الأسماء والبريد هنا اصطناعية (example) ولا تمثل أشخاصًا حقيقيين.
 */
'use strict';
const { loadApp } = require('./gas-mock');

const USERS = {
  admin: 'admin@alimans.com',
  sup: 'supervisor.test@alimans.com',
  t1: 'teacher.a@alimans.com', // 11-a و 11-b
  t2: 'teacher.c@alimans.com', // 11-c فقط
  off: 'teacher.off@alimans.com', // موقوف
  stranger: 'not.registered@alimans.com',
  outside: 'someone@gmail.com',
};

function syntheticStudentsBook(env) {
  const b = env.ctx.SpreadsheetApp.create('قوائم اصطناعية');
  const sh = b.getSheets()[0];
  const rows = [['قائمة الصف الحادي عشر (اصطناعية)', '', ''], ['م', 'الشعبة', 'الاسم']];
  const sec = ['أ', 'ب', 'ج', 'د'];
  sec.forEach((s, i) => { for (let n = 1; n <= 6; n++) rows.push([String(n), '11 ' + s, 'طالب تجريبي ' + s + ' ' + n]); });
  rows.push(['9', 'غير معروفة', 'صف بلا شعبة']);
  sh.getRange(1, 1, rows.length, 3).setValues(rows);
  return b.getUrl();
}

function syntheticTimetableBook(env) {
  const b = env.ctx.SpreadsheetApp.create('جدول اصطناعي');
  const sh = b.insertSheet('بيانات');
  const rows = [['الشعبة', 'اليوم', 'الحصة', 'المادة (كما في الأصل)', 'المعلم', 'الرمز في الأصل', 'نوع الرمز', 'رقم المعلم في الأصل']];
  const secs = ['11 أ', '11 ب', '11 ج', '11 د'];
  const subs = ['مادة أ', 'مادة ب', 'مادة ج', 'مادة د', 'مادة هـ', 'مادة و', 'مادة ز'];
  secs.forEach((s, si) => ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس'].forEach((d, di) => {
    for (let p = 1; p <= 7; p++) {
      if (p === 3 && si === 0 && di === 0) rows.push([s, d, p, 'مرافقة', 'معلم مرافق', '11/A', 'بشرطة مائلة (11/X)', '']); // خانة مرافقة قبل العادية
      rows.push([s, d, p, subs[(p + si + di) % 7], 'معلم ' + ((p + si) % 5 + 1), '11A', 'عادي', '']);
    }
  }));
  rows.push(['10 أ', 'الأحد', 1, 'خارج الصف', 'x', '', '', '']);
  sh.getRange(1, 1, rows.length, 8).setValues(rows);
  return b.getUrl();
}

/** بيئة جاهزة: إعداد، مستخدمون، طلاب، جدول */
function ready(target, opts) {
  const env = loadApp(target || process.env.TARGET || 'src', opts);
  const g = env.ctx;
  env.state.user = USERS.admin;
  g.setup();
  const as = (who) => (op, args) => { env.state.user = USERS[who] || who; return g.api(op, args || {}); };
  env.as = as;
  const admin = as('admin');
  const must = (r) => { if (!r.ok) throw new Error(r.error); return r.data; };
  must(admin('saveSettings', { notify_emails: USERS.sup }));
  must(admin('saveUser', { email: USERS.sup, name: 'مشرف تجريبي', role: 'supervisor' }));
  must(admin('saveUser', { email: USERS.t1, name: 'معلم تجريبي أ', role: 'teacher', classes: ['11-a', '11-b'] }));
  must(admin('saveUser', { email: USERS.t2, name: 'معلم تجريبي ج', role: 'teacher', classes: ['11-c'] }));
  must(admin('saveUser', { email: USERS.off, name: 'معلم موقوف', role: 'teacher', classes: ['11-a'], active: false }));
  env.importRes = g.importStudents([syntheticStudentsBook(env)]);
  env.ttRes = g.importTimetable(syntheticTimetableBook(env));
  env.must = must;
  env.students = (cls) => must(as('sup')('students', { class_id: cls }));
  env.sheet = (name) => { g.resetCache_(); return g.rows_(name); };
  return env;
}

/* ===== مشغّل اختبارات ===== */
const results = [];
let current = '';
function group(name) { current = name; }
function test(name, fn) {
  try { fn(); results.push({ group: current, name, ok: true }); }
  catch (e) { results.push({ group: current, name, ok: false, err: e && e.message || String(e) }); }
}
function eq(a, b, msg) { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((msg || 'غير متساويين') + ': ' + JSON.stringify(a) + ' ≠ ' + JSON.stringify(b)); }
function ok(v, msg) { if (!v) throw new Error(msg || 'الشرط لم يتحقق'); }
function denied(r, msg) { if (r.ok) throw new Error((msg || 'كان يجب الرفض') + ' (نجح الطلب)'); }
function succeeded(r, msg) { if (!r.ok) throw new Error((msg || 'كان يجب النجاح') + ': ' + r.error); return r.data; }

module.exports = { ready, USERS, group, test, eq, ok, denied, succeeded, results, loadApp };

/** قاعدة البيانات: الإعداد، الاستيراد، التكرار، الأقفال، حماية الخلايا */
'use strict';
const { ready, group, test, eq, ok, denied, succeeded } = require('./harness');

module.exports = function (target) {
  const env = ready(target); const g = env.ctx;
  group('قاعدة البيانات');

  test('setup ينشئ 16 ورقة بالأسماء المعتمدة', () => {
    const names = g.SpreadsheetApp.getActiveSpreadsheet().getSheets().map((s) => s.getName());
    Object.keys(g.SHEET_NAMES).forEach((k) => ok(names.indexOf(g.SHEET_NAMES[k]) > -1, 'ناقصة: ' + g.SHEET_NAMES[k]));
    eq(Object.keys(g.SHEET_NAMES).length, 16);
  });
  test('setup قابل للتكرار دون تكرار البيانات', () => {
    const before = [env.sheet('classrooms').length, env.sheet('categories').length, env.sheet('periods').length, env.sheet('settings').length];
    g.setup();
    eq([env.sheet('classrooms').length, env.sheet('categories').length, env.sheet('periods').length, env.sheet('settings').length], before);
  });
  test('4 فصول و16 فئة و7 حصص بين 7:10 و13:30', () => {
    eq(env.sheet('classrooms').length, 4); eq(env.sheet('categories').length, 16);
    const p = env.sheet('periods'); eq(p.length, 7); eq(p[0].start, '07:10'); eq(p[6].end, '13:30');
  });
  test('setup لا يضيف بريد المشرف أو أي مستخدم غير مُتحقق منه', () => {
    const fresh = require('./gas-mock').loadApp(target); fresh.state.user = 'admin@alimans.com'; fresh.ctx.setup(); fresh.ctx.resetCache_();
    eq(fresh.ctx.rows_('users').length, 1);
  });
  test('استيراد الطلاب: 24 مضافًا وصف واحد مرفوض', () => { eq(env.importRes.added, 24); ok(env.importRes.skipped >= 1); });
  test('استيراد الطلاب لا يكرر عند الإعادة', () => {
    const urls = Object.values(env.state.books).filter((b) => b.name === 'قوائم اصطناعية').map((b) => b.api.getUrl());
    const r = g.importStudents(urls); eq(r.added, 0); eq(env.sheet('students').length, 24);
  });
  test('استيراد الجدول يرفض فصلًا خارج النطاق ويعيد الاستيراد بلا تكرار', () => {
    ok(env.ttRes.rejected >= 1);
    const n = env.sheet('timetable').length;
    const url = Object.values(env.state.books).find((b) => b.name === 'جدول اصطناعي').api.getUrl();
    g.importTimetable(url); eq(env.sheet('timetable').length, n);
  });
  test('الحصة المرافقة (11/X) لا تحل محل الحصة العادية', () => {
    const s = g.slot_('11-a', '2026-12-13', 3); ok(s && s.subject !== 'مرافقة', JSON.stringify(s));
  });
  test('المعرفات فريدة وكل سجل له وقت إنشاء ومسؤول', () => {
    const st = env.students('11-a')[0]; const cat = succeeded(env.as('t1')('boot')).categories.find((c) => c.kind === 'positive');
    for (let i = 0; i < 5; i++) succeeded(env.as('t1')('recordBehavior', { student_id: st.id, category_id: cat.id }));
    const b = env.sheet('behavior'); eq(new Set(b.map((r) => r.id)).size, b.length);
    ok(b.every((r) => r.created_at && r.recorded_by));
  });
  test('حماية من حقن الصيغ في الخلايا', () => {
    const st = env.students('11-b')[0]; const cat = succeeded(env.as('t1')('boot')).categories.find((c) => c.kind === 'followup');
    const id = succeeded(env.as('t1')('recordBehavior', { student_id: st.id, category_id: cat.id, description: '=IMPORTXML("http://x","//a")' })).id;
    eq(env.state.formulas, 0, 'صيغ نُفذت');
    eq(g.find_('behavior', 'id', id).description, '=IMPORTXML("http://x","//a")');
  });
  test('القفل المشغول يعيد رسالة عربية ولا يكتب', () => {
    const n = env.sheet('behavior').length; env.state.lockBusy = true;
    const st = env.students('11-a')[0]; const cat = env.sheet('categories').find((c) => c.kind === 'positive');
    const r = env.as('t1')('recordBehavior', { student_id: st.id, category_id: cat.id });
    env.state.lockBusy = false; denied(r); ok(/[؀-ۿ]/.test(r.error)); eq(env.sheet('behavior').length, n);
  });
  test('ترحيل رؤوس الأعمدة القديمة دون فقد البيانات', () => {
    const sh = g.sheet_('announcements'); const head = g.SCHEMA.announcements.slice();
    const old = ['text', 'id', 'targets', 'created_at', 'expires_at'];
    sh.getRange(1, 1, 1, head.length).clearContent(); sh.getRange(1, 1, 2, old.length).setValues([old, ['نص قديم', 'm_old', '11-a', '2026-12-01T00:00:00Z', '2026-12-01T01:00:00Z']]);
    g.setup(); g.resetCache_(); const r = g.find_('announcements', 'id', 'm_old'); ok(r && r.text === 'نص قديم', JSON.stringify(r));
  });
};

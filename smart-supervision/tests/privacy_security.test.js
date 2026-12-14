/** الخصوصية والأمان */
'use strict';
const fs = require('fs'); const path = require('path');
const { ready, group, test, eq, ok, denied, succeeded } = require('./harness');
const SRC = path.join(__dirname, '..', 'src');
const allSrc = () => fs.readdirSync(SRC).map((f) => fs.readFileSync(path.join(SRC, f), 'utf8')).join('\n');

module.exports = function (target) {
  const env = ready(target); const g = env.ctx;
  const sup = env.as('sup'), t1 = env.as('t1'), admin = env.as('admin');
  group('الخصوصية والأمان');

  test('الاطلاع على قائمة الطلاب يُسجَّل', () => { env.students('11-a'); ok(env.sheet('audit').some((a) => a.action === 'view_students' || /student/.test(a.action))); });
  test('الاطلاع على سجلات السلوك والتعديل عليها يُسجَّل', () => {
    const st = env.students('11-a')[0]; const c = env.sheet('categories').find((x) => x.kind === 'followup');
    const id = succeeded(t1('recordBehavior', { student_id: st.id, category_id: c.id, description: 'وصف' })).id;
    succeeded(sup('getBehavior', { id })); succeeded(sup('updateBehavior', { id, priority: 'high' }));
    const acts = env.sheet('audit').map((a) => a.action);
    ['record_behavior', 'view_behavior_record', 'update_behavior'].forEach((a) => ok(acts.indexOf(a) > -1, a));
  });
  test('سجل الاطلاع لا يحفظ مفاتيح الشاشات', () => {
    succeeded(admin('displayLinks')); succeeded(admin('newDisplayKey', { class_id: '11-c' }));
    const audit = JSON.stringify(env.sheet('audit')); ['11-a', '11-b', '11-c', '11-d'].forEach((c) => ok(!audit.includes(g.displayKey_(c))));
  });
  test('خلايا سجل الاطلاع محمية من الصيغ', () => { g.audit_({ email: 'a@alimans.com' }, '=cmd', '+x', '@y'); eq(env.state.formulas, 0); });
  test('روابط الشاشات تستخدم رابط النشر العام فقط عند تفعيله صراحة', () => {
    succeeded(admin('saveSettings', { display_url: 'https://script.google.com/macros/s/PUBLIC/exec' }));
    ok(!succeeded(admin('displayLinks'))[0].url.includes('PUBLIC'));
  });
  test('رابط نشر خارجي غير script.google.com يُرفض', () => denied(admin('saveSettings', { display_url: 'https://evil.example/exec' })));
  test('أرشفة ثم حذف بيانات التجربة: يتطلب العبارة ويؤرشف قبل الحذف', () => {
    const n = env.sheet('behavior').length; ok(n > 0);
    let threw = false; try { g.resetTrialData('نعم'); } catch (e) { threw = true; } ok(threw); eq(env.sheet('behavior').length, n);
    const r = g.resetTrialData(g.RESET_PHRASE);
    const arch = Object.values(env.state.books).find((b) => b.api.getId() === r.archive_id);
    const sh = arch.sheets.find((s) => s.name === g.SHEET_NAMES.behavior); eq(sh.data.filter((x) => x.some(String)).length - 1, n);
    eq(env.sheet('behavior').length, 0); eq(env.sheet('students').length, 24, 'الطلاب لا يُحذفون'); ok(env.sheet('users').length >= 4, 'المستخدمون لا يُحذفون');
  });
  test('لا اتصال بخدمات خارجية أو ذكاء اصطناعي (لا UrlFetchApp)', () => ok(!/UrlFetchApp/.test(allSrc())));
  test('لا كاميرا ولا ميكروفون ولا مراقبة سطح المكتب', () => ok(!/getUserMedia|getDisplayMedia|mediaDevices/.test(allSrc())));
  test('لا تغيير لصلاحيات مشاركة الملفات', () => ok(!/addEditor|addViewer|setSharing|removeEditor/.test(allSrc())));
  test('لا حذف لملفات Drive', () => ok(!/setTrashed|\.trash\(|removeFile/.test(allSrc())));
  test('النشر داخل نطاق المدرسة وتنفيذ باسم الناشر', () => {
    const m = JSON.parse(fs.readFileSync(path.join(SRC, 'appsscript.json'), 'utf8'));
    eq([m.webapp.access, m.webapp.executeAs, m.timeZone], ['DOMAIN', 'USER_DEPLOYING', 'Asia/Bahrain']);
    ok(m.oauthScopes.indexOf('https://www.googleapis.com/auth/drive.readonly') > -1); ok(!m.oauthScopes.some((s) => /auth\/drive$/.test(s)));
  });
  test('الصفحات لا تُضمَّن في إطارات خارجية افتراضيًا', () => ok(!/ALLOWALL/.test(allSrc())));
  test('واجهة الإدارة تهرّب النصوص قبل إدراجها (h())', () => {
    const app = fs.readFileSync(path.join(SRC, 'App.html'), 'utf8');
    ok(/function h\(s\)/.test(app)); ok(!/innerHTML\s*=\s*[a-z]+\.(description|text|title|name)\b/.test(app));
  });
  test('مدخلات نصية خبيثة تُحفظ نصًا لا شيفرة', () => {
    const st = env.students('11-a')[0]; const c = env.sheet('categories').find((x) => x.kind === 'followup');
    const id = succeeded(t1('recordBehavior', { student_id: st.id, category_id: c.id, description: '<img src=x onerror=alert(1)>' })).id;
    eq(g.find_('behavior', 'id', id).description, '<img src=x onerror=alert(1)>'); // يُهرَّب عند العرض في الواجهة
  });
  test('أخطاء الخادم غير المتوقعة لا تكشف التفاصيل', () => {
    const r = sup('getBehavior', { id: { toString() { throw new Error('internal stack at Code.gs:12'); } } });
    denied(r); ok(!/Code\.gs|stack/.test(r.error));
  });
  test('قائمة الطلاب لا تُفرَّغ إلا بموافقة ثانية صريحة، وبعد أرشفتها', () => {
    const r = g.resetTrialData(g.RESET_PHRASE, { students: true });
    const arch = Object.values(env.state.books).find((b) => b.api.getId() === r.archive_id);
    ok(arch.sheets.some((s) => s.name === g.SHEET_NAMES.students)); eq(env.sheet('students').length, 0);
  });
};

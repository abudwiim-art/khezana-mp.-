/** الصلاحيات والهوية: كل طلب يُتحقق منه على الخادم */
'use strict';
const { ready, USERS, group, test, eq, ok, denied, succeeded } = require('./harness');

module.exports = function (target) {
  const env = ready(target); const g = env.ctx;
  const sup = env.as('sup'), t1 = env.as('t1'), t2 = env.as('t2'), admin = env.as('admin');
  group('الصلاحيات والهوية');

  test('رفض حساب خارج النطاق', () => denied(env.as('outside')('boot')));
  test('رفض حساب غير مسجل في النطاق', () => denied(env.as('stranger')('boot')));
  test('رفض حساب موقوف', () => denied(env.as('off')('boot')));
  test('رفض عند تعذر معرفة الهوية (بريد فارغ)', () => denied(env.as('')('boot')));
  test('الفشل مغلقًا إن كان النطاق المسموح فارغًا', () => {
    const row = g.find_('settings', 'key', 'allowed_domain'); g.update_('settings', row, { value: '' });
    const r = sup('boot'); g.update_('settings', g.find_('settings', 'key', 'allowed_domain'), { value: 'alimans.com' });
    denied(r);
  });
  test('عملية غير معروفة تُرفض', () => denied(sup('dropAll')));
  test('طلب ضخم (>30KB) يُرفض', () => denied(t1('recordBehavior', { description: 'x'.repeat(40000) })));

  test('المعلم يرى فصوله المسندة فقط', () => {
    const b = succeeded(t1('boot')); eq(b.classes.map((c) => c.id), ['11-a', '11-b']); eq(b.all_classes, []); eq(b.sheet_url, null);
  });
  const supOps = ['dashboard', 'updateBehavior', 'reviewPlan', 'attendanceSummary', 'behaviorSummary'];
  supOps.forEach((op) => test('المعلم ممنوع من ' + op, () => denied(t1(op, { id: 'x' }))));
  const admOps = ['listUsers', 'saveUser', 'getSettings', 'saveSettings', 'displayLinks', 'newDisplayKey'];
  admOps.forEach((op) => test('المشرف ممنوع من عملية مدير النظام ' + op, () => denied(sup(op, { class_id: '11-a' }))));
  test('المشرف يصل إلى لوحة القيادة', () => succeeded(sup('dashboard', {})));
  test('المشرف لا يرى رابط جدول البيانات', () => eq(succeeded(sup('boot')).sheet_url, null));

  test('منع الوصول بتغيير المعرّف: طلاب فصل غير مسند', () => denied(t2('students', { class_id: '11-a' })));
  test('منع رصد سلوك لطالب من فصل غير مسند', () => {
    const st = env.students('11-a')[0]; const cat = succeeded(t2('boot')).categories[0];
    denied(t2('recordBehavior', { student_id: st.id, category_id: cat.id, description: 'وصف موضوعي' }));
  });
  test('منع قراءة سجل سلوك رصده معلم آخر', () => {
    const st = env.students('11-a')[0]; const cat = succeeded(t1('boot')).categories.find((c) => c.kind === 'followup');
    const id = succeeded(t1('recordBehavior', { student_id: st.id, category_id: cat.id, description: 'تأخر عن بداية الحصة' })).id;
    denied(t2('getBehavior', { id }));
    denied(t2('listBehavior', { class_id: '11-a' }));
  });
  test('منع حضور فصل غير مسند', () => denied(t2('saveAttendance', { class_id: '11-a', period: 1, marks: {} })));
  test('منع إرسال نشاط لفصل غير مسند', () => denied(t2('sendActivity', { type: 'message', title: 'x', targets: ['11-a'] })));
  test('فصل غير موجود يُرفض', () => denied(sup('students', { class_id: '99-z' })));

  test('إضافة مستخدم خارج النطاق تُرفض', () => denied(admin('saveUser', { email: 'x@gmail.com', role: 'teacher', classes: ['11-a'] })));
  test('معلم بلا فصل يُرفض', () => denied(admin('saveUser', { email: 'n@alimans.com', role: 'teacher', classes: [] })));
  test('مدير النظام لا يزيل صلاحيته عن نفسه', () => denied(admin('saveUser', { email: USERS.admin, role: 'teacher', classes: ['11-a'] })));
  test('إيقاف حساب يمنعه فورًا', () => {
    succeeded(admin('saveUser', { email: USERS.t2, name: 'معلم تجريبي ج', role: 'teacher', classes: ['11-c'], active: false }));
    denied(t2('boot'));
    succeeded(admin('saveUser', { email: USERS.t2, name: 'معلم تجريبي ج', role: 'teacher', classes: ['11-c'], active: true }));
    succeeded(t2('boot'));
  });
  test('إعداد غير مدرج في القائمة البيضاء يُرفض (allowed_domain)', () => denied(admin('saveSettings', { allowed_domain: 'gmail.com' })));
  test('رسائل الرفض بالعربية ولا تكشف تفاصيل داخلية', () => {
    const r = env.as('outside')('boot'); ok(/[؀-ۿ]/.test(r.error)); ok(!/at |Error:|\.gs/.test(r.error));
  });
  test('محاولات الرفض تُسجَّل في سجل الاطلاع', () => ok(env.sheet('audit').some((a) => /denied|forbidden/.test(a.action))));
};

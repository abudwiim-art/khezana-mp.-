/** السلوك والمتابعة والإشعارات */
'use strict';
const { ready, USERS, group, test, eq, ok, denied, succeeded } = require('./harness');

module.exports = function (target) {
  const env = ready(target); const g = env.ctx;
  const sup = env.as('sup'), t1 = env.as('t1'), admin = env.as('admin');
  const cats = succeeded(t1('boot')).categories;
  const cat = (k) => cats.find((c) => c.kind === k);
  const st = env.students('11-a')[0];
  group('السلوك والمتابعة');

  test('16 فئة في 3 مجموعات (7 إيجابي، 5 متابعة، 4 عاجل)', () => {
    const n = (k) => cats.filter((c) => c.kind === k).length; eq([n('positive'), n('followup'), n('urgent')], [7, 5, 4]);
  });
  test('7 حالات معتمدة', () => eq(g.STATUSES.length, 7));
  test('الرصد غير الإيجابي يتطلب وصفًا موضوعيًا', () => denied(t1('recordBehavior', { student_id: st.id, category_id: cat('followup').id })));
  test('الإيجابي يُغلق تلقائيًا والعاجل أولويته عاجلة', () => {
    const a = succeeded(t1('recordBehavior', { student_id: st.id, category_id: cat('positive').id }));
    const b = succeeded(t1('recordBehavior', { student_id: st.id, category_id: cat('urgent').id, description: 'دفع زميله بقوة' }));
    eq(g.find_('behavior', 'id', a.id).status, 'closed'); eq(g.find_('behavior', 'id', b.id).priority, 'urgent'); eq(g.find_('behavior', 'id', b.id).status, 'new');
  });
  test('لا قرار عقابي آلي: الحالة تبقى «جديد» حتى يقرر المشرف', () => {
    const r = env.sheet('behavior').filter((x) => x.kind === 'urgent'); ok(r.every((x) => x.status === 'new' && !x.outcome));
  });
  test('إعادة الإرسال بنفس client_id لا تكرر السجل', () => {
    const a = { student_id: st.id, category_id: cat('positive').id, client_id: 'c-123' };
    const x = succeeded(t1('recordBehavior', a)); const y = succeeded(t1('recordBehavior', a)); eq(x.id, y.id); ok(y.duplicate);
  });
  test('تاريخ قادم يُرفض', () => denied(t1('recordBehavior', { student_id: st.id, category_id: cat('positive').id, date: '2026-12-20' })));
  test('حصة غير معتمدة تُرفض', () => denied(t1('recordBehavior', { student_id: st.id, category_id: cat('positive').id, period: 9 })));

  let id;
  test('فتح المشرف للسجل يجعله «تم الاطلاع» تلقائيًا', () => {
    id = succeeded(t1('recordBehavior', { student_id: st.id, category_id: cat('followup').id, description: 'لم يحضر الكتاب للمرة الثالثة' })).id;
    succeeded(sup('getBehavior', { id })); eq(g.find_('behavior', 'id', id).status, 'seen');
  });
  test('طلب الاستيضاح يتطلب نصًا', () => denied(sup('updateBehavior', { id, status: 'needs_clarification' })));
  test('طلب الاستيضاح يصل إلى إشعارات المعلم', () => {
    succeeded(sup('updateBehavior', { id, status: 'needs_clarification', note: 'هل تكرر في حصص أخرى؟' }));
    const n = succeeded(t1('inbox', {})); ok(n.some((x) => x.type === 'clarification_request' && x.ref === id));
  });
  test('ملاحظات المشرف الخاصة لا تظهر للمعلم', () => {
    succeeded(sup('updateBehavior', { id, supervisor_notes: 'ملاحظة خاصة سرية' }));
    const mine = succeeded(t1('getBehavior', { id }));
    ok(!('supervisor_notes' in mine.record)); ok(!JSON.stringify(mine).includes('ملاحظة خاصة سرية'));
    ok(!JSON.stringify(succeeded(t1('listBehavior', {}))).includes('ملاحظة خاصة سرية'));
    eq(succeeded(sup('getBehavior', { id })).record.supervisor_notes, 'ملاحظة خاصة سرية');
  });
  test('المعلم يصحح رصده قبل المعالجة مع سبب، ويُحفظ الأصل في السجل', () => {
    denied(t1('correctBehavior', { id, changes: { description: 'وصف أدق' } }));
    eq(succeeded(t1('correctBehavior', { id, reason: 'تدقيق الوصف', changes: { description: 'لم يحضر الكتاب (ثالث مرة هذا الأسبوع)' } })).changed, true);
    ok(env.sheet('behavior_log').some((l) => l.record_id === id && l.type === 'correction' && l.note.includes('لم يحضر الكتاب للمرة الثالثة')));
  });
  test('إجابة الاستيضاح تنقل الحالة إلى «قيد المعالجة» وتُشعر المشرف', () => {
    succeeded(t1('answerClarification', { id, answer: 'نعم في حصتين' }));
    eq(g.find_('behavior', 'id', id).status, 'in_progress');
    ok(succeeded(sup('inbox', {})).some((n) => n.type === 'behavior_clarified' && n.ref === id));
  });
  test('بعد بدء المعالجة يُمنع تصحيح المعلم', () => denied(t1('correctBehavior', { id, reason: 'تعديل', changes: { description: 'آخر' } })));
  test('إسناد المتابعة يتطلب مسؤولًا وموعدًا ويُشعر المسؤول', () => {
    denied(sup('updateBehavior', { id, owner_email: USERS.t1 }));
    succeeded(sup('updateBehavior', { id, owner_email: USERS.t1, review_date: '2026-12-17', note: 'تابع إحضار الكتاب' }));
    const r = g.find_('behavior', 'id', id); eq([r.owner_email, r.review_date], [USERS.t1, '2026-12-17']);
    ok(succeeded(t1('inbox', {})).some((n) => n.type === 'followup_assigned'));
  });
  test('لا إسناد لحساب موقوف', () => denied(sup('updateBehavior', { id, owner_email: USERS.off, review_date: '2026-12-18' })));
  test('الإغلاق يتطلب نتيجة مكتوبة ثم يُغلق مع مؤشر التحسن', () => {
    denied(sup('updateBehavior', { id, status: 'closed' }));
    succeeded(sup('updateBehavior', { id, status: 'closed', note: 'تحسن ملحوظ', outcome: 'التزم بإحضار الكتاب', improvement: g.IMPROVEMENT[0] }));
    eq(g.find_('behavior', 'id', id).status, 'closed');
  });
  test('سجل التتبع يحفظ كل الانتقالات', () => {
    const types = env.sheet('behavior_log').filter((l) => l.record_id === id).map((l) => l.type);
    ['created', 'status', 'supervisor_note', 'correction', 'clarification', 'followup_assigned'].forEach((t) => ok(types.indexOf(t) > -1, 'ناقص ' + t));
  });

  group('الإشعارات والبريد');
  test('منع تكرار الإشعار بنفس مفتاح الدمج', () => {
    const a = g.notify_({ type: 'x', title: 'a', dedupe: 'same-key' }); const b = g.notify_({ type: 'x', title: 'a', dedupe: 'same-key' });
    ok(a); eq(b, null);
  });
  test('البريد لا يتضمن اسم الطالب افتراضيًا', () => {
    env.state.outbox.length = 0;
    succeeded(t1('recordBehavior', { student_id: st.id, category_id: cat('urgent').id, description: 'تهديد لفظي' }));
    ok(env.state.outbox.length >= 1); ok(!JSON.stringify(env.state.outbox).includes(st.name));
  });
  test('سياسة البريد «العاجل فقط» لا ترسل للإيجابي', () => {
    succeeded(admin('saveSettings', { email_behavior: 'urgent' })); env.state.outbox.length = 0;
    succeeded(t1('recordBehavior', { student_id: st.id, category_id: cat('positive').id })); eq(env.state.outbox.length, 0);
    succeeded(t1('recordBehavior', { student_id: st.id, category_id: cat('urgent').id, description: 'شجار' })); eq(env.state.outbox.length, 1);
  });
  test('سياسة «بلا بريد» توقف البريد ويبقى الإشعار الداخلي', () => {
    succeeded(admin('saveSettings', { email_behavior: 'none' })); env.state.outbox.length = 0;
    const r = succeeded(t1('recordBehavior', { student_id: st.id, category_id: cat('urgent').id, description: 'شجار آخر' }));
    eq(env.state.outbox.length, 0); ok(env.sheet('notifications').some((n) => n.ref === r.id));
    succeeded(admin('saveSettings', { email_behavior: 'all' }));
  });
  test('فشل البريد لا يُفقد السجل ويُسجَّل الخطأ', () => {
    env.state.mailFail = true;
    const r = succeeded(t1('recordBehavior', { student_id: st.id, category_id: cat('urgent').id, description: 'حادثة' }));
    env.state.mailFail = false;
    ok(g.find_('behavior', 'id', r.id)); const n = env.sheet('notifications').find((x) => x.ref === r.id);
    eq(n.email_status, 'failed'); ok(n.email_error.length > 0);
    eq(succeeded(sup('inbox', {})).find((x) => x.ref === r.id).email_status, 'failed');
  });
  test('المعلم لا يرى حالة البريد ولا وارد المشرف', () => {
    const l = succeeded(t1('inbox', {})); ok(l.every((x) => !('email_status' in x))); ok(l.every((x) => x.type !== 'behavior_urgent'));
  });
  test('تعليم المقروء يخص صاحب الإشعار فقط', () => {
    const before = env.sheet('notifications').filter((n) => n.audience === 'sup' && !n.read).length; ok(before > 0);
    succeeded(t1('markRead', { all: true }));
    eq(env.sheet('notifications').filter((n) => n.audience === 'sup' && !n.read).length, before);
  });
  test('الملخص اليومي يُرسل مرة واحدة في اليوم', () => {
    env.state.outbox.length = 0; g.dailyDigest(); g.dailyDigest();
    eq(env.state.outbox.length, 1); ok(!JSON.stringify(env.state.outbox).includes(st.name));
  });
  test('تفعيل الملخص اليومي ينشئ مشغّلًا واحدًا قرابة 1:45 م', () => {
    succeeded(admin('saveSettings', { daily_digest: 'نعم' })); succeeded(admin('saveSettings', { daily_digest: 'نعم' }));
    const t = env.state.triggers.filter((x) => x.fn === 'dailyDigest'); eq(t.length, 1); eq([t[0].hour, t[0].minute], [13, 45]);
    succeeded(admin('saveSettings', { daily_digest: 'لا' })); eq(env.state.triggers.filter((x) => x.fn === 'dailyDigest').length, 0);
  });
};

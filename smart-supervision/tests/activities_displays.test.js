/** محرك الأنشطة وشاشات الفصول */
'use strict';
const { ready, group, test, eq, ok, denied, succeeded } = require('./harness');

module.exports = function (target) {
  const env = ready(target); const g = env.ctx;
  const sup = env.as('sup'), t1 = env.as('t1'), admin = env.as('admin');
  const key = (c) => g.displayKey_(c);
  const poll = (c, k, a) => g.displayApi('poll', c, k === undefined ? key(c) : k, a || {});
  const act = (op, c, a) => g.displayApi(op, c, key(c), a);
  group('الأنشطة');

  let sid;
  test('إرسال سؤال اختيار من متعدد إلى فصلين', () => {
    const r = succeeded(sup('sendActivity', { type: 'mcq', title: 'سؤال البداية', body: 'كم عدد أحكام النون الساكنة؟', options: ['2', '3', '4'], correct: 2, duration: 3, targets: ['11-a', '11-b'] }));
    eq(r.sessions.length, 2); sid = r.sessions[0];
    eq(g.find_('sessions', 'id', sid).status, 'sent');
  });
  test('الإجابة الصحيحة لا تصل إلى الشاشة قبل الإجابة', () => {
    const s = poll('11-a').state.session; eq(s.correct, null); eq(s.answer, ''); ok(!JSON.stringify(s).includes('"correct":2'));
  });
  test('دورة الحياة: أُرسل ← استُلم ← بدأ ← اكتمل', () => {
    act('ack', '11-a', { session_id: sid }); eq(g.find_('sessions', 'id', sid).status, 'received');
    act('start', '11-a', { session_id: sid }); const s = g.find_('sessions', 'id', sid); eq(s.status, 'started'); ok(s.ends_at);
    const r = act('answer', '11-a', { session_id: sid, choice: 2 }); ok(r.ok); eq(r.data.correct, true);
    eq(g.find_('sessions', 'id', sid).status, 'completed');
  });
  test('بعد الإجابة تظهر الصحيحة، والإجابة المكررة لا تغير النتيجة', () => {
    eq(poll('11-a').state.session.correct, 2);
    eq(act('answer', '11-a', { session_id: sid, choice: 0 }).data.choice, 2);
  });
  test('نتيجة النشاط تصل إلى الوارد مرة واحدة', () => eq(env.sheet('notifications').filter((n) => n.ref === sid).length, 1));
  test('إيقاف وإعادة تشغيل وتمديد', () => {
    const s2 = succeeded(sup('sendActivity', { type: 'true_false', title: 'صواب أم خطأ', correct: 0, duration: 2, autostart: true, targets: ['11-c'] })).sessions[0];
    const before = new Date(g.find_('sessions', 'id', s2).ends_at).getTime();
    succeeded(sup('controlSession', { class_id: '11-c', session_id: s2, action: 'extend', minutes: 2 }));
    eq(new Date(g.find_('sessions', 'id', s2).ends_at).getTime() - before, 120000);
    succeeded(sup('controlSession', { class_id: '11-c', session_id: s2, action: 'stop' })); eq(g.find_('sessions', 'id', s2).status, 'stopped');
    succeeded(sup('controlSession', { class_id: '11-c', session_id: s2, action: 'restart' }));
    ok(env.sheet('sessions').some((s) => s.class_id === '11-c' && s.status === 'sent'));
    succeeded(sup('controlSession', { class_id: '11-c', action: 'results', session_id: s2, show: true }));
  });
  test('التحكم بجلسة فصل آخر عبر تغيير المعرّف يُرفض', () => {
    const s3 = succeeded(sup('sendActivity', { type: 'message', title: 'أحسنتم', targets: ['11-d'] })).sessions[0];
    denied(t1('controlSession', { class_id: '11-a', session_id: s3, action: 'stop' }));
  });
  test('نشاط جديد يستبدل الجاري في الفصل نفسه', () => {
    const a = succeeded(sup('sendActivity', { type: 'opening_question', title: 'س1', targets: ['11-b'] }));
    succeeded(sup('sendActivity', { type: 'opening_question', title: 'س2', targets: ['11-b'] }));
    eq(g.find_('sessions', 'id', a.sessions[0]).status, 'replaced');
  });
  test('تذكرة الخروج: الضغطة المكررة بنفس المعرّف تُعد مرة', () => {
    const s = succeeded(sup('sendActivity', { type: 'exit_ticket', title: 'هل فهمت؟', autostart: true, targets: ['11-a'] })).sessions[0];
    act('tap', '11-a', { session_id: s, level: 'high', tap_id: 't1' }); act('tap', '11-a', { session_id: s, level: 'high', tap_id: 't1' });
    act('tap', '11-a', { session_id: s, level: 'low', tap_id: 't2' });
    eq(JSON.parse(g.find_('sessions', 'id', s).result), { high: 1, mid: 0, low: 1 });
  });
  test('خيارات ناقصة أو إجابة صحيحة خارج المدى تُرفض', () => {
    denied(sup('sendActivity', { type: 'mcq', title: 'x', options: ['a'], targets: ['11-a'] }));
    denied(sup('sendActivity', { type: 'mcq', title: 'x', options: ['a', 'b'], correct: 5, targets: ['11-a'] }));
    denied(sup('sendActivity', { type: 'virus', title: 'x', targets: ['11-a'] }));
  });

  group('الشاشات');
  test('مفتاح كل شاشة 32 حرفًا على الأقل ومختلف لكل فصل', () => {
    const ks = ['11-a', '11-b', '11-c', '11-d'].map(key); ok(ks.every((k) => k.length >= 32)); eq(new Set(ks).size, 4);
  });
  test('مفاتيح الشاشات لا تظهر في أي ورقة من أوراق الجدول', () => {
    const ks = ['11-a', '11-b', '11-c', '11-d'].map(key);
    const all = JSON.stringify(Object.values(env.state.books).map((b) => b.sheets.map((s) => s.data)));
    ks.forEach((k) => ok(!all.includes(k), 'المفتاح ظاهر في ورقة'));
  });
  test('مفتاح خاطئ أو مفتاح فصل آخر يُرفض', () => { ok(!poll('11-a', 'x'.repeat(40)).ok); ok(!poll('11-a', key('11-b')).ok); ok(!poll('11-a', '').ok); });
  test('حالة الشاشة خالية من بيانات الطلاب والحضور والسلوك والملاحظات', () => {
    const st = env.students('11-a')[0];
    succeeded(t1('recordBehavior', { student_id: st.id, category_id: env.sheet('categories').find((c) => c.kind === 'followup').id, description: 'وصف سري' }));
    const s = JSON.stringify(poll('11-a', undefined, {}).state);
    ok(!s.includes('طالب تجريبي')); ok(!s.includes('وصف سري')); ok(!/student|attendance|behavior|supervisor_notes|email/i.test(s), s.slice(0, 200));
  });
  test('الاستطلاع دون تغيير لا يقرأ جدول البيانات (اقتصاد الحصة)', () => {
    const p = poll('11-a', undefined, {}); g.resetCache_(); const r0 = env.state.reads;
    for (let i = 0; i < 20; i++) { g.resetCache_(); const q = poll('11-a', undefined, { ver: p.ver, day: p.day }); ok(q.same); }
    eq(env.state.reads - r0, 0, 'قراءات');
  });
  test('أي تغيير يرفع الإصدار فتجلب الشاشة الحالة الجديدة', () => {
    const p = poll('11-a', undefined, {}); env.state.now += 1000;
    succeeded(sup('sendAnnouncement', { targets: ['11-a'], text: 'اجتماع بعد الحصة', minutes: 5 }));
    const q = poll('11-a', undefined, { ver: p.ver, day: p.day }); ok(!q.same); ok(q.state.announcements.some((a) => a.text === 'اجتماع بعد الحصة'));
  });
  test('الإعلان ينتهي بعد مدته', () => {
    env.state.now += 6 * 60000; g.bump_('11-a');
    ok(!poll('11-a', undefined, {}).state.announcements.some((a) => a.text === 'اجتماع بعد الحصة'));
  });
  test('إبطال مفتاح الشاشة: القديم يُرفض فورًا والجديد يعمل', () => {
    const old = key('11-a'); ok(poll('11-a', old).ok);
    const links = succeeded(admin('newDisplayKey', { class_id: '11-a' }));
    ok(!poll('11-a', old).ok, 'القديم ما زال يعمل'); ok(poll('11-a').ok); ok(key('11-a') !== old);
    ok(links.find((l) => l.id === '11-a').url.includes(key('11-a')));
  });
  test('الشاشة المُبطلة لا تحجب الشاشة الجديدة مهما كررت المحاولة', () => {
    const old = 'y'.repeat(40); for (let i = 0; i < 60; i++) poll('11-b', old);
    ok(!poll('11-b', old).ok); ok(poll('11-b').ok, 'حُجبت الشاشة الصحيحة');
  });
  test('المعلم والمشرف لا يحصلان على روابط الشاشات', () => { denied(sup('displayLinks')); denied(t1('displayLinks')); });
  test('عمليات الشاشة لا تصل إلى عمليات الإدارة', () => ok(!g.displayApi('students', '11-a', key('11-a'), {}).ok));
  test('تقدير الحصة: 4 شاشات × استطلاع كل 4 ثوانٍ', () => {
    const perDay = 4 * (6.5 * 3600 / 4); ok(perDay < 30000); // ~23,400 تنفيذًا خفيفًا من الذاكرة المؤقتة
  });
};

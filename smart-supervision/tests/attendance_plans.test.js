/** الحضور والتحضير */
'use strict';
const { ready, USERS, group, test, eq, ok, denied, succeeded } = require('./harness');

module.exports = function (target) {
  const env = ready(target); const g = env.ctx;
  const sup = env.as('sup'), t1 = env.as('t1'), t2 = env.as('t2');
  const sa = env.students('11-a'), sb = env.students('11-b');
  group('الحضور');

  const marks = {}; sa.forEach((s, i) => { marks[s.id] = ['present', 'absent', 'late', 'excused', 'present', 'present'][i]; });
  test('رصد حضور حصة: 6 طلاب', () => eq(succeeded(t1('saveAttendance', { class_id: '11-a', period: 2, marks })).added, 6));
  test('إعادة الرصد تعدّل ولا تكرر، مع أثر التعديل', () => {
    const m2 = Object.assign({}, marks, { [sa[1].id]: 'present' });
    const r = succeeded(t1('saveAttendance', { class_id: '11-a', period: 2, marks: m2 })); eq([r.added, r.changed], [0, 1]);
    const rows = env.sheet('attendance').filter((x) => x.period == 2 && x.class_id === '11-a'); eq(rows.length, 6);
    const e = rows.find((x) => x.student_id === sa[1].id); eq([e.status, e.prev_status, Number(e.edits)], ['present', 'absent', 1]);
  });
  test('طالب من فصل آخر يُتجاهل', () => eq(succeeded(t1('saveAttendance', { class_id: '11-a', period: 3, marks: { [sb[0].id]: 'present' } })).ignored, 1));
  test('حالة غير معتمدة تُتجاهل', () => eq(succeeded(t1('saveAttendance', { class_id: '11-a', period: 3, marks: { [sa[0].id]: 'غائب جدًا' } })).ignored, 1));
  test('لا حضور لتاريخ قادم ولا أقدم من أسبوعين', () => {
    denied(t1('saveAttendance', { class_id: '11-a', period: 1, date: '2026-12-20', marks }));
    denied(t1('saveAttendance', { class_id: '11-a', period: 1, date: '2026-11-01', marks }));
  });
  test('حصة غير صالحة تُرفض', () => denied(t1('saveAttendance', { class_id: '11-a', period: 8, marks })));
  test('الملخص الاسمي للمشرف فقط ويعدّ الأعذار والتعديلات', () => {
    const s = succeeded(sup('attendanceSummary', { class_id: '11-a' })); const p = s.classes[0].periods.find((x) => x.period === 2);
    eq([p.present, p.absent, p.late, p.excused, p.edited], [4, 0, 1, 1, 1]); eq(p.late_names, [sa[2].name]);
    denied(t1('attendanceSummary', {}));
  });
  test('إشعار الحضور لا يتكرر لنفس الحصة', () => eq(env.sheet('notifications').filter((n) => n.type === 'attendance' && n.ref.endsWith('|2')).length, 1));
  test('المعلم يقرأ حضور فصله فقط', () => { succeeded(t1('getAttendance', { class_id: '11-a', period: 2 })); denied(t2('getAttendance', { class_id: '11-a', period: 2 })); });

  group('التحضير');
  let pid;
  test('رفع تحضير كامل', () => {
    pid = succeeded(t1('submitPlan', { class_id: '11-a', date: '2026-12-14', period: 2, objective: 'أن يميّز الطالب أحكام النون الساكنة', opening: 'سؤال افتتاحي', assessment: 'تذكرة خروج', attachment: 'https://drive.google.com/file/d/abc123/view', client_id: 'p-1' })).id;
    ok(pid); ok(succeeded(sup('inbox', { type: 'plan' })).some((n) => n.ref === pid));
  });
  test('إعادة الإرسال لا تكرر التحضير', () => eq(succeeded(t1('submitPlan', { class_id: '11-a', date: '2026-12-14', objective: 'هدف مكرر', client_id: 'p-1' })).id, pid));
  test('المرفق يجب أن يكون رابط Drive', () => denied(t1('submitPlan', { class_id: '11-a', date: '2026-12-14', objective: 'هدف', attachment: 'https://evil.example/x' })));
  test('رابط javascript: يُرفض', () => denied(t1('submitPlan', { class_id: '11-a', date: '2026-12-14', objective: 'هدف', attachment: 'javascript:alert(1)' })));
  test('التحضير يتطلب هدفًا', () => denied(t1('submitPlan', { class_id: '11-a', date: '2026-12-14', objective: '' })));
  test('معلم آخر لا يرى التحضير ولا يعدّله', () => {
    denied(t2('getPlan', { id: pid })); ok(!succeeded(t2('listPlans', {})).some((p) => p.id === pid));
  });
  test('فتح المشرف للتحضير يجعله «مُطّلع عليه» ويُشعر المعلم', () => {
    succeeded(sup('getPlan', { id: pid })); eq(g.find_('plans', 'id', pid).status, 'seen');
    ok(succeeded(t1('inbox', {})).some((n) => n.type === 'plan_seen' && n.ref === pid));
  });
  test('المعلم لا يعدّل تحضيرًا مُطّلعًا عليه', () => denied(t1('submitPlan', { id: pid, class_id: '11-a', date: '2026-12-14', objective: 'تعديل' })));
  test('طلب التعديل يتطلب ملاحظة ويُشعر المعلم', () => {
    denied(sup('reviewPlan', { id: pid, status: 'needs_revision' }));
    succeeded(sup('reviewPlan', { id: pid, status: 'needs_revision', note: 'أضف معيار نجاح قابلًا للقياس' }));
    ok(succeeded(t1('inbox', {})).some((n) => n.type === 'plan_reviewed' && n.ref === pid));
  });
  test('المعلم يعيد الرفع بعد طلب التعديل ثم يعتمد المشرف', () => {
    succeeded(t1('submitPlan', { id: pid, class_id: '11-a', date: '2026-12-14', objective: 'هدف معدّل بمعيار نجاح' }));
    eq(g.find_('plans', 'id', pid).status, 'sent');
    succeeded(sup('reviewPlan', { id: pid, status: 'approved' })); eq(g.find_('plans', 'id', pid).status, 'approved');
  });
  test('المعلم لا يعتمد تحضيرًا', () => denied(t1('reviewPlan', { id: pid, status: 'approved' })));
  test('حالة مراجعة غير معتمدة تُرفض', () => denied(sup('reviewPlan', { id: pid, status: 'deleted' })));
};

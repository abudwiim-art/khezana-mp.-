/**
 * التحضير ومراجعة المشرف، والحضور.
 * حالات التحضير: sent مرسل، seen مُطّلع عليه، approved معتمد، needs_revision يحتاج تعديل.
 */
var PLAN_AR = { sent: 'مرسل', seen: 'مُطّلع عليه', approved: 'معتمد', needs_revision: 'يحتاج تعديل' };

function submitPlan_(c, a) {
  return withLock_(function () {
    var cid = str_(a.class_id, 20);
    if (!canClass_(c, cid)) deny_('غير مصرح لهذا الفصل');
    var date = isDate_(a.date) ? a.date : fail_('حدد تاريخ الحصة');
    var period = a.period ? Number(a.period) : '';
    if (period !== '' && !(period >= 1 && period <= 10)) fail_('الحصة غير صالحة');
    var objective = text_(a.objective, 2000);
    if (objective.length < 3) fail_('اكتب هدف الحصة');
    var attachment = str_(a.attachment, 400);
    if (attachment && !/^https:\/\/(drive|docs)\.google\.com\//.test(attachment)) fail_('المرفق يكون رابط ملف من Google Drive');
    var slot = period ? slot_(cid, date, period) : null;
    var fields = {
      class_id: cid, subject: str_(a.subject, 80) || (slot ? slot.subject : ''), date: date, period: period,
      objective: objective, opening: text_(a.opening, 2000), assessment: text_(a.assessment, 2000), attachment: attachment, updated_at: nowIso_(),
    };
    var clientId = str_(a.client_id, 60).replace(/[^\w-]/g, '');
    var existing = a.id ? find_('plans', 'id', str_(a.id, 40)) : null;
    if (!existing && clientId) existing = rows_('plans').filter(function (p) { return p.client_id === clientId && p.teacher_email === c.email; })[0] || null;
    if (existing && a.id) {
      // تعديل تحضير أُعيد للتعديل أو لم يُراجع بعد
      if (existing.teacher_email !== c.email) deny_();
      if (['sent', 'needs_revision'].indexOf(existing.status) < 0) fail_('لا يمكن تعديل تحضير معتمد أو مُطّلع عليه');
      fields.status = 'sent';
      update_('plans', existing, fields);
      notify_('plan_resubmitted', cid, 'تحضير معدَّل: ' + (fields.subject || '') + ' · ' + className_(cid), c.name + ' · ' + date, existing.id);
      notifyPlanMail_(c, existing.id, fields, true);
      return { id: existing.id, updated: true };
    }
    if (existing) return { id: existing.id, duplicate: true };
    var p = Object.assign({ id: uid_('p'), client_id: clientId, created_at: nowIso_(), teacher_email: c.email, teacher_name: c.name, status: 'sent' }, fields);
    append_('plans', [p]);
    notify_('plan_submitted', cid, 'تحضير جديد: ' + (p.subject || '') + ' · ' + className_(cid), c.name + ' · ' + date + (period ? ' · الحصة ' + period : ''), p.id);
    notifyPlanMail_(c, p.id, p, false);
    return { id: p.id };
  });
}

function notifyPlanMail_(c, id, p, revised) {
  if (!yes_(setting_('email_plans', 'نعم'))) return;
  mail_(supervisorEmails_(), (revised ? 'تحضير معدَّل' : 'تحضير جديد') + ' | ' + c.name + ' · ' + className_(p.class_id),
    ['المعلم: ' + c.name, 'الفصل: ' + className_(p.class_id) + (p.subject ? ' · ' + p.subject : ''), 'التاريخ: ' + p.date + (p.period ? ' · الحصة ' + p.period : ''), 'الهدف: ' + p.objective,
      p.opening ? 'نشاط البداية: ' + p.opening : '', p.assessment ? 'التقويم: ' + p.assessment : ''].filter(String), '?r=plans&id=' + id);
}

function listPlans_(c, a) {
  var list = rows_('plans').filter(function (p) {
    if (c.role === 'teacher' && p.teacher_email !== c.email) return false;
    if (!canClass_(c, p.class_id)) return false;
    if (a.class_id && p.class_id !== a.class_id) return false;
    if (a.status && p.status !== a.status) return false;
    if (isDate_(a.from) && p.date < a.from) return false;
    if (isDate_(a.to) && p.date > a.to) return false;
    return true;
  }).sort(function (x, y) { return x.created_at < y.created_at ? 1 : -1; }).slice(0, 300);
  return list.map(function (p) {
    return { id: p.id, teacher_name: p.teacher_name, teacher_email: p.teacher_email, class_id: p.class_id, class_name: className_(p.class_id), subject: p.subject, date: p.date, period: p.period,
      objective: p.objective, opening: p.opening, assessment: p.assessment, attachment: p.attachment, status: p.status, status_ar: PLAN_AR[p.status] || p.status,
      review_note: p.review_note, reviewed_by: p.reviewed_by, reviewed_at: p.reviewed_at, created_at: p.created_at, updated_at: p.updated_at };
  });
}

/** مراجعة المشرف: seen تلقائيًا عند الفتح، أو approved / needs_revision مع ملاحظة */
function reviewPlan_(c, a) {
  if (!isAdmin_(c)) deny_();
  return withLock_(function () {
    var p = find_('plans', 'id', str_(a.id, 40));
    if (!p) fail_('التحضير غير موجود');
    var status = a.status;
    if (['seen', 'approved', 'needs_revision'].indexOf(status) < 0) fail_('حالة غير صالحة');
    if (status === 'seen' && p.status !== 'sent') return { changed: false };
    var note = text_(a.note, 1000);
    if (status === 'needs_revision' && note.length < 3) fail_('اكتب ما يحتاج تعديلًا');
    update_('plans', p, { status: status, review_note: status === 'seen' ? p.review_note : note, reviewed_by: c.name, reviewed_at: nowIso_() });
    audit_(c, 'review_plan', p.id, status);
    if (status !== 'seen' && yes_(setting_('email_plan_reviews', 'نعم'))) {
      mail_(p.teacher_email, 'تحضيرك: ' + PLAN_AR[status] + ' | ' + className_(p.class_id) + ' · ' + p.date,
        ['حالة التحضير: ' + PLAN_AR[status], p.subject + ' · ' + className_(p.class_id) + ' · ' + p.date, note ? 'ملاحظة المشرف: ' + note : ''].filter(String), '?r=plans&id=' + p.id);
    }
    return { changed: true };
  });
}

/* ===== الحضور ===== */
var ATT = ['present', 'absent', 'late', 'excused'];

function getAttendance_(c, a) {
  var cid = str_(a.class_id, 20); if (!canClass_(c, cid)) deny_();
  var date = isDate_(a.date) ? a.date : today_(); var period = Number(a.period) || 0;
  var m = {};
  rows_('attendance').forEach(function (r) { if (r.class_id === cid && r.date === date && Number(r.period) === period) m[r.student_id] = r.status; });
  audit_(c, 'view_attendance', cid, date + ' ح' + period);
  return { marks: m, taken: Object.keys(m).length > 0 };
}

/** حفظ حضور حصة: تحديث أو إضافة لكل طالب (المفتاح: التاريخ|الحصة|الطالب) فلا يتكرر */
function saveAttendance_(c, a) {
  var cid = str_(a.class_id, 20); if (!canClass_(c, cid)) deny_();
  var date = isDate_(a.date) ? a.date : today_();
  if (date > today_()) fail_('لا يُرصد حضور لتاريخ قادم');
  var period = Number(a.period); if (!(period >= 1 && period <= 10)) fail_('حدد الحصة');
  var marks = a.marks || {};
  return withLock_(function () {
    var valid = {}; rows_('students').forEach(function (s) { if (s.class_id === cid) valid[s.id] = 1; });
    var idx = {}; rows_('attendance').forEach(function (r) { idx[r.key] = r; });
    var add = []; var changed = 0;
    Object.keys(marks).forEach(function (sid) {
      if (!valid[sid] || ATT.indexOf(marks[sid]) < 0) return;
      var key = date + '|' + period + '|' + sid;
      var ex = idx[key];
      if (ex) { if (ex.status !== marks[sid]) { update_('attendance', ex, { status: marks[sid], by_email: c.email, at: nowIso_() }); changed++; } }
      else add.push({ key: key, date: date, period: period, class_id: cid, student_id: sid, status: marks[sid], by_email: c.email, at: nowIso_() });
    });
    append_('attendance', add);
    audit_(c, 'save_attendance', cid, date + ' ح' + period + ' +' + add.length + ' ~' + changed);
    var absent = Object.keys(marks).filter(function (k) { return marks[k] === 'absent'; }).length;
    var late = Object.keys(marks).filter(function (k) { return marks[k] === 'late'; }).length;
    if (add.length) notify_('attendance', cid, 'رُصد حضور ' + className_(cid) + ' · الحصة ' + period, c.name + ' · غياب ' + absent + ' · تأخر ' + late, date + '|' + period);
    return { added: add.length, changed: changed };
  });
}

/** ملخص الحضور ليوم: لكل فصل وحصة، مع أسماء الغائبين والمتأخرين للمشرف فقط */


function attendanceSummary_(c, a) {
  if (!isAdmin_(c)) deny_();
  var date = isDate_(a.date) ? a.date : today_();
  var names = studentMap_();
  var rows = rows_('attendance').filter(function (r) { return r.date === date; });
  var out = classes_().map(function (cl) {
    var rs = rows.filter(function (r) { return r.class_id === cl.id; });
    var periods = {};
    rs.forEach(function (r) {
      var p = periods[r.period] || (periods[r.period] = { period: Number(r.period), present: 0, absent: 0, late: 0, excused: 0, absent_names: [], late_names: [] });
      p[r.status]++;
      if (r.status === 'absent') p.absent_names.push((names[r.student_id] || {}).name || '—');
      if (r.status === 'late') p.late_names.push((names[r.student_id] || {}).name || '—');
    });
    var total = rows_('students').filter(function (s) { return s.class_id === cl.id && !/^(لا|no|false|0)$/i.test(s.active); }).length;
    return { id: cl.id, name: cl.name, total: total, periods: Object.keys(periods).map(function (k) { return periods[k]; }).sort(function (x, y) { return x.period - y.period; }) };
  });
  audit_(c, 'view_attendance_summary', 'all', date);
  return { date: date, classes: out };
}

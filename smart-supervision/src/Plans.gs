/**
 * التحضير ومراجعة المشرف، والحضور.
 * حالات التحضير: sent مرسل، seen مُطّلع عليه (تلقائيًا عند فتح المشرف له)، approved معتمد، needs_revision يحتاج تعديل.
 */
var PLAN_AR = { sent: 'مرسل', seen: 'مُطّلع عليه', approved: 'معتمد', needs_revision: 'يحتاج تعديل' };
var DRIVE_URL = /^https:\/\/(drive|docs)\.google\.com\/[\w\-\/?=&.%#]+$/;

function submitPlan_(c, a) {
  var cid = str_(a.class_id, 20);
  if (!canClass_(c, cid)) deny_('غير مصرح لهذا الفصل');
  var date = isDate_(a.date) ? a.date : fail_('حدد تاريخ الحصة');
  if (date < addDays_(today_(), -30) || date > addDays_(today_(), 30)) fail_('تاريخ الحصة خارج المدى المسموح (شهر قبل أو بعد اليوم)');
  var period = a.period ? Number(a.period) : '';
  if (period !== '' && !validPeriod_(period)) fail_('الحصة غير صالحة');
  var objective = text_(a.objective, 2000);
  if (objective.length < 3) fail_('اكتب هدف الحصة');
  var attachment = str_(a.attachment, 400);
  if (attachment && !DRIVE_URL.test(attachment)) fail_('المرفق يكون رابط ملف من Google Drive');
  return withLock_(function () {
    var slot = period ? slot_(cid, date, period) : null;
    var fields = {
      class_id: cid, subject: str_(a.subject, 80) || (slot ? slot.subject : ''), date: date, period: period,
      objective: objective, opening: text_(a.opening, 2000), assessment: text_(a.assessment, 2000), attachment: attachment, updated_at: nowIso_(),
    };
    var clientId = str_(a.client_id, 60).replace(/[^\w-]/g, '');
    var existing = a.id ? find_('plans', 'id', str_(a.id, 40)) : null;
    if (a.id && !existing) fail_('التحضير غير موجود');
    if (!existing && clientId) {
      var dup = rows_('plans').filter(function (p) { return p.client_id === clientId && p.teacher_email === c.email; })[0];
      if (dup) return { id: dup.id, duplicate: true }; // إعادة الإرسال لا تكرر التحضير
    }
    if (existing) {
      if (existing.teacher_email !== c.email) deny_();
      if (['sent', 'needs_revision'].indexOf(existing.status) < 0) fail_('لا يمكن تعديل تحضير معتمد أو مُطّلع عليه');
      fields.status = 'sent';
      update_('plans', existing, fields);
      audit_(c, 'resubmit_plan', existing.id, cid);
      notifyPlan_(c, existing.id, fields, true);
      return { id: existing.id, updated: true };
    }
    var p = Object.assign({ id: uid_('p'), client_id: clientId, created_at: nowIso_(), teacher_email: c.email, teacher_name: c.name, status: 'sent' }, fields);
    append_('plans', [p]);
    audit_(c, 'submit_plan', p.id, cid);
    notifyPlan_(c, p.id, p, false);
    return { id: p.id };
  });
}

function notifyPlan_(c, id, p, revised) {
  var title = (revised ? 'تحضير معدَّل: ' : 'تحضير جديد: ') + (p.subject || '') + ' · ' + className_(p.class_id);
  notify_({ type: revised ? 'plan_resubmitted' : 'plan_submitted', class_id: p.class_id, title: title,
    body: c.name + ' · ' + p.date + (p.period ? ' · الحصة ' + p.period : ''), ref: id, dedupe: 'plan:' + id + ':' + p.updated_at,
    mail: yes_(setting_('email_plans', 'نعم')) ? { to: supervisorEmails_(), subject: (revised ? 'تحضير معدَّل' : 'تحضير جديد') + ' | ' + c.name + ' · ' + className_(p.class_id),
      lines: ['المعلم: ' + c.name, 'الفصل: ' + className_(p.class_id) + (p.subject ? ' · ' + p.subject : ''), 'التاريخ: ' + p.date + (p.period ? ' · الحصة ' + p.period : ''), 'الهدف: ' + p.objective,
        p.opening ? 'نشاط البداية: ' + p.opening : '', p.assessment ? 'التقويم: ' + p.assessment : ''], link: '?r=plans&id=' + id } : null });
}

function shapePlan_(p) {
  return { id: p.id, teacher_name: p.teacher_name, teacher_email: p.teacher_email, class_id: p.class_id, class_name: className_(p.class_id), subject: p.subject, date: p.date, period: p.period,
    objective: p.objective, opening: p.opening, assessment: p.assessment, attachment: p.attachment, status: p.status, status_ar: PLAN_AR[p.status] || p.status,
    review_note: p.review_note, reviewed_by: p.reviewed_by, reviewed_at: p.reviewed_at, seen_at: p.seen_at, created_at: p.created_at, updated_at: p.updated_at };
}

function listPlans_(c, a) {
  if (a.class_id && !canClass_(c, a.class_id)) deny_();
  var list = rows_('plans').filter(function (p) {
    if (c.role === 'teacher' && p.teacher_email !== c.email) return false; // المعلم يرى تحضيره فقط
    if (!canClass_(c, p.class_id)) return false;
    if (a.class_id && p.class_id !== a.class_id) return false;
    if (a.status && p.status !== a.status) return false;
    if (isDate_(a.from) && p.date < a.from) return false;
    if (isDate_(a.to) && p.date > a.to) return false;
    return true;
  }).sort(function (x, y) { return x.created_at < y.created_at ? 1 : -1; }).slice(0, 300);
  return list.map(shapePlan_);
}

/** فتح تحضير: فتح المشرف لتحضير «مرسل» يسجّله «مُطّلع عليه» على الخادم تلقائيًا ويُشعر المعلم داخل المركز */
function getPlan_(c, a) {
  return withLock_(function () {
    var p = find_('plans', 'id', str_(a.id, 40));
    if (!p || !canClass_(c, p.class_id)) deny_();
    if (c.role === 'teacher' && p.teacher_email !== c.email) deny_();
    if (isSup_(c) && p.status === 'sent') {
      update_('plans', p, { status: 'seen', seen_at: nowIso_(), reviewed_by: c.name });
      notify_({ audience: p.teacher_email, type: 'plan_seen', class_id: p.class_id, title: 'اطّلع المشرف على تحضيرك: ' + (p.subject || ''), body: className_(p.class_id) + ' · ' + p.date, ref: p.id, dedupe: 'pseen:' + p.id + ':' + p.updated_at });
    }
    audit_(c, 'view_plan', p.id, p.status);
    return shapePlan_(p);
  });
}

/** مراجعة المشرف: approved معتمد أو needs_revision يحتاج تعديلًا (مع ملاحظة إلزامية) */
function reviewPlan_(c, a) {
  if (!isSup_(c)) deny_();
  return withLock_(function () {
    var p = find_('plans', 'id', str_(a.id, 40));
    if (!p) fail_('التحضير غير موجود');
    var status = a.status;
    if (['approved', 'needs_revision'].indexOf(status) < 0) fail_('حالة غير صالحة');
    var note = text_(a.note, 1000);
    if (status === 'needs_revision' && note.length < 3) fail_('اكتب ما يحتاج تعديلًا');
    var at = nowIso_();
    update_('plans', p, { status: status, review_note: note, reviewed_by: c.name, reviewed_at: at, seen_at: p.seen_at || at });
    audit_(c, 'review_plan', p.id, status);
    notify_({ audience: p.teacher_email, type: 'plan_reviewed', class_id: p.class_id, title: 'تحضيرك: ' + PLAN_AR[status] + ' · ' + (p.subject || ''),
      body: className_(p.class_id) + ' · ' + p.date + (note ? ' · ' + note : ''), ref: p.id, dedupe: 'prev:' + p.id + ':' + status + ':' + at,
      mail: yes_(setting_('email_plan_reviews', 'نعم')) ? { to: p.teacher_email, subject: 'تحضيرك: ' + PLAN_AR[status] + ' | ' + className_(p.class_id) + ' · ' + p.date,
        lines: ['حالة التحضير: ' + PLAN_AR[status], p.subject + ' · ' + className_(p.class_id) + ' · ' + p.date, note ? 'ملاحظة المشرف: ' + note : ''], link: '?r=plans&id=' + p.id } : null });
    return { changed: true };
  });
}

/* ===== الحضور ===== */
var ATT = ['present', 'absent', 'late', 'excused'];
var ATT_AR = { present: 'حاضر', absent: 'غائب', late: 'متأخر', excused: 'مستأذن' };

function getAttendance_(c, a) {
  var cid = str_(a.class_id, 20); if (!canClass_(c, cid)) deny_();
  var date = isDate_(a.date) ? a.date : today_(); var period = Number(a.period) || 0;
  var m = {};
  rows_('attendance').forEach(function (r) { if (r.class_id === cid && r.date === date && Number(r.period) === period) m[r.student_id] = r.status; });
  audit_(c, 'view_attendance', cid, date + ' ح' + period);
  return { marks: m, taken: Object.keys(m).length > 0 };
}

/**
 * حفظ حضور حصة. المفتاح الفريد: التاريخ|الحصة|الطالب، فلا يتكرر الطالب في الحصة نفسها.
 * إعادة الحفظ تعديلٌ للسجل نفسه: يُحفظ عدد التعديلات والحالة السابقة، ويُكتب كل تغيير في «سجل الاطلاع».
 */
function saveAttendance_(c, a) {
  var cid = str_(a.class_id, 20); if (!canClass_(c, cid)) deny_();
  var date = isDate_(a.date) ? a.date : today_();
  if (date > today_()) fail_('لا يُرصد حضور لتاريخ قادم');
  if (date < addDays_(today_(), -14)) fail_('لا يُعدَّل حضور أقدم من أسبوعين إلا من جدول البيانات بمعرفة مدير النظام');
  var period = Number(a.period); if (!validPeriod_(period)) fail_('حدد الحصة');
  var marks = a.marks && typeof a.marks === 'object' ? a.marks : {};
  return withLock_(function () {
    var valid = {}; rows_('students').forEach(function (s) { if (s.class_id === cid && !inactive_(s.active)) valid[s.id] = 1; });
    var idx = {}; rows_('attendance').forEach(function (r) { idx[r.key] = r; });
    var add = []; var changes = []; var ignored = 0; var now = nowIso_();
    Object.keys(marks).forEach(function (sid) {
      if (!valid[sid] || ATT.indexOf(marks[sid]) < 0) { ignored++; return; }
      var key = date + '|' + period + '|' + sid;
      var ex = idx[key];
      if (ex) {
        if (ex.status !== marks[sid]) {
          changes.push(sid + ': ' + ex.status + '→' + marks[sid]);
          update_('attendance', ex, { status: marks[sid], by_email: c.email, at: now, edits: (Number(ex.edits) || 0) + 1, prev_status: ex.status });
        }
      } else {
        idx[key] = { key: key };
        add.push({ key: key, date: date, period: period, class_id: cid, student_id: sid, status: marks[sid], by_email: c.email, at: now, created_at: now, created_by: c.email, edits: 0, prev_status: '' });
      }
    });
    append_('attendance', add);
    audit_(c, 'save_attendance', cid, date + ' ح' + period + ' جديد ' + add.length + ' · معدَّل ' + changes.length + (changes.length ? ' [' + changes.join('; ').slice(0, 380) + ']' : ''));
    if (add.length) {
      var absent = add.filter(function (r) { return r.status === 'absent'; }).length, late = add.filter(function (r) { return r.status === 'late'; }).length;
      notify_({ type: 'attendance', class_id: cid, title: 'رُصد حضور ' + className_(cid) + ' · الحصة ' + period, body: c.name + ' · غياب ' + absent + ' · تأخر ' + late, ref: date + '|' + period, dedupe: 'att:' + cid + ':' + date + ':' + period });
    }
    return { added: add.length, changed: changes.length, ignored: ignored };
  });
}

/** ملخص الحضور ليوم: لكل فصل وحصة، مع أسماء الغائبين والمتأخرين والمستأذنين (للمشرف ومدير النظام فقط) */
function attendanceSummary_(c, a) {
  if (!isSup_(c)) deny_();
  var date = isDate_(a.date) ? a.date : today_();
  var names = studentMap_();
  var rows = rows_('attendance').filter(function (r) { return r.date === date && (!a.class_id || r.class_id === a.class_id); });
  var out = classes_().filter(function (cl) { return !a.class_id || cl.id === a.class_id; }).map(function (cl) {
    var periods = {};
    rows.filter(function (r) { return r.class_id === cl.id; }).forEach(function (r) {
      var p = periods[r.period] || (periods[r.period] = { period: Number(r.period), present: 0, absent: 0, late: 0, excused: 0, absent_names: [], late_names: [], excused_names: [], edited: 0 });
      p[r.status]++;
      if (Number(r.edits) > 0) p.edited++;
      var nm = (names[r.student_id] || {}).name || '—';
      if (r.status === 'absent') p.absent_names.push(nm);
      if (r.status === 'late') p.late_names.push(nm);
      if (r.status === 'excused') p.excused_names.push(nm);
    });
    var total = rows_('students').filter(function (s) { return s.class_id === cl.id && !inactive_(s.active); }).length;
    return { id: cl.id, name: cl.name, total: total, periods: Object.keys(periods).map(function (k) { return periods[k]; }).sort(function (x, y) { return x.period - y.period; }) };
  });
  audit_(c, 'view_attendance_summary', a.class_id || 'all', date);
  return { date: date, classes: out };
}

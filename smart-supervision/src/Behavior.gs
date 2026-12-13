/**
 * الإشراف السلوكي (منقول من V1.4): 16 فئة في ثلاث مجموعات، 7 حالات، متابعة بمسؤول وموعد، سجل كامل لكل تغيير.
 * لا تشخيص ولا أحكام على الشخصية ولا قرارات عقابية آلية: كل إجراء يكتبه إنسان ويُنسب إليه.
 */
var STATUSES = ['new', 'seen', 'needs_clarification', 'in_progress', 'following', 'resolved', 'closed'];
var OPEN_STATUSES = ['new', 'seen', 'needs_clarification', 'in_progress', 'following'];
var STATUS_AR = { new: 'جديد', seen: 'تم الاطلاع', needs_clarification: 'يحتاج استيضاحًا', in_progress: 'قيد المعالجة', following: 'قيد المتابعة', resolved: 'تمت المعالجة', closed: 'مغلق' };
var KIND_AR = { positive: 'إيجابي', followup: 'يحتاج متابعة', urgent: 'عاجل' };
var PRIORITIES = ['normal', 'high', 'urgent'];
var IMPROVEMENT = ['improved', 'no_change', 'worse'];

function logB_(c, rec, type, from, to, note) {
  append_('behavior_log', [{ id: uid_('l'), record_id: rec.id, at: nowIso_(), by_email: c.email, by_name: c.name, type: type, from: from || '', to: to || '', note: note || '' }]);
}

/** رصد سلوك: المعلم لفصوله، والمشرف لكل الفصول. الحصة والمادة تُستنتجان من الجدول عند غيابهما. */


function recordBehavior_(c, a) {
  return withLock_(function () {
    var st = find_('students', 'id', str_(a.student_id, 40));
    if (!st || !canClass_(c, st.class_id)) deny_();
    var cat = find_('categories', 'id', str_(a.category_id, 40));
    if (!cat) fail_('فئة سلوك غير معروفة');
    var clientId = str_(a.client_id, 60).replace(/[^\w-]/g, '');
    if (clientId) {
      var ex = rows_('behavior').filter(function (r) { return r.client_id === clientId && r.recorded_by === c.email; })[0];
      if (ex) return { id: ex.id, duplicate: true }; // إعادة الإرسال لا تكرر السجل
    }
    var t = today_();
    var date = isDate_(a.date) ? a.date : t;
    if (date > t || date < addDays_(t, -14)) fail_('تاريخ الرصد خارج المدى المسموح (أسبوعان)');
    var period = a.period === '' || a.period === null || a.period === undefined ? (date === t ? periodNow_() : null) : Number(a.period);
    if (period !== null && !validPeriod_(period)) fail_('الحصة غير صالحة');
    var slot = period ? slot_(st.class_id, date, period) : null;
    var subject = str_(a.subject, 80) || (slot ? slot.subject : '');
    var kind = cat.kind;
    var description = text_(a.description, 1000);
    if (kind !== 'positive' && description.length < 3) fail_('اكتب وصفًا موضوعيًا للموقف (ما حدث، دون أحكام على الشخصية)');
    var priority = kind === 'urgent' ? 'urgent' : (PRIORITIES.indexOf(a.priority) > -1 ? a.priority : 'normal');
    var rec = {
      id: uid_('b'), client_id: clientId, created_at: nowIso_(), updated_at: nowIso_(), date: date, period: period || '', class_id: st.class_id, subject: subject,
      student_id: st.id, category_id: cat.id, category: cat.label, kind: kind, priority: priority, status: kind === 'positive' ? 'closed' : 'new',
      description: description, action_taken: text_(a.action_taken, 500), recorded_by: c.email, recorded_by_name: c.name,
    };
    append_('behavior', [rec]);
    logB_(c, rec, 'created', '', rec.status, '');
    audit_(c, 'record_behavior', st.id, rec.id + ' ' + kind);
    var title = (kind === 'urgent' ? 'حالة عاجلة: ' : kind === 'positive' ? 'سلوك إيجابي: ' : 'رصد سلوك: ') + cat.label;
    var body = className_(st.class_id) + (period ? ' · الحصة ' + period : '') + (subject ? ' · ' + subject : '') + ' · رصدها ' + c.name;
    var mode = setting_('email_behavior', 'all'); // all | negative | urgent | none
    var send = mode === 'all' || (mode === 'negative' && kind !== 'positive') || (mode === 'urgent' && kind === 'urgent');
    // اسم الطالب لا يدخل البريد إلا إن فعّله مدير النظام صراحة؛ داخل المركز يظهر للمشرف وحده
    var who = yes_(setting_('email_include_names', 'لا')) ? st.name : 'طالب في ' + className_(st.class_id);
    notify_({ type: 'behavior_' + kind, class_id: st.class_id, title: title, body: body, ref: rec.id, dedupe: 'beh:' + rec.id,
      mail: send ? { to: supervisorEmails_(), subject: (kind === 'urgent' ? '[عاجل] ' : '') + title + ' | ' + className_(st.class_id),
        lines: [title, 'الطالب: ' + who, body, description ? 'الوصف: ' + description : '', rec.action_taken ? 'الإجراء: ' + rec.action_taken : ''], link: '?r=behavior&id=' + rec.id } : null });
    return { id: rec.id, duplicate: false };
  });
}

function shapeB_(c, r, names) {
  var o = {
    id: r.id, date: r.date, period: r.period, class_id: r.class_id, class_name: className_(r.class_id), subject: r.subject,
    student_id: r.student_id, student_name: (names[r.student_id] || {}).name || '—', category_id: r.category_id, category: r.category, kind: r.kind,
    priority: r.priority, status: r.status, status_ar: STATUS_AR[r.status] || r.status, description: r.description, action_taken: r.action_taken,
    recorded_by: r.recorded_by, recorded_by_name: r.recorded_by_name, owner_email: r.owner_email, owner_name: r.owner_name, review_date: r.review_date,
    outcome: r.outcome, improvement: r.improvement, clarification_q: r.clarification_q, clarification_a: r.clarification_a, corrected: !!r.corrected,
    created_at: r.created_at, updated_at: r.updated_at,
  };
  if (isSup_(c)) o.supervisor_notes = r.supervisor_notes; // ملاحظات المشرف لا تظهر للمعلم
  return o;
}

function listBehavior_(c, a) {
  var to = isDate_(a.to) ? a.to : today_();
  var from = isDate_(a.from) ? a.from : addDays_(to, -30);
  if (a.class_id && !canClass_(c, a.class_id)) deny_();
  var names = studentMap_();
  var list = rows_('behavior').filter(function (r) {
    if (!canClass_(c, r.class_id)) return false;
    if (c.role === 'teacher' && !a.all_mine_classes && r.recorded_by !== c.email) return false; // المعلم يرى ما رصده هو
    if (a.status === 'open') { if (r.kind === 'positive' || OPEN_STATUSES.indexOf(r.status) < 0) return false; }
    else if (a.status && r.status !== a.status) return false;
    if (a.student_id) return r.student_id === a.student_id; // سجل الطالب كاملًا بلا قيد تاريخ
    if (r.date < from || r.date > to) return false;
    if (a.class_id && r.class_id !== a.class_id) return false;
    if (a.kind && r.kind !== a.kind && !(a.kind === 'negative' && r.kind !== 'positive')) return false;
    if (a.priority && r.priority !== a.priority) return false;
    return true;
  }).sort(function (x, y) { return x.created_at < y.created_at ? 1 : -1; }).slice(0, 500);
  audit_(c, 'view_behavior', a.student_id || a.class_id || 'all', from + '..' + to + ' (' + list.length + ')');
  return list.map(function (r) { return shapeB_(c, r, names); });
}

/** فتح سجل بتفاصيله وتاريخه. اطلاع المشرف على سجل «جديد» يحوله إلى «تم الاطلاع». */
function getBehavior_(c, a) {
  return withLock_(function () {
    var r = find_('behavior', 'id', str_(a.id, 40));
    if (!r || !canClass_(c, r.class_id)) deny_();
    if (c.role === 'teacher' && r.recorded_by !== c.email) deny_();
    if (isSup_(c) && r.status === 'new') {
      update_('behavior', r, { status: 'seen', updated_at: nowIso_() });
      logB_(c, r, 'status', 'new', 'seen', 'اطلاع تلقائي');
    }
    var hist = rows_('behavior_log').filter(function (l) { return l.record_id === r.id && (isSup_(c) || l.type !== 'supervisor_note'); })
      .map(function (l) { return { at: l.at, by_name: l.by_name, type: l.type, from: STATUS_AR[l.from] || l.from, to: STATUS_AR[l.to] || l.to, note: l.note }; });
    audit_(c, 'view_behavior_record', r.student_id, r.id);
    var st = find_('students', 'id', r.student_id) || {};
    var prior = rows_('behavior').filter(function (x) { return x.student_id === r.student_id && x.id !== r.id; });
    return {
      record: shapeB_(c, r, studentMap_()), history: hist,
      student_stats: isSup_(c) ? { positive: prior.filter(function (x) { return x.kind === 'positive'; }).length, negative: prior.filter(function (x) { return x.kind !== 'positive'; }).length, roll: st.roll } : null,
    };
  });
}

/** تحديث المسار (المشرف): الحالة، الأولوية، ملاحظاته، مسؤول المتابعة وموعد المراجعة، النتيجة ومؤشر التحسن */
function updateBehavior_(c, a) {
  if (!isSup_(c)) deny_();
  return withLock_(function () {
    var r = find_('behavior', 'id', str_(a.id, 40));
    if (!r) fail_('السجل غير موجود');
    var note = text_(a.note, 1000);
    var up = {};
    if (a.status && a.status !== r.status) {
      if (STATUSES.indexOf(a.status) < 0) fail_('حالة غير صالحة');
      if (['needs_clarification', 'resolved', 'closed'].indexOf(a.status) > -1 && note.length < 2) fail_(a.status === 'needs_clarification' ? 'اكتب ما يحتاج استيضاحًا' : 'اكتب الإجراء المتخذ أو سبب الإغلاق');
      up.status = a.status;
      if (a.status === 'needs_clarification') { up.clarification_q = note; up.clarification_a = ''; }
      logB_(c, r, 'status', r.status, a.status, note);
    }
    if (a.priority && a.priority !== r.priority) {
      if (PRIORITIES.indexOf(a.priority) < 0) fail_('أولوية غير صالحة');
      up.priority = a.priority; logB_(c, r, 'priority', r.priority, a.priority, '');
    }
    if (a.supervisor_notes !== undefined && text_(a.supervisor_notes, 2000) !== r.supervisor_notes) {
      up.supervisor_notes = text_(a.supervisor_notes, 2000); logB_(c, r, 'supervisor_note', '', '', up.supervisor_notes);
    }
    if (a.outcome !== undefined && text_(a.outcome, 1000) !== r.outcome) { up.outcome = text_(a.outcome, 1000); logB_(c, r, 'outcome', '', '', up.outcome); }
    if (a.improvement !== undefined && a.improvement !== r.improvement) {
      if (a.improvement && IMPROVEMENT.indexOf(a.improvement) < 0) fail_('مؤشر تحسن غير صالح');
      up.improvement = a.improvement || ''; logB_(c, r, 'improvement', r.improvement, a.improvement, '');
    }
    if ((a.owner_email && a.owner_email !== r.owner_email) || (a.review_date !== undefined && a.review_date !== r.review_date)) {
      var ownerEmail = a.owner_email || r.owner_email;
      var owner = rows_('users').filter(function (u) { return u.email.toLowerCase() === String(ownerEmail).toLowerCase() && !inactive_(u.active); })[0];
      if (!owner || !isDate_(a.review_date)) fail_('حدد مسؤول المتابعة وموعد المراجعة معًا');
      up.owner_email = owner.email; up.owner_name = owner.name; up.review_date = a.review_date;
      if (!up.status && ['new', 'seen'].indexOf(r.status) > -1) { up.status = 'following'; logB_(c, r, 'status', r.status, 'following', 'تلقائي عند إسناد المتابعة'); }
      logB_(c, r, 'followup_assigned', '', '', owner.name + ' · ' + a.review_date + (note ? ' · ' + note : ''));
      if (owner.email.toLowerCase() !== c.email) {
        notify_({ audience: owner.role === 'teacher' ? owner.email.toLowerCase() : 'sup', type: 'followup_assigned', class_id: r.class_id, title: 'أُسندت إليك متابعة: ' + r.category,
          body: className_(r.class_id) + ' · موعد المراجعة ' + a.review_date, ref: r.id, dedupe: 'own:' + r.id + ':' + owner.email + ':' + a.review_date,
          mail: { to: owner.email, subject: 'أُسندت إليك متابعة سلوكية | ' + className_(r.class_id), lines: ['أُسندت إليك متابعة: ' + r.category, className_(r.class_id), 'موعد المراجعة: ' + a.review_date, note ? 'ملاحظة: ' + note : ''], link: '?r=' + (owner.role === 'teacher' ? 'mine' : 'behavior') + '&id=' + r.id } });
      }
    }
    if (note && !up.status && !a.status) logB_(c, r, 'note', '', '', note);
    if (!Object.keys(up).length && !note) return { changed: false };
    up.updated_at = nowIso_(); up.updated_by = c.email;
    update_('behavior', r, up);
    audit_(c, 'update_behavior', r.student_id, r.id + ' ' + Object.keys(up).join(','));
    if (up.status === 'needs_clarification') {
      var writer = rows_('users').filter(function (u) { return String(u.email).toLowerCase() === r.recorded_by; })[0];
      var toTeacher = !writer || writer.role === 'teacher';
      notify_({ audience: toTeacher ? r.recorded_by : 'sup', type: 'clarification_request', class_id: r.class_id, title: 'طلب استيضاح: ' + r.category,
        body: r.date + ' · ' + note, ref: r.id, dedupe: 'clar:' + r.id + ':' + up.updated_at,
        mail: yes_(setting_('email_teacher_clarification', 'نعم')) ? { to: r.recorded_by, subject: 'طلب استيضاح على رصد سلوك | ' + className_(r.class_id),
          lines: ['يطلب المشرف استيضاحًا بخصوص: ' + r.category + ' (' + r.date + ')', 'السؤال: ' + note], link: '?r=mine&id=' + r.id } : null });
    }
    return { changed: true };
  });
}

/** تصحيح سجل: من رصده (قبل بدء المعالجة) أو المشرف. يُحفظ ما قبل التعديل وما بعده وسببه. */
function correctBehavior_(c, a) {
  return withLock_(function () {
    var r = find_('behavior', 'id', str_(a.id, 40));
    if (!r) fail_('السجل غير موجود');
    var own = r.recorded_by === c.email && ['new', 'seen', 'needs_clarification'].indexOf(r.status) > -1;
    if (!(isSup_(c) || own)) deny_('لا يمكن التصحيح بعد بدء المعالجة؛ راجع المشرف');
    var reason = text_(a.reason, 500); if (reason.length < 3) fail_('اكتب سبب التصحيح');
    var ch = a.changes || {}; var up = {}; var before = [];
    if (ch.category_id && ch.category_id !== r.category_id) {
      var cat = find_('categories', 'id', ch.category_id); if (!cat) fail_('فئة غير معروفة');
      before.push('الفئة: ' + r.category + ' ← ' + cat.label);
      up.category_id = cat.id; up.category = cat.label; up.kind = cat.kind;
    }
    if (ch.description !== undefined && text_(ch.description, 1000) !== r.description) { before.push('الوصف السابق: ' + r.description); up.description = text_(ch.description, 1000); }
    if (ch.action_taken !== undefined && text_(ch.action_taken, 500) !== r.action_taken) { before.push('الإجراء السابق: ' + r.action_taken); up.action_taken = text_(ch.action_taken, 500); }
    if (!Object.keys(up).length) return { changed: false };
    up.corrected = 'نعم'; up.updated_at = nowIso_(); up.updated_by = c.email;
    update_('behavior', r, up);
    logB_(c, r, 'correction', '', '', reason + ' | ' + before.join(' | '));
    audit_(c, 'correct_behavior', r.student_id, r.id);
    if (!isSup_(c)) notify_({ type: 'behavior_corrected', class_id: r.class_id, title: 'تصحيح رصد: ' + (up.category || r.category), body: c.name + ' · ' + reason, ref: r.id, dedupe: 'corr:' + r.id + ':' + up.updated_at });
    return { changed: true };
  });
}

/** ردّ المعلم على طلب الاستيضاح */
function answerClarification_(c, a) {
  return withLock_(function () {
    var r = find_('behavior', 'id', str_(a.id, 40));
    if (!r || !canClass_(c, r.class_id) || (c.role === 'teacher' && r.recorded_by !== c.email)) deny_();
    if (r.status !== 'needs_clarification') fail_('السجل لا ينتظر استيضاحًا');
    var ans = text_(a.answer, 1000); if (ans.length < 2) fail_('اكتب الإيضاح');
    update_('behavior', r, { status: 'in_progress', clarification_a: ans, updated_at: nowIso_(), updated_by: c.email });
    logB_(c, r, 'clarification', 'needs_clarification', 'in_progress', ans);
    notify_({ type: 'behavior_clarified', class_id: r.class_id, title: 'وصل الإيضاح المطلوب: ' + r.category, body: c.name + ' · ' + ans.slice(0, 120), ref: r.id, dedupe: 'ans:' + r.id + ':' + r.updated_at });
    return { ok: true };
  });
}


/** ملخص المشرف: مؤشرات، توزيع الفصول، أكثر الفئات، قائمة المتابعة، العاجل، المتابعات المستحقة */
function behaviorSummary_(c, a) {
  if (!isSup_(c)) deny_();
  var t = today_();
  var to = isDate_(a.to) ? a.to : t; var from = isDate_(a.from) ? a.from : addDays_(to, -30);
  var all = rows_('behavior'); var names = studentMap_();
  var R = all.filter(function (r) { return r.date >= from && r.date <= to; });
  var open = all.filter(function (r) { return r.kind !== 'positive' && OPEN_STATUSES.indexOf(r.status) > -1; });
  var threshold = Number(setting_('watch_threshold', 3)) || 3;
  var per = {};
  R.forEach(function (r) {
    var e = per[r.student_id] || (per[r.student_id] = { student_id: r.student_id, name: (names[r.student_id] || {}).name || '—', class_name: className_(r.class_id), positive: 0, negative: 0, urgent: 0 });
    if (r.kind === 'positive') e.positive++; else { e.negative++; if (r.kind === 'urgent') e.urgent++; }
  });
  var cats = {};
  R.forEach(function (r) { var k = r.category; cats[k] = cats[k] || { label: k, kind: r.kind, n: 0 }; cats[k].n++; });
  audit_(c, 'view_behavior_summary', 'all', from + '..' + to);
  return {
    from: from, to: to,
    kpis: {
      today: R.filter(function (r) { return r.date === t; }).length,
      positive: R.filter(function (r) { return r.kind === 'positive'; }).length,
      negative: R.filter(function (r) { return r.kind !== 'positive'; }).length,
      new: open.filter(function (r) { return r.status === 'new'; }).length,
      open: open.length,
      urgent: open.filter(function (r) { return r.priority === 'urgent'; }).length,
      clarification: open.filter(function (r) { return r.status === 'needs_clarification'; }).length,
      due: open.filter(function (r) { return r.review_date && r.review_date <= t; }).length,
      improved: R.filter(function (r) { return r.improvement === 'improved'; }).length,
    },
    by_class: classes_().map(function (cl) {
      var rs = R.filter(function (r) { return r.class_id === cl.id; });
      return { id: cl.id, name: cl.name, positive: rs.filter(function (r) { return r.kind === 'positive'; }).length, followup: rs.filter(function (r) { return r.kind === 'followup'; }).length,
        urgent: rs.filter(function (r) { return r.kind === 'urgent'; }).length, open: open.filter(function (r) { return r.class_id === cl.id; }).length };
    }),
    top_categories: Object.keys(cats).map(function (k) { return cats[k]; }).sort(function (x, y) { return y.n - x.n; }).slice(0, 8),
    watchlist: Object.keys(per).map(function (k) { return per[k]; }).filter(function (s) { return s.negative >= threshold || s.urgent > 0; })
      .sort(function (x, y) { return y.urgent - x.urgent || y.negative - x.negative; }),
    due: open.filter(function (r) { return r.review_date && r.review_date <= t; }).map(function (r) { return shapeB_(c, r, names); }),
    threshold: threshold,
  };
}

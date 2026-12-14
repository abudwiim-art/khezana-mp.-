/**
 * شاشات الفصول: الأنشطة والإعلانات، والاستطلاع الدوري (كل 4 ثوانٍ) بدل الاتصال اللحظي.
 * الشاشة لا تتلقى أي بيانات طلاب: لا أسماء ولا حضور ولا سلوك ولا ملاحظات.
 * الشاشة تُعرَّف بمفتاح اقتران خاص بفصلها؛ مفتاح فصل لا يفتح بيانات فصل آخر.
 *
 * مراحل الجلسة: sent أُرسل ← received استلمته الشاشة ← started بدأ ← completed اكتمل | stopped أوقف | replaced استُبدل
 */
var TYPES = { opening_question: 'سؤال بداية الحصة', mcq: 'اختيار من متعدد', true_false: 'صواب وخطأ', exit_ticket: 'تذكرة الخروج', message: 'رسالة تحفيزية' };
var SESSION_AR = { sent: 'أُرسل', received: 'استلمته الشاشة', started: 'جارٍ', completed: 'اكتمل', stopped: 'أُوقف', replaced: 'استُبدل' };
var LIVE = ['sent', 'received', 'started'];

function bump_(classId) {
  var v = String(Date.now());
  PropertiesService.getScriptProperties().setProperty('ver_' + classId, v);
  CacheService.getScriptCache().put('ver_' + classId, v, 21600);
}
function version_(classId) {
  var cache = CacheService.getScriptCache();
  var v = cache.get('ver_' + classId);
  if (v) return v;
  v = PropertiesService.getScriptProperties().getProperty('ver_' + classId) || '0';
  cache.put('ver_' + classId, v, 21600);
  return v;
}

/** إرسال نشاط إلى فصل أو عدة فصول */
function sendActivity_(c, a) {
  var type = TYPES[a.type] ? a.type : fail_('نوع نشاط غير معروف');
  var targets = [].concat(a.targets || []).map(function (x) { return str_(x, 20); }).filter(String);
  if (!targets.length) fail_('اختر فصلًا واحدًا على الأقل');
  targets.forEach(function (t) { if (!canClass_(c, t) || !find_('classrooms', 'id', t)) deny_('غير مصرح لفصل ' + t); });
  var title = str_(a.title, 150); var body = text_(a.body, 1500);
  if (!title && !body) fail_('اكتب عنوان النشاط أو نصه');
  var options = [];
  if (type === 'mcq') {
    options = [].concat(a.options || []).map(function (o) { return str_(o, 200); }).filter(String).slice(0, 6);
    if (options.length < 2) fail_('اكتب خيارين على الأقل');
  }
  if (type === 'true_false') options = ['صواب', 'خطأ'];
  var correct = a.correct === '' || a.correct === null || a.correct === undefined ? '' : Number(a.correct);
  if (correct !== '' && !(correct >= 0 && correct < options.length)) fail_('حدد الإجابة الصحيحة');
  var duration = Math.max(0, Math.min(60, Number(a.duration) || 0));
  return withLock_(function () {
    var act = { id: uid_('a'), created_at: nowIso_(), by_email: c.email, by_name: c.name, type: type, title: title, body: body, options: options,
      correct: correct, answer: text_(a.answer, 1000), duration: duration, show_results: a.show_results ? 'نعم' : '' };
    append_('activities', [act]);
    var now = new Date();
    var sessions = targets.map(function (t) {
      closeLive_(t, 'replaced');
      var s = { id: uid_('s'), activity_id: act.id, class_id: t, status: 'sent', sent_at: now.toISOString(), by_name: c.name, show_results: act.show_results };
      if (a.autostart) { s.status = 'started'; s.started_at = now.toISOString(); if (duration) s.ends_at = new Date(now.getTime() + duration * 60000).toISOString(); }
      return s;
    });
    append_('sessions', sessions);
    targets.forEach(bump_);
    audit_(c, 'send_activity', targets.join(','), act.id + ' ' + type);
    return { activity_id: act.id, sessions: sessions.map(function (s) { return s.id; }) };
  });
}

function closeLive_(classId, status) {
  rows_('sessions').forEach(function (s) {
    if (s.class_id === classId && LIVE.indexOf(s.status) > -1) update_('sessions', s, { status: status, completed_at: nowIso_() });
  });
}

/** تحكم المشرف أو المعلم: بدء، إيقاف، إعادة تشغيل، تمديد المدة، إظهار/إخفاء النتائج، مسح الشاشة */
function controlSession_(c, a) {
  return withLock_(function () {
    var cid = str_(a.class_id, 20);
    if (!canClass_(c, cid)) deny_();
    var s = a.session_id ? find_('sessions', 'id', str_(a.session_id, 40)) : null;
    if (s && s.class_id !== cid) deny_();
    var now = new Date();
    switch (a.action) {
      case 'start':
        if (!s || ['sent', 'received'].indexOf(s.status) < 0) fail_('لا يوجد نشاط بانتظار البدء');
        startSession_(s, now); break;
      case 'stop':
        if (!s || LIVE.indexOf(s.status) < 0) fail_('لا يوجد نشاط جارٍ');
        update_('sessions', s, { status: 'stopped', completed_at: now.toISOString() }); break;
      case 'restart': {
        if (!s) fail_('حدد النشاط');
        closeLive_(cid, 'replaced');
        var ns = { id: uid_('s'), activity_id: s.activity_id, class_id: cid, status: 'sent', sent_at: now.toISOString(), by_name: c.name, show_results: s.show_results };
        append_('sessions', [ns]); s = ns; break;
      }
      case 'extend': {
        if (!s || s.status !== 'started' || !s.ends_at) fail_('لا يوجد مؤقت جارٍ');
        var mins = Math.max(-30, Math.min(30, Number(a.minutes) || 1));
        var base = Math.max(new Date(s.ends_at).getTime(), now.getTime());
        update_('sessions', s, { ends_at: new Date(base + mins * 60000).toISOString() }); break;
      }
      case 'results':
        if (!s) fail_('حدد النشاط');
        update_('sessions', s, { show_results: a.show ? 'نعم' : '' }); break;
      case 'clear':
        closeLive_(cid, 'stopped'); break;
      default: fail_('إجراء غير معروف');
    }
    bump_(cid);
    audit_(c, 'control_session', cid, a.action + ' ' + (s ? s.id : ''));
    return { ok: true };
  });
}

function startSession_(s, now) {
  var act = find_('activities', 'id', s.activity_id);
  var d = act ? Number(act.duration) || 0 : 0;
  update_('sessions', s, { status: 'started', started_at: now.toISOString(), ends_at: d ? new Date(now.getTime() + d * 60000).toISOString() : '' });
}

/** إعلان نصي يظهر شريطًا على الشاشات المحددة لمدة محددة */
function sendAnnouncement_(c, a) {
  var targets = [].concat(a.targets || []).filter(function (t) { return canClass_(c, t); });
  if (!targets.length) fail_('اختر فصلًا');
  var text = str_(a.text, 300); if (text.length < 2) fail_('اكتب نص الإعلان');
  var mins = Math.max(1, Math.min(480, Number(a.minutes) || 10));
  return withLock_(function () {
    append_('announcements', [{ id: uid_('m'), created_at: nowIso_(), by_name: c.name, text: text, targets: targets.join(','), expires_at: new Date(Date.now() + mins * 60000).toISOString() }]);
    targets.forEach(bump_);
    audit_(c, 'send_announcement', targets.join(','), text.slice(0, 60));
    return { ok: true };
  });
}

/* ===== واجهة الشاشة (بلا حساب مستخدم، بمفتاح الاقتران) ===== */

/**
 * مفاتيح الشاشات محفوظة في خصائص السكربت (ScriptProperties) لا في جدول البيانات، فلا تظهر في أي ورقة أو سجل.
 * ورقة «الفصول» تحفظ أول أربعة أحرف من المفتاح (key_hint) وتاريخ آخر تجديد فقط، للتعرف دون كشف.
 */
function displayKey_(classId) { return PropertiesService.getScriptProperties().getProperty('dkey_' + classId) || ''; }
function displayKeys_() {
  var cache = CacheService.getScriptCache();
  var keys = parse_(cache.get('display_keys'), null);
  if (!keys) {
    keys = {}; classes_().forEach(function (r) { var k = displayKey_(r.id); if (k) keys[r.id] = k; });
    cache.put('display_keys', JSON.stringify(keys), 600);
  }
  return keys;
}
function checkDisplay_(classId, key) {
  // المفتاح الصحيح يمر دائمًا، فلا تستطيع شاشة قديمة مُبطلة أن تحجب الشاشة الجديدة بمحاولاتها
  var keys = displayKeys_();
  if (classId && key && String(key).length >= 32 && keys[classId] === key) return;
  var cache = CacheService.getScriptCache();
  var bad = Number(cache.get('dbad_' + classId) || 0);
  cache.put('dbad_' + classId, String(bad + 1), 600);
  if (bad >= 30) throw new Error('محاولات كثيرة برابط غير صالح. انتظر عشر دقائق أو اطلب رابطًا جديدًا.');
  throw new Error('رابط الشاشة غير صالح أو أُبطل. اطلب رابطًا جديدًا من مدير النظام.');
}
function rotateDisplayKey_(classId) {
  var k = key_() + key_();
  PropertiesService.getScriptProperties().setProperty('dkey_' + classId, k);
  var cl = find_('classrooms', 'id', classId);
  if (cl) update_('classrooms', cl, { key_hint: k.slice(0, 4) + '…', key_rotated_at: nowIso_() });
  CacheService.getScriptCache().remove('display_keys');
  bump_(classId); // الشاشة القديمة تُرفض في استطلاعها التالي
  return k;
}

/** google.script.run.displayApi(op, classId, key, args) */
function displayApi(op, classId, key, args) {
  try {
    checkDisplay_(classId, key);
    args = args || {};
    var cache = CacheService.getScriptCache();
    cache.put('seen_' + classId, String(Date.now()), 21600); // نبضة الاتصال
    if (op === 'poll') {
      var v = version_(classId);
      var day = today_();
      if (args.ver === v && args.day === day) return { ok: true, same: true, now: Date.now() };
      return { ok: true, now: Date.now(), ver: v, day: day, state: displayState_(classId) };
    }
    if (op === 'ack' || op === 'start' || op === 'answer' || op === 'tap' || op === 'complete') return { ok: true, now: Date.now(), data: displayAction_(op, classId, args) };
    return { ok: false, error: 'عملية غير معروفة' };
  } catch (e) {
    return { ok: false, error: String(e && e.message || e) };
  }
}

/** حالة الشاشة: الفصل، جدول اليوم وأوقات الحصص، النشاط الجاري، الإعلانات. بلا بيانات طلاب. */
function displayState_(classId) {
  var cl = find_('classrooms', 'id', classId);
  var s = rows_('sessions').filter(function (x) { return x.class_id === classId && LIVE.concat(['completed']).indexOf(x.status) > -1; })
    .sort(function (x, y) { return x.sent_at < y.sent_at ? 1 : -1; })[0] || null;
  // النشاط المكتمل يبقى معروضًا 10 دقائق فقط
  if (s && s.status === 'completed' && Date.now() - new Date(s.completed_at).getTime() > 600000) s = null;
  var act = s ? find_('activities', 'id', s.activity_id) : null;
  var now = nowIso_();
  var ann = rows_('announcements').filter(function (m) { return m.expires_at > now && m.targets.split(',').indexOf(classId) > -1; })
    .sort(function (x, y) { return x.created_at < y.created_at ? 1 : -1; }).slice(0, 3).map(function (m) { return { id: m.id, text: m.text, by: m.by_name }; });
  var showRes = s && yes_(s.show_results);
  return {
    class_name: cl ? cl.name : classId, school_name: setting_('school_name', 'مدارس الإيمان – قسم البنين'), app_name: setting_('app_name', ''),
    logo: logo_(), periods: periodsCfg_(), school_days: schoolDays_(), schedule: daySchedule_(classId, today_()),
    messages: settingList_('motivational_messages'), idle_title: setting_('idle_title', 'بانتظار نشاط الحصة'),
    session: s && act ? {
      id: s.id, status: s.status, started_at: s.started_at, ends_at: s.ends_at,
      type: act.type, type_ar: TYPES[act.type], title: act.title, body: act.body, options: parse_(act.options, []), duration: Number(act.duration) || 0,
      result: parse_(s.result, null), show_results: showRes,
      // الإجابة الصحيحة والنموذجية لا تُرسل إلى الشاشة إلا بعد الإجابة أو عند السماح بعرض النتائج
      correct: (showRes || s.status === 'completed' || s.result) && act.correct !== '' ? Number(act.correct) : null,
      answer: showRes || s.status === 'completed' ? act.answer : '',
      has_answer: !!act.answer,
    } : null,
    announcements: ann,
  };
}


function displayAction_(op, classId, a) {
  return withLock_(function () {
    var s = find_('sessions', 'id', str_(a.session_id, 40));
    if (!s || s.class_id !== classId) fail_('النشاط غير موجود');
    var act = find_('activities', 'id', s.activity_id);
    var now = new Date();
    if (op === 'ack') {
      if (s.status === 'sent') { update_('sessions', s, { status: 'received', received_at: now.toISOString() }); }
      else if (!s.received_at) update_('sessions', s, { received_at: now.toISOString() });
      return { status: s.status };
    }
    if (op === 'start') {
      if (['sent', 'received'].indexOf(s.status) > -1) { startSession_(s, now); bump_(classId); }
      return { status: s.status };
    }
    if (op === 'answer') {
      // إجابة الفصل الجماعية تُسجَّل مرة واحدة؛ الإرسال المكرر يعيد النتيجة نفسها
      if (s.result) return parse_(s.result, null);
      if (['started', 'received', 'sent'].indexOf(s.status) < 0) fail_('انتهى النشاط');
      var choice = Number(a.choice);
      var opts = parse_(act.options, []);
      if (!(choice >= 0 && choice < opts.length)) fail_('اختيار غير صالح');
      var res = { choice: choice, label: opts[choice], correct: act.correct === '' ? null : choice === Number(act.correct), at: now.toISOString() };
      update_('sessions', s, { result: res, status: 'completed', completed_at: now.toISOString(), started_at: s.started_at || now.toISOString() });
      bump_(classId);
      notify_({ type: 'activity_result', class_id: classId, title: 'نتيجة نشاط: ' + (act.title || TYPES[act.type]), body: className_(classId) + ' · ' + (res.correct === null ? 'اختار: ' + res.label : res.correct ? 'إجابة صحيحة' : 'إجابة غير صحيحة'), ref: s.id, dedupe: 'res:' + s.id });
      return res;
    }
    if (op === 'tap') {
      // تذكرة الخروج: كل ضغطة طالب تُعد مرة واحدة (معرّف الضغطة يمنع العدّ المكرر عند إعادة الإرسال)
      var level = ['high', 'mid', 'low'].indexOf(a.level) > -1 ? a.level : fail_('مستوى غير صالح');
      var tapId = str_(a.tap_id, 40);
      var cache = CacheService.getScriptCache();
      if (tapId && cache.get('tap_' + tapId)) return parse_(s.result, {});
      var r = parse_(s.result, { high: 0, mid: 0, low: 0 });
      r[level] = (r[level] || 0) + 1;
      update_('sessions', s, { result: r });
      if (tapId) cache.put('tap_' + tapId, '1', 21600);
      return r;
    }
    if (op === 'complete') {
      if (LIVE.indexOf(s.status) > -1) {
        update_('sessions', s, { status: 'completed', completed_at: now.toISOString() });
        bump_(classId);
        var r2 = parse_(s.result, null);
        if (act.type === 'exit_ticket' && r2) notify_({ type: 'activity_result', class_id: classId, title: 'تذكرة الخروج: ' + (act.title || ''), body: className_(classId) + ' · فهمت ' + (r2.high || 0) + ' · بحاجة توضيح ' + (r2.mid || 0) + ' · لم أفهم ' + (r2.low || 0), ref: s.id, dedupe: 'res:' + s.id });
      }
      return { status: s.status };
    }
  });
}

/* ===== لوحة المشرف: حالة الفصول الأربعة ===== */
function overview_(c) {
  var cache = CacheService.getScriptCache();
  var t = today_(); var per = periodNow_();
  var acts = {}; rows_('activities').forEach(function (x) { acts[x.id] = x; });
  var beh = rows_('behavior').filter(function (r) { return r.date === t; });
  var att = rows_('attendance').filter(function (r) { return r.date === t; });
  var plans = rows_('plans').filter(function (p) { return p.date === t; });
  var classes = myClasses_(c).map(function (cl) {
    var seen = Number(cache.get('seen_' + cl.id) || 0);
    var s = rows_('sessions').filter(function (x) { return x.class_id === cl.id; }).sort(function (x, y) { return x.sent_at < y.sent_at ? 1 : -1; })[0] || null;
    var act = s ? acts[s.activity_id] : null;
    var slot = per ? slot_(cl.id, t, per) : null;
    var attTaken = per ? att.some(function (r) { return r.class_id === cl.id && Number(r.period) === per; }) : null;
    return {
      id: cl.id, name: cl.name, online: seen > 0 && Date.now() - seen < 20000, last_seen: seen ? new Date(seen).toISOString() : null,
      subject_now: slot ? slot.subject : '', teacher_now: slot ? slot.teacher : '',
      session: s && act ? { id: s.id, status: s.status, status_ar: SESSION_AR[s.status] || s.status, title: act.title || TYPES[act.type], type_ar: TYPES[act.type],
        sent_at: s.sent_at, received_at: s.received_at, started_at: s.started_at, ends_at: s.ends_at, result: parse_(s.result, null), show_results: yes_(s.show_results),
        correct: act.correct === '' ? null : Number(act.correct), options: parse_(act.options, []) } : null,
      behavior_today: { positive: beh.filter(function (r) { return r.class_id === cl.id && r.kind === 'positive'; }).length, negative: beh.filter(function (r) { return r.class_id === cl.id && r.kind !== 'positive'; }).length,
        urgent: beh.filter(function (r) { return r.class_id === cl.id && r.kind === 'urgent'; }).length },
      attendance_now: attTaken,
      absent_today: isSup_(c) ? att.filter(function (r) { return r.class_id === cl.id && r.status === 'absent'; }).length : null,
      plans_today: plans.filter(function (p) { return p.class_id === cl.id; }).length,
    };
  });
  return { now: Date.now(), today: t, period: per, classes: classes, unread: unreadCount_(c),
    plans_pending: isSup_(c) ? rows_('plans').filter(function (p) { return p.status === 'sent'; }).length : 0 };
}

/** روابط الشاشات (مدير النظام فقط). الرابط يحمل مفتاح الشاشة: لا يُنشر خارج جهاز الفصل. */
function displayLinks_(c) {
  if (!isAdmin_(c)) deny_();
  var url = (yes_(setting_('public_display', 'لا')) && setting_('display_url', '')) || appUrl_();
  audit_(c, 'view_display_links', 'all', '');
  return classes_().map(function (cl) {
    var k = displayKey_(cl.id);
    return { id: cl.id, name: cl.name, rotated_at: cl.key_rotated_at, url: k ? url + '?page=display&c=' + encodeURIComponent(cl.id) + '&k=' + encodeURIComponent(k) : '' };
  });
}
/** رابط جديد لشاشة فصل: يبطل الرابط القديم فورًا */
function newDisplayKey_(c, a) {
  if (!isAdmin_(c)) deny_();
  return withLock_(function () {
    var cl = find_('classrooms', 'id', str_(a.class_id, 20)); if (!cl) fail_('فصل غير موجود');
    rotateDisplayKey_(cl.id);
    audit_(c, 'rotate_display_key', cl.id, ''); // المفتاح نفسه لا يُكتب في السجل
    return displayLinks_(c);
  });
}

/**
 * لوحة القيادة (المشرف ومدير النظام): أرقام فعلية من الأوراق ليوم أو مدة، ولفصل أو للكل. لا أرقام تقديرية.
 * كل رقم يحمل وجهته (view + filter) لتنتقل البطاقة إلى التفاصيل.
 */
function dashboard_(c, a) {
  if (!isSup_(c)) deny_();
  var t = today_();
  var to = isDate_(a.to) ? a.to : (isDate_(a.date) ? a.date : t);
  var from = isDate_(a.from) ? a.from : to;
  if (from > to) { var x = from; from = to; to = x; }
  var cid = a.class_id ? str_(a.class_id, 20) : '';
  if (cid && !canClass_(c, cid)) deny_();
  var inRange = function (d) { return d >= from && d <= to; };
  var inClass = function (r) { return !cid || r.class_id === cid; };
  var beh = rows_('behavior').filter(function (r) { return inClass(r) && inRange(r.date); });
  var open = rows_('behavior').filter(function (r) { return inClass(r) && r.kind !== 'positive' && OPEN_STATUSES.indexOf(r.status) > -1; });
  var plans = rows_('plans').filter(function (p) { return inClass(p) && inRange(p.date); });
  var att = rows_('attendance').filter(function (r) { return inClass(r) && inRange(r.date); });
  var count = function (list, f) { return list.filter(f).length; };
  var live = rows_('sessions').filter(function (s) { return inClass(s) && LIVE.indexOf(s.status) > -1; });
  var acts = {}; rows_('activities').forEach(function (x) { acts[x.id] = x; });
  audit_(c, 'view_dashboard', cid || 'all', from + '..' + to);
  return {
    now: Date.now(), today: t, from: from, to: to, class_id: cid, period: periodNow_(),
    plans: { total: plans.length, sent: count(plans, function (p) { return p.status === 'sent'; }), seen: count(plans, function (p) { return p.status === 'seen'; }),
      approved: count(plans, function (p) { return p.status === 'approved'; }), needs_revision: count(plans, function (p) { return p.status === 'needs_revision'; }),
      pending_all: count(rows_('plans'), function (p) { return inClass(p) && p.status === 'sent'; }) },
    attendance: { marks: att.length, present: count(att, function (r) { return r.status === 'present'; }), absent: count(att, function (r) { return r.status === 'absent'; }),
      late: count(att, function (r) { return r.status === 'late'; }), excused: count(att, function (r) { return r.status === 'excused'; }),
      periods_taken: Object.keys(att.reduce(function (m, r) { m[r.date + '|' + r.class_id + '|' + r.period] = 1; return m; }, {})).length },
    behavior: { total: beh.length, positive: count(beh, function (r) { return r.kind === 'positive'; }), followup: count(beh, function (r) { return r.kind === 'followup'; }),
      urgent: count(beh, function (r) { return r.kind === 'urgent'; }), open: open.length, new_: count(open, function (r) { return r.status === 'new'; }),
      urgent_open: count(open, function (r) { return r.priority === 'urgent'; }), clarification: count(open, function (r) { return r.status === 'needs_clarification'; }),
      due: count(open, function (r) { return r.review_date && r.review_date <= t; }) },
    screens: live.map(function (s) { var ac = acts[s.activity_id] || {}; return { class_id: s.class_id, class_name: className_(s.class_id), status: s.status, status_ar: SESSION_AR[s.status], title: ac.title || TYPES[ac.type] || '', type_ar: TYPES[ac.type] || '' }; }),
    unread: unreadCount_(c),
  };
}

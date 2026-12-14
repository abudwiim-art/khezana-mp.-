/**
 * معاينة محلية للواجهات ببيانات اصطناعية فقط: يشغّل الخادم المحاكى ويستبدل google.script.run بطلبات HTTP.
 * node tools/preview.js [port]  ثم افتح http://localhost:PORT/?as=sup  أو ?as=t1  أو ?page=display&c=11-a
 * للمعاينة فقط؛ ليس طريقة نشر.
 */
'use strict';
const http = require('http');
const path = require('path');
const { ready, USERS } = require('../tests/harness');

const fs = require('fs');
// الشعار الرسمي يُمرَّر كما هو من ملفه (PREVIEW_LOGO) دون إعادة رسم؛ لا يُحفظ في المستودع
const files = {};
if (process.env.PREVIEW_LOGO && fs.existsSync(process.env.PREVIEW_LOGO)) files.LOGO = { name: 'logo.jpg', type: 'image/jpeg', bytes: fs.readFileSync(process.env.PREVIEW_LOGO) };
const env = ready(process.env.TARGET || 'src', { files });
const g = env.ctx;
if (files.LOGO) { const r = g.find_('settings', 'key', 'logo_file_id'); if (r) g.update_('settings', r, { value: 'LOGO' }); else g.append_('settings', [{ key: 'logo_file_id', value: 'LOGO', note: '' }]); g.CacheService.getScriptCache().remove('logo'); }
env.state.now = Date.parse(process.env.PREVIEW_NOW || '2026-12-14T06:20:00Z'); // الاثنين 9:20 صباحًا بتوقيت البحرين
seed();

function seed() {
  const sup = env.as('sup'), t1 = env.as('t1'), t2 = env.as('t2');
  const cats = env.must(t1('boot')).categories; const cat = (k, i) => cats.filter((c) => c.kind === k)[i || 0];
  const a = env.students('11-a'), b = env.students('11-b'), c = env.students('11-c');
  const must = env.must;
  must(t1('recordBehavior', { student_id: a[0].id, category_id: cat('positive', 0).id, period: 1 }));
  must(t1('recordBehavior', { student_id: a[1].id, category_id: cat('followup', 1).id, period: 2, description: 'لم يُحضر الكتاب والدفتر للمرة الثانية هذا الأسبوع' }));
  must(t1('recordBehavior', { student_id: b[2].id, category_id: cat('followup', 0).id, period: 2, description: 'تأخر عشر دقائق عن بداية الحصة' }));
  must(t2('recordBehavior', { student_id: c[3].id, category_id: cat('urgent', 1).id, period: 3, description: 'تعليقات متكررة تسخر من زميل أمام الفصل' }));
  must(t2('recordBehavior', { student_id: c[0].id, category_id: cat('positive', 1).id, period: 3 }));
  const marks = {}; a.forEach((s, i) => { marks[s.id] = i === 4 ? 'absent' : i === 5 ? 'late' : 'present'; });
  must(t1('saveAttendance', { class_id: '11-a', period: 2, marks }));
  must(t1('submitPlan', { class_id: '11-a', date: '2026-12-14', period: 3, objective: 'أن يطبّق الطالب أحكام النون الساكنة والتنوين في قراءة صحيحة', opening: 'سؤال: ما الفرق بين الإظهار والإدغام؟', assessment: 'تذكرة خروج من ثلاثة مستويات', attachment: 'https://drive.google.com/file/d/SYNTHETIC/view' }));
  must(t2('submitPlan', { class_id: '11-c', date: '2026-12-14', period: 4, objective: 'أن يستنتج الطالب الفكرة الرئيسة من النص', opening: 'صورة ونقاش قصير' }));
  must(sup('sendActivity', { type: 'mcq', title: 'سؤال بداية الحصة', body: 'كم عدد حروف الإظهار الحلقي؟', options: ['أربعة', 'خمسة', 'ستة'], correct: 2, duration: 3, autostart: true, targets: ['11-a'] }));
  must(sup('sendAnnouncement', { targets: ['11-a', '11-b', '11-c', '11-d'], text: 'نرحب بزوار الإشراف اليوم في الحصة الرابعة', minutes: 240 }));
  ['11-a', '11-b', '11-c'].forEach((cl) => g.CacheService.getScriptCache().put('seen_' + cl, String(env.state.now), 21600));
}

const SHIM = `<script>
(function(){
  var AS = new URLSearchParams(location.search).get('as') || 'sup';
  function runner(ok, fail){ return new Proxy({}, { get: function(_, k){
    if (k === 'withSuccessHandler') return function(f){ return runner(f, fail); };
    if (k === 'withFailureHandler') return function(f){ return runner(ok, f); };
    return function(){ var args = Array.prototype.slice.call(arguments);
      fetch('/rpc', { method:'POST', headers:{'content-type':'application/json'}, body: JSON.stringify({ fn:k, args:args, as:AS }) })
        .then(function(r){ return r.json(); }).then(function(r){ if (r.error) { if (fail) fail(new Error(r.error)); } else if (ok) ok(r.result); })
        .catch(function(e){ if (fail) fail(e); }); };
  }}); }
  window.google = { script: { run: runner(null, null) } };
})();
</script>`;

const ALLOWED_RPC = ['api', 'displayApi'];
http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (req.method === 'POST' && u.pathname === '/rpc') {
    let body = ''; req.on('data', (d) => { body += d; });
    req.on('end', () => {
      const m = JSON.parse(body);
      if (ALLOWED_RPC.indexOf(m.fn) < 0) { res.end(JSON.stringify({ error: 'غير مسموح' })); return; }
      env.state.user = USERS[m.as] || m.as;
      try { const out = g[m.fn].apply(null, m.args); res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ result: out })); }
      catch (e) { res.end(JSON.stringify({ error: String(e.message) })); }
    });
    return;
  }
  const p = {}; u.searchParams.forEach((v, k) => { p[k] = v; });
  if (p.page === 'display' && p.k === 'auto') p.k = g.displayKey_(p.c);
  env.state.user = USERS[p.as || 'sup'];
  let html = g.doGet({ parameter: p }).getContent();
  html = html.replace('<head>', '<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' + SHIM);
  res.setHeader('content-type', 'text/html; charset=utf-8'); res.end(html);
}).listen(Number(process.argv[2]) || 8787, () => console.log('preview on http://localhost:' + (Number(process.argv[2]) || 8787)));

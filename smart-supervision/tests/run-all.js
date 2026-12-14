/** تشغيل كل الاختبارات: node tests/run-all.js [src|dist] */
'use strict';
const fs = require('fs'); const path = require('path');
const target = process.argv[2] || process.env.TARGET || 'src';
const h = require('./harness');
const suites = ['permissions', 'database', 'behavior', 'attendance_plans', 'activities_displays', 'privacy_security', 'ui'];
suites.forEach((s) => {
  try { require('./' + s + '.test.js')(target); }
  catch (e) { h.results.push({ group: s, name: 'تحميل المجموعة', ok: false, err: e.stack }); }
});
let groupName = '';
h.results.forEach((r) => {
  if (r.group !== groupName) { groupName = r.group; console.log('\n## ' + groupName); }
  console.log((r.ok ? '  ✓ ' : '  ✗ ') + r.name + (r.ok ? '' : '\n      ' + r.err));
});
const pass = h.results.filter((r) => r.ok).length, fail = h.results.length - pass;
console.log('\n[' + target + '] النتيجة: ' + pass + ' ناجح · ' + fail + ' فاشل من ' + h.results.length);
fs.writeFileSync(path.join(__dirname, 'results-' + target + '.json'), JSON.stringify({ target, at: new Date().toISOString(), pass, fail, results: h.results }, null, 1));
process.exit(fail ? 1 : 0);

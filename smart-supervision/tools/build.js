/**
 * يبني dist/Code.gs: ملف واحد يحوي كل الكود وكل الصفحات (App وDisplay وStyles) نصوصًا مضمّنة،
 * فيكفي للتثبيت المختصر لصقه وحده في محرر Apps Script (مع appsscript.json اختياريًا).
 * الاستعمال: node tools/build.js
 */
'use strict';
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const gs = ['Code', 'Data', 'Behavior', 'Plans', 'Display', 'Setup'];
const html = ['App', 'Display', 'Styles'];
const pkgVersion = (fs.readFileSync(path.join(root, 'src/Code.gs'), 'utf8').match(/APP_VERSION = '([^']+)'/) || [])[1];
let out = '/**\n * مركز الإشراف الصفي الذكي | مدارس الإيمان – قسم البنين\n' +
  ' * النسخة المجمعة ' + pkgVersion + ': ملف واحد يكفي للتثبيت المختصر. لا تعدّله يدويًا؛ عدّل src/ ثم شغّل: node tools/build.js\n' +
  ' * المحتوى: ' + gs.map((f) => f + '.gs').join('، ') + '، والصفحات ' + html.map((f) => f + '.html').join('، ') + ' مضمّنة في HTML_BUNDLE.\n */\n\n';
for (const f of gs) out += '/* ============ ' + f + '.gs ============ */\n' + fs.readFileSync(path.join(root, 'src', f + '.gs'), 'utf8').trim() + '\n\n';
out += '/* ============ الصفحات المضمّنة ============ */\nvar HTML_BUNDLE = {\n' +
  html.map((f) => '  ' + f + ': ' + JSON.stringify(fs.readFileSync(path.join(root, 'src', f + '.html'), 'utf8'))).join(',\n') + '\n};\n';
fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
fs.writeFileSync(path.join(root, 'dist/Code.gs'), out);
new Function(out); // فحص الصياغة
console.log('dist/Code.gs', (out.length / 1024).toFixed(1) + ' KB');

/** فحوص الواجهة الساكنة: الهوية، الاتجاه، تطابق العمليات، فصل الشاشة عن الإدارة */
'use strict';
const fs = require('fs'); const path = require('path');
const { loadApp } = require('./gas-mock');
const { group, test, eq, ok } = require('./harness');
const SRC = path.join(__dirname, '..', 'src');
const read = (f) => fs.readFileSync(path.join(SRC, f), 'utf8');

module.exports = function (target) {
  const app = read('App.html'), disp = read('Display.html'), css = read('Styles.html');
  const env = loadApp(target); const g = env.ctx;
  group('الواجهة والهوية');

  test('الألوان المعتمدة: كحلي #0B1F4D وأحمر #C62828', () => { ok(css.includes('#0B1F4D')); ok(css.includes('#C62828')); });
  test('لا بنفسجي ولا ذهبي في الواجهات', () => {
    const all = (app + disp + css).toLowerCase();
    ok(!/purple|violet|indigo|gold|#800080|#8e24aa|#673ab7|#ffd700|#d4af37|#c9a227/.test(all));
  });
  test('خط Almarai', () => ok(/Almarai/.test(css) && /Almarai/.test(disp + css)));
  test('اتجاه عربي RTL في الصفحتين', () => { ok(/dir="rtl"/.test(app)); ok(/dir="rtl"/.test(disp)); ok(/lang="ar"/.test(app)); });
  test('متجاوبة (viewport)', () => { ok(/addMetaTag\('viewport'/.test(read('Code.gs'))); ok(/@media/.test(css)); });
  test('كل عملية تستدعيها الواجهة معرّفة على الخادم', () => {
    const ops = Array.from(app.matchAll(/call\('(\w+)'/g)).map((m) => m[1]);
    const missing = [...new Set(ops)].filter((o) => !g.OPS[o]); eq(missing, []);
  });
  test('صفحة الشاشة لا تستدعي واجهة الموظفين', () => { ok(!/\.api\(/.test(disp)); ok(/displayApi/.test(disp)); });
  test('صفحة الشاشة لا تعرض أسماء أو حضورًا أو سلوكًا', () => ok(!/student_name|attendance|behavior|supervisor_notes/.test(disp)));
  test('الشاشة تحفظ آخر حالة وتعيد المحاولة بتباطؤ', () => { ok(/localStorage/.test(disp)); ok(/Math\.min\(30000/.test(disp)); });
  test('الشاشة المُبطلة تمسح حالتها وتتوقف', () => ok(/removeItem\(STORE\)/.test(disp) && /REVOKED/.test(disp)));
  test('منع النقر المزدوج على أزرار الحفظ', () => ok((app.match(/busy\(/g) || []).length >= 8));
  test('تأكيد قبل الإجراءات الحساسة', () => ok((app.match(/confirm\(/g) || []).length >= 2));
  test('حالات فارغة ورسائل تحميل', () => { ok(/function empty\(/.test(app)); ok(/جارٍ التحميل/.test(app)); });
  test('doGet يقدّم الواجهة والشاشة ويهرّب معاملات الرابط', () => {
    const out = g.doGet({ parameter: { page: 'display', c: '11-a"><script>', k: 'x' } }).getContent();
    ok(!out.includes('"><script>'));
  });
  test('عنوان الصفحة عربي', () => ok(/<title>[^<]*[؀-ۿ]/.test(app + disp) || /setTitle\('[^']*[؀-ۿ]/.test(read('Code.gs'))));
};

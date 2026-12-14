/**
 * محاكاة خدمات Google Apps Script في Node، لتشغيل كود src/ أو dist/Code.gs كما هو دون تعديل.
 * تحاكي السلوك الذي يعتمد عليه التطبيق فقط. ليست بديلًا عن الاختبار داخل Google Workspace الفعلي.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

function createEnv(opts) {
  opts = opts || {};
  const state = {
    now: opts.now || Date.parse('2026-12-13T06:00:00Z'), // الأحد 09:00 بتوقيت البحرين (الحصة 3)
    user: '', owner: opts.owner || 'admin@alimans.com',
    outbox: [], mailFail: false, mailQuota: 100, uiResponses: [], uiAlerts: [], triggers: [],
    props: {}, cache: {}, lockBusy: false, books: {}, writes: 0, reads: 0, formulas: 0,
  };
  const RealDate = Date;
  class FakeDate extends RealDate {
    constructor(...a) { if (a.length === 0) super(state.now); else super(...a); }
    static now() { return state.now; }
  }

  /* ===== Sheets ===== */
  let seq = 0;
  function makeBook(name) {
    const id = 'ss' + (++seq) + crypto.randomBytes(8).toString('hex');
    const book = { id, name, sheets: [] };
    const api = {
      getId: () => id, getName: () => book.name, getUrl: () => 'https://docs.google.com/spreadsheets/d/' + id + '/edit',
      getSheets: () => book.sheets.map((s) => s.api),
      getSheetByName: (n) => { const s = book.sheets.find((x) => x.name === n); return s ? s.api : null; },
      insertSheet: (n) => { const s = makeSheet(n, api); book.sheets.push(s); return s.api; },
      deleteSheet: (sa) => { book.sheets = book.sheets.filter((x) => x.api !== sa); },
    };
    book.api = api;
    if (!opts.noDefaultSheet) { const s = makeSheet('Sheet1', api); book.sheets.push(s); }
    state.books[id] = book;
    return api;
  }
  function makeSheet(name, parent) {
    const sh = { name, data: [] };
    const ensure = (r, c) => { while (sh.data.length < r) sh.data.push([]); for (let i = 0; i < r; i++) while (sh.data[i].length < c) sh.data[i].push(''); };
    const lastRow = () => { for (let i = sh.data.length - 1; i >= 0; i--) if (sh.data[i].some((v) => v !== '' && v !== null)) return i + 1; return 0; };
    const lastCol = () => { let m = 0; sh.data.forEach((r) => { for (let j = r.length - 1; j >= 0; j--) if (r[j] !== '') { m = Math.max(m, j + 1); break; } }); return m; };
    function range(r, c, nr, nc) {
      nr = nr || 1; nc = nc || 1;
      const rg = {
        getValues: () => { state.reads++; ensure(r + nr - 1, c + nc - 1); return sh.data.slice(r - 1, r - 1 + nr).map((row) => row.slice(c - 1, c - 1 + nc)); },
        setValues: (vals) => {
          state.writes++;
          if (vals.length !== nr || vals.some((v) => v.length !== nc)) throw new Error('setValues: الأبعاد لا تطابق النطاق');
          ensure(r + nr - 1, c + nc - 1);
          vals.forEach((row, i) => row.forEach((v, j) => {
            let x = v;
            if (typeof x === 'string' && x[0] === "'") x = x.slice(1); // الفاصلة العليا تجعل القيمة نصًا ولا تُخزَّن
            else if (typeof x === 'string' && /^[=+@]/.test(x)) { state.formulas++; x = '#FORMULA:' + x; } // كان سيُنفَّذ صيغةً
            sh.data[r - 1 + i][c - 1 + j] = x;
          }));
          return rg;
        },
        clearContent: () => { ensure(r + nr - 1, c + nc - 1); for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) sh.data[r - 1 + i][c - 1 + j] = ''; return rg; },
        setNumberFormat: () => rg, setFontWeight: () => rg, setBackground: () => rg, setFontColor: () => rg,
      };
      return rg;
    }
    sh.api = {
      getName: () => sh.name, setName: (n) => { sh.name = n; return sh.api; }, getParent: () => parent,
      getRange: (r, c, nr, nc) => range(r, c, nr, nc),
      getLastRow: lastRow, getLastColumn: lastCol,
      getDataRange: () => range(1, 1, Math.max(lastRow(), 1), Math.max(lastCol(), 1)),
      appendRow: (row) => { state.writes++; const r = lastRow() + 1; ensure(r, row.length); row.forEach((v, j) => { sh.data[r - 1][j] = typeof v === 'string' && v[0] === "'" ? v.slice(1) : v; }); return sh.api; },
      setFrozenRows: () => sh.api, setRightToLeft: () => sh.api,
      copyTo: (book) => { const s2 = book.insertSheet(sh.name + ' نسخة'); const rows = lastRow(), cols = lastCol(); if (rows) s2.getRange(1, 1, rows, cols).setValues(sh.data.slice(0, rows).map((x) => x.slice(0, cols).map((v) => (typeof v === 'string' && /^[=+@]/.test(v) ? "'" + v : v)))); return s2; },
      _raw: sh,
    };
    return sh;
  }
  const active = makeBook('مركز الإشراف الصفي، تجربة');
  const SpreadsheetApp = {
    getActiveSpreadsheet: () => active,
    openById: (id) => { const b = state.books[id]; if (!b) throw new Error('not found'); return b.api; },
    openByUrl: (u) => { const m = String(u).match(/\/d\/([\w-]+)/); const b = m && state.books[m[1]]; if (!b) throw new Error('لا يمكن فتح الملف'); return b.api; },
    create: (name) => makeBook(name),
    flush: () => {},
    getUi: () => ({
      alert: (...a) => { state.uiAlerts.push(a.join(' | ')); return 'YES'; },
      prompt: () => { const v = state.uiResponses.shift(); return { getSelectedButton: () => (v === null ? 'CANCEL' : 'OK'), getResponseText: () => v || '' }; },
      showModalDialog: (out, title) => { state.uiAlerts.push(title + ': ' + out.getContent()); },
      createMenu: () => { const m = { addItem: () => m, addSeparator: () => m, addToUi: () => m }; return m; },
      Button: { OK: 'OK', CANCEL: 'CANCEL', YES: 'YES' }, ButtonSet: { OK_CANCEL: 1, YES_NO: 2 },
    }),
  };

  /* ===== خدمات أخرى ===== */
  const Session = { getActiveUser: () => ({ getEmail: () => state.user }), getEffectiveUser: () => ({ getEmail: () => state.owner }) };
  const LockService = { getScriptLock: () => ({ tryLock: () => !state.lockBusy, releaseLock: () => {}, waitLock: () => {} }) };
  const cacheObj = {
    get: (k) => { const e = state.cache[k]; if (!e) return null; if (e.exp < state.now) { delete state.cache[k]; return null; } return e.v; },
    put: (k, v, ttl) => { if (String(v).length > 100000) throw new Error('Argument too large'); state.cache[k] = { v: String(v), exp: state.now + (ttl || 600) * 1000 }; },
    remove: (k) => { delete state.cache[k]; }, removeAll: (ks) => ks.forEach((k) => delete state.cache[k]),
  };
  const CacheService = { getScriptCache: () => cacheObj };
  const PropertiesService = { getScriptProperties: () => ({ getProperty: (k) => (k in state.props ? state.props[k] : null), setProperty: (k, v) => { state.props[k] = String(v); }, getProperties: () => Object.assign({}, state.props) }) };
  const MailApp = {
    sendEmail: (o) => { if (state.mailFail) throw new Error('Service invoked too many times: email'); state.mailQuota--; state.outbox.push(o); },
    getRemainingDailyQuota: () => state.mailQuota,
  };
  const fmt2 = (n) => String(n).padStart(2, '0');
  const Utilities = {
    getUuid: () => crypto.randomUUID(),
    base64Encode: (b) => Buffer.from(b).toString('base64'),
    formatDate: (d, tz, f) => {
      const parts = new Intl.DateTimeFormat('en-GB', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d);
      const g = (t) => parts.find((p) => p.type === t).value;
      return f.replace('yyyy', g('year')).replace('MM', g('month')).replace('dd', g('day')).replace('HH', g('hour')).replace('mm', g('minute'));
    },
  };
  const files = opts.files || {};
  const DriveApp = { getFileById: (id) => { const f = files[id]; if (!f) throw new Error('No item with the given ID could be found'); return { getName: () => f.name, getSize: () => f.bytes.length, getMimeType: () => f.type, getBlob: () => ({ getContentType: () => f.type, getBytes: () => f.bytes }) }; } };
  const ScriptApp = {
    getService: () => ({ getUrl: () => 'https://script.google.com/a/macros/alimans.com/s/TEST/exec' }),
    getProjectTriggers: () => state.triggers.map((t) => ({ getHandlerFunction: () => t.fn, _t: t })),
    deleteTrigger: (t) => { state.triggers = state.triggers.filter((x) => x !== t._t); },
    newTrigger: (fn) => { const t = { fn }; const b = { timeBased: () => b, everyDays: (n) => { t.days = n; return b; }, atHour: (h) => { t.hour = h; return b; }, nearMinute: (m) => { t.minute = m; return b; }, inTimezone: (z) => { t.tz = z; return b; }, create: () => { state.triggers.push(t); return t; } }; return b; },
  };
  const htmlDir = opts.htmlDir;
  function evalTemplate(src, vars) {
    // تحويل مبسط لقوالب HtmlService: <?!= expr ?> بلا تهريب، <?= expr ?> مع تهريب، <? code ?>
    let code = 'var __o="";with(__v){';
    let i = 0;
    const re = /<\?(!=|=)?([\s\S]*?)\?>/g; let m;
    while ((m = re.exec(src))) {
      code += '__o+=' + JSON.stringify(src.slice(i, m.index)) + ';';
      if (m[1] === '!=') code += '__o+=String(' + m[2] + ');';
      else if (m[1] === '=') code += '__o+=__esc(String(' + m[2] + '));';
      else code += m[2];
      i = re.lastIndex;
    }
    code += '__o+=' + JSON.stringify(src.slice(i)) + ';}return __o;';
    const esc = (s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    return new Function('__v', '__esc', code)(vars, esc);
  }
  const out = (html) => { const o = { _title: '', getContent: () => html, setTitle: (t) => { o._title = t; return o; }, addMetaTag: () => o, setXFrameOptionsMode: () => o, setWidth: () => o, setHeight: () => o }; return o; };
  const HtmlService = {
    XFrameOptionsMode: { DEFAULT: 'DEFAULT', ALLOWALL: 'ALLOWALL' },
    createHtmlOutput: (h) => out(h || ''),
    createHtmlOutputFromFile: (name) => { if (!htmlDir) throw new Error('no html dir'); return out(fs.readFileSync(path.join(htmlDir, name + '.html'), 'utf8')); },
    createTemplate: (src) => { const t = { evaluate: () => { const vars = Object.assign({}, t); vars.include = ctx.include; return out(evalTemplate(src, new Proxy(vars, { has: (o, k) => k in o || (typeof k === 'string' && k in ctx), get: (o, k) => (k in o ? o[k] : ctx[k]) }))); } }; return t; },
  };

  const ctx = {
    SpreadsheetApp, Session, LockService, CacheService, PropertiesService, MailApp, Utilities, DriveApp, ScriptApp, HtmlService,
    console: { log: () => {}, error: () => {}, warn: () => {} }, Logger: { log: () => {} }, Date: FakeDate,
  };
  vm.createContext(ctx);
  return { ctx, state, active };
}

/** تحميل التطبيق: target = 'src' (الملفات المنفصلة) أو 'dist' (الملف المجمع وحده) */
function loadApp(target, opts) {
  const root = path.join(__dirname, '..');
  opts = Object.assign({}, opts);
  if (target === 'src') opts.htmlDir = path.join(root, 'src');
  const env = createEnv(opts);
  const files = target === 'dist' ? ['dist/Code.gs'] : ['Code', 'Data', 'Behavior', 'Plans', 'Display', 'Setup'].map((f) => 'src/' + f + '.gs');
  // في Apps Script كل الملفات تتشارك نطاقًا عامًا واحدًا: نجمعها في نص واحد كما يفعل المحرر
  const code = files.map((f) => fs.readFileSync(path.join(root, f), 'utf8')).join('\n;\n');
  vm.runInContext(code, env.ctx, { filename: target });
  return env;
}

module.exports = { createEnv, loadApp };

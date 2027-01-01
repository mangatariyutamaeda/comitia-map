// 2机をまとめて登録し直したとき、置き換えたメモを全部知らせて戻せるか（index.html の本物の関数を切り出して動かす・2027-01-02）
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), vm = require('vm'), path = require('path');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const CL = require('../logic.js');
const cut = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i); assert.ok(i >= 0 && j >= 0, a); return html.slice(i, j); };
function make(items) {
  const b = { CL, items, drafts: {}, spaces: { 'い54a': {}, 'い54b': {} }, autoNote: '', said: [], back: null,
    circleOf: () => null, save() {}, refresh() {}, goTo() {}, showSheet() {}, document: { activeElement: null },
    $: () => ({ value: '', classList: { contains: () => false } }),
    findItem: (k) => b.items.findIndex((x) => x.k === k), say: (t, k, label, fn) => { b.said.push(t); b.back = fn || null; } };
  vm.runInNewContext(cut('function oneCircle', 'var lastRemoved') + cut('function finishReg', "var autoNote = ''"), b);
  return b;
}
const it = (k, memo) => ({ k, memo, done: false, t: 1 });
test('a と b の両方のメモを知らせ、「両方残す」で両方戻る', () => {
  const b = make([it('い54a', '予約3冊'), it('い54b', '色紙')]);
  b.finishReg(['い54a', 'い54b'].map((k) => b.addItem(k, '新刊', '')), '');
  assert.match(b.said[0], /前のメモ「予約3冊」（い54a）・「色紙」（い54b）は置き換えました/);
  b.back();
  assert.deepEqual(b.items.map((x) => x.memo), ['新刊／予約3冊', '新刊／色紙']);
});
test('a だけにメモがあっても知らせる。次の登録には持ち越さない', () => {
  const b = make([it('い54a', '予約3冊')]);
  b.finishReg(['い54a', 'い54b'].map((k) => b.addItem(k, '新刊', '')), '');
  assert.match(b.said[0], /予約3冊/);
  b.finishReg([b.addItem('い54b', '', '')], '');
  assert.doesNotMatch(b.said[1], /置き換えました/); assert.equal(b.back, null);
});

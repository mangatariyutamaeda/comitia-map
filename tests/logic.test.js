// 文字から番号・アカウントを読む部分のテスト（node --test）
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const L = require('../logic.js');

// 本物の配置（spaces.js）で ok を作る
const box = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'spaces.js'), 'utf8'), box);
const D = box.window.COMITIA_DATA;
const spaces = {}, desks = {};
D.spaces.forEach((s) => {
  const no = (s[2] < 10 ? '0' : '') + s[2];
  spaces[s[1] + no + s[3]] = { e: !!s[8] };
  desks[s[1] + no] = true;
});
const ok = (k) => !!(spaces[k] || desks[k]) && !(spaces[k] && spaces[k].e);
const circleName = (k) => (D.circles[k] ? D.circles[k][0] : '');
const ctx = { ok, circleName, penIndex: L.buildPenIndex(D.circles) };

test('スペース番号をそろえる（全角・カタカナ・英字・1桁・a/b 無し）', () => {
  assert.equal(L.normalize('む56b'), 'む56b');
  assert.equal(L.normalize('ム56B'), 'む56b');
  assert.equal(L.normalize('む 5 6 ｂ'), 'む56b');
  assert.equal(L.normalize('o39b'), 'Ｏ39b');
  assert.equal(L.normalize('Ｏ-39b'), 'Ｏ39b');
  assert.equal(L.normalize('あ1a'), 'あ01a');
  assert.equal(L.normalize('あ12'), 'あ12');
  assert.equal(L.normalize('あ123'), null);
  assert.equal(L.normalize('漢12a'), null);
  assert.equal(L.normalize(''), null);
});

test('X のアカウントを読む（@id・URL・id だけ）', () => {
  assert.equal(L.parseX('@abc_123'), 'abc_123');
  assert.equal(L.parseX('https://x.com/abc_123'), 'abc_123');
  assert.equal(L.parseX('twitter.com/#!/abc'), 'abc');
  assert.equal(L.parseX('abc'), 'abc');
  assert.equal(L.parseX('a'), null);
  assert.equal(L.parseX('む56b'), null);
});

test('X の投稿の URL を読む（番号が短い初期の投稿も）', () => {
  assert.deepEqual(L.parsePost('https://x.com/foo/status/1234567890123456789?s=20'),
    { id: 'foo', sid: '1234567890123456789', url: 'https://x.com/foo/status/1234567890123456789' });
  assert.equal(L.parsePost('https://twitter.com/foo/statuses/20').sid, '20');
  assert.equal(L.parsePost('https://x.com/foo'), null);
});

test('文の中のスペース番号を拾う（配置に無い・空き・a/b 無しの誤読は採らない）', () => {
  assert.deepEqual(L.findSpaces('COMITIA158 あ01a でお待ちしてます', ok).map((c) => c.k), ['あ01a']);
  assert.deepEqual(L.findSpaces('東1 ア-1b です', ok).map((c) => c.k), ['あ01b']);
  for (const t of ['新刊です B5/32p', '新刊 A5 40P 500円', '(A5/28P)']) assert.deepEqual(L.findSpaces(t, () => true).map((c) => c.k), [], t); // 本の大きさ
  assert.equal(L.findSpaces('A5a です', () => true).length, 1);
  assert.deepEqual(L.findSpaces('き49a', ok).map((c) => c.k), []); // 空き
  assert.deepEqual(L.findSpaces('あと2日', ok).map((c) => c.k), []); // a/b 無し・前がかな
  assert.deepEqual(L.findSpaces('あ02日', ok).map((c) => c.k), []); // a/b 無し・後ろが漢字
});

test('表示名から番号と @ のうしろを除く', () => {
  assert.equal(L.cleanName('浦＠コミティア あ01a', 'あ01a'), '浦');
  assert.equal(L.cleanName('浦 / あ01a', 'あ01a'), '浦');
  assert.equal(L.cleanName('あ01a', 'あ01a'), 'あ01a');
});

test('投稿から1つ選ぶ: a/b つき・表示名・一覧の名前が文にあるものを上に', () => {
  const c = L.pickSpace('浦', 'COMITIA158 あ01a に出ます。EDVL です', ctx);
  assert.equal(c.k, 'あ01a');
  assert.equal(c.from, '投稿の文');
  const c2 = L.pickSpace('浦 あ01b', 'い02a も見てね', ctx);
  assert.equal(c2.k, 'あ01b'); // 表示名の a/b つきが勝つ
});

test('番号が無いときは表示名の作家名で当てる', () => {
  const c = L.pickSpace('かなめなか＠コミティア', '新刊できました', ctx);
  assert.equal(c.k, 'あ02a');
  assert.equal(c.from, '作家名');
  assert.equal(L.pickSpace('だれでもない', '新刊', ctx), null);
});

test('元に戻す: 登録し直したブースのメモと「行った」をどちらも捨てない', () => {
  const m = (a, b, d) => L.mergeBack({ k: 'あ01a', memo: a, done: false, t: 2 }, { k: 'あ01a', memo: b, done: !!d, t: 1 }, '一覧の名前');
  assert.deepEqual(m('一覧の名前', '新刊2冊', true), { k: 'あ01a', memo: '新刊2冊', done: true, t: 2 }); // 自動の名前より手のメモ
  assert.equal(m('差し入れ', '一覧の名前').memo, '差し入れ');
  assert.equal(m('差し入れ', '新刊2冊').memo, '差し入れ／新刊2冊');
  assert.equal(m('差し入れ／新刊2冊', '新刊2冊').memo, '差し入れ／新刊2冊'); // もう一度戻しても増えない
  assert.equal(m('', '').memo, '');
});

test('全ブースOFF を2回しても、1回目に消した分が控えに残る（同じブースはメモを合わせる）', () => {
  const x = (k, memo, done) => ({ k, memo, done: !!done, t: 1 });
  const b = L.mergeBackup([x('あ01a', '新しいメモ'), x('い02b', '')], [x('あ01a', '前のメモ', true), x('う03a', '残す')], () => '');
  assert.deepEqual(b.map((i) => [i.k, i.memo, i.done]), [['あ01a', '新しいメモ／前のメモ', true], ['い02b', '', false], ['う03a', '残す', false]]);
  assert.equal(L.mergeBackup([x('あ01a', '')], null, () => '').length, 1);
});

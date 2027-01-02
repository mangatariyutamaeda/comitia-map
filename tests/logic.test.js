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
  // 持ち主の載らない形。「@i」の投稿と読まない
  for (const u of ['https://x.com/i/status/20', 'https://x.com/i/web/status/20?s=20', 'https://twitter.com/i/web/status/20'])
    assert.deepEqual(L.parsePost(u), { id: '', sid: '20', url: 'https://x.com/' + 'i/status/20' });
  assert.equal(L.parsePost('https://x.com/iori/status/20').id, 'iori');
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

test('英字＋数字だけのもの（R18・P24・B2）は、裏付けが無ければ番号と読まない（2026-12-31）', () => {
  const pick = (name, text) => (L.pickSpace(name, text, ctx) || {}).k || null;
  assert.equal(pick('だれか', '新刊できました！【R18】28P 500円'), null);
  assert.equal(pick('だれか', '新刊 P24 です'), null);
  assert.equal(pick('だれか', 'A3ポスター と B2 / A2 パネル'), null);
  assert.equal(pick('だれか', '【R18】COMITIA158 東1 む56 新刊'), 'む56');
  assert.equal(pick('だれか', 'COMITIA158 スペースは む56 です。R18 28P'), 'む56');
  assert.equal(pick('だれか', 'スペース「R18」にいます'), 'Ｒ18');
  assert.equal(pick('だれか', 'R18a にいます'), 'Ｒ18a');
  assert.equal(pick('Auspicia-妖精の棲む森-', 'R18、新刊あり'), 'Ｒ18b'); // b だけがこの名前のサークル（2027-01-01 a/b も決める）
  assert.equal(pick('かなめなか', '新刊【R18】28P'), 'あ02a'); // 作家名の照合に進む
});

test('番号のあとに「です」「にて」が続く・横棒の種類が違う', () => {
  const find = (t) => L.findSpaces(t, ok).map((c) => c.k);
  for (const t of ['スペースはむ56です', '東1 む56にて', 'む−56 です', 'む‐56']) assert.deepEqual(find(t), ['む56'], t);
  for (const t of ['あと2日', '残りは2です', '友達と2で', '猫 と 2 匹']) assert.deepEqual(find(t), [], t);
});

test('同じ作家名の別の人は、どちらとも決めない', () => {
  const c = L.pickSpace('さくら', '新刊です', ctx);
  assert.equal(c.k, null);
  assert.deepEqual([...c.maybe], ['あ16a', 'つ06b']);
});

test('入力欄: 2スペース・ホールの名前つき・横棒の種類', () => {
  assert.deepEqual(L.readSpaces('む56ab'), ['む56a', 'む56b']);
  assert.deepEqual(L.readSpaces('Ａ01ab'), ['Ａ01a', 'Ａ01b']);
  for (const t of ['東1 む56b', '東1ホール む56b', 'む−56b', 'む‐56b', 'む56b']) assert.deepEqual(L.readSpaces(t), ['む56b'], t);
  assert.deepEqual(L.readSpaces('abc'), []);
  assert.deepEqual(L.readSpaces('よ14'), ['よ14']);
});

test('読み直しの2回目: 「作家名@番号」・時刻や人数・「No.」', () => {
  const p = (name, text) => L.pickSpace(name, text, ctx);
  const c = p('井上 岳@R40', '新刊です');
  assert.equal(c.k, 'Ｒ40b', JSON.stringify(c)); // 本人（空白を詰めた「井上岳」）。も15b の別の井上さんにしない
  assert.equal(p('どこにもいない人@R40', '新刊です').k, 'Ｒ40');
  assert.equal(p('どこにもいない人', '【R18】新刊 28P'), null);
  const find = (t) => L.findSpaces(t, ok).map((x) => x.k);
  for (const t of ['COMITIA158は13です', '東ホールの12 時から', 'スペースに3 人います', 'ブースに2 人']) assert.deepEqual(find(t), [], t);
  for (const t of ['【スペース】R18', 'スペースNo.R18', 'スペースNo：R18']) assert.equal((p('x', t) || {}).k, 'Ｒ18', t);
  assert.equal(p('x', '東1【R18】新刊'), null);
  assert.deepEqual(find('スペースは の12 です'), ['の12']);
  for (const [t, k] of [['東1は06', 'は06'], ['COMITIA158 東1と01', 'と01'], ['スペースはと01です', 'と01'], ['スペース番号はと01', 'と01'], ['東2【O39】', 'Ｏ39'], ['東7→A01', 'Ａ01']]) assert.deepEqual(find(t), [k], t);
  assert.deepEqual(find('新刊「夏」は3です'), []);
});

test('日付・時刻・ページ数・割引・本の大きさを机の番号と読まない（別の人の机に登録していた・2027-01-01）', () => {
  const read = (t) => { const c = L.pickSpace('山田', t, { ok, circleName: () => '', penIndex: {} }); return c && c.k; };
  for (const t of ['開催日は12/13(日)', '開場は11:00です', '今日の12:00に', '新刊は36P/500円', '既刊も10%引き', '価格は1,000円', '配置は12/13発表']) assert.equal(read(t), null, t);
  assert.equal(read('当日は12/13 COMITIA158 東1 む56 で参加'), 'む56');
  assert.equal(read('む56 B5 32P 500円'), 'む56');
  assert.equal(read('スペースは む56 A5/40P'), 'む56');
  assert.equal(read('東2 む56b\nBOOTHでも通販'), 'む56b');
  assert.equal(read('む56b2冊'), 'む56b');
  // 読めていた番号はそのまま
  for (const t of ['東3 は06/07', '東3 は06 P24', '東1は06', 'スペースはは06']) assert.equal(read(t), 'は06', t);
});

test('入力欄の「あ1-2」を あ12 にしない・x.com で終わる別のサイトを X と読まない（2027-01-01）', () => {
  assert.deepEqual(L.readSpaces('あ1-2'), []);
  assert.deepEqual(L.readSpaces('む-56b'), ['む56b']);
  assert.deepEqual(L.readSpaces('む5 6b'), ['む56b']);
  assert.equal(L.parseX('https://www.dropbox.com/s/abc'), null);
  assert.equal(L.parsePost('https://dropbox.com/abc/status/123'), null);
  for (const u of ['https://x.com/abc', 'x.com/abc', 'https://mobile.twitter.com/abc', 'www.x.com/abc']) assert.equal(L.parseX(u), 'abc', u);
});

test('助詞につながった数・2つの番号・ほかの回を、机の番号と取り違えない（2027-01-01）', () => {
  const read = (t) => { const c = L.pickSpace('山田', t, { ok, circleName: () => '', penIndex: {} }); return c && (c.k || [...c.maybe].join('/')); };
  for (const [t, k] of [
    ['新刊は3！東2 む56', 'む56'], ['ニーアの2B本出します！東2 む56b', 'む56b'], ['既刊1と2、3 あります 東2 む56', 'む56'], ['新刊は2＋既刊3 東2 む56', 'む56'],
    ['新刊は44 pages', null], ['鉛筆は2Bです', null],
    ['友人の新刊は あ01a で委託、私は 東2 む56b です', 'む56b'], ['隣のあ01aさんもよろしく！スペースは東2 む56b', 'む56b'], ['あ01a と む56b にいます', 'あ01a/む56b'],
    ['む56a・む56b の2スペース', 'む56a'],
    ['東1 む56で参加します', 'む56'], ['東2 む56に配置されました', 'む56'], ['スペースはむ56で申し込みました', 'む56'], ['スペースはむ56になります', 'む56'], ['配置は東2む56でした', 'む56'],
    ['C107 2日目 東ヒ12b と COMITIA158 む56b', 'む56b'], ['C107 2日目 東ヒ12b', null], ['と46b です', 'と46b'],
  ]) assert.equal(read(t), k, t);
  assert.equal(L.otherEvent('COMITIA159 東2 む56b で参加します', 158), '159');
  assert.equal(L.otherEvent('コミティア１５９', '158'), '159');
  for (const t of ['COMITIA158 む56b。次は COMITIA159', 'む56b です', 'COMITIA む56b']) assert.equal(L.otherEvent(t, 158), '', t);
});

test('表示名の空白: 「姓 名」は詰めて照らす。切れ端だけが同じなら登録せずに候補で出す（2027-01-01）', () => {
  const p = (n) => L.pickSpace(n, '新刊できました', ctx);
  assert.equal(p('井上 岳').k, 'Ｒ40b');
  assert.equal(p('井上 岳＠コミティア158').k, 'Ｒ40b');
  const c = p('井上 花子'); assert.equal(c.k, null); assert.ok(c.maybe.includes('も15b'));
});

test('きょうの直しの読み直し: 前の回に触れただけの投稿・値段や部数・つなぎの言葉のあとの番号（2027-01-01）', () => {
  const read = (t) => { const c = L.pickSpace('山田', t, { ok, circleName: () => '', penIndex: {} }); return c && (c.k || [...c.maybe].join('/')); };
  for (const t of ['COMITIA157で出した本も持っていきます！東2 む56b です', 'コミティア 500円の新刊、東2 む56b', 'ティア 300部刷りました 東2 む56b', 'C107の新刊も持っていきます！東2 む56b', 'C107で出した本の再販あります 東2む56b']) {
    assert.equal(L.otherEvent(t, 158), '', t); assert.equal(read(t), 'む56b', t);
  }
  assert.equal(L.otherEvent('COMITIA157 東2 む56b で参加します', 158), '157');
  for (const t of ['コミティア158と46b', '当日と46bにいます', '明日と46bです']) assert.equal(read(t), 'と46b', t);
  assert.ok(!L.pickSpace('山田', '明日と46bです', { ok, circleName: () => '', penIndex: {} }).k, '決めずに聞く');
});

test('ブースの登録: a と b が別のサークルの机はまとめない。同じサークルならメモを両方残す（2027-01-01 の読み直し）', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8'), cut = (a, b) => html.slice(html.indexOf(a), html.indexOf(b));
  const run = (circles, items, calls) => {
    const c = { CL: L, circles, spaces: { む56a: {}, む56b: {} }, items, drafts: {}, save() {}, refresh() {}, Date, String };
    vm.createContext(c);
    vm.runInContext(html.slice(html.indexOf('function circleOf('), html.indexOf('\n}\n', html.indexOf('function circleOf(')) + 3) + '\nfunction findItem(k){ for (var i = 0; i < items.length; i++) if (items[i].k === k) return i; return -1; }\n' + cut('// その机が1つのサークルのものか', 'var lastRemoved'), c);
    calls.forEach((a) => c.addItem(...a)); return c.items.map((x) => x.k + ':' + x.memo);
  };
  const two = { む56a: ['反芻志向'], む56b: ['赤い氷'] }, one = { む56a: ['同じ'], む56b: ['同じ'] };
  assert.deepEqual(run(two, [{ k: 'む56a', memo: 'Aの新刊' }], [['む56', '差し入れ']]), ['む56a:Aの新刊', 'む56:差し入れ']);
  assert.deepEqual(run(two, [{ k: 'む56', memo: '佐藤' }], [['む56b', '', '鈴木']]), ['む56:佐藤', 'む56b:鈴木']);
  assert.deepEqual(run(two, [{ k: 'む56', memo: 'a: 反芻志向／b: 赤い氷' }], [['む56b', '']]), ['む56b:赤い氷']);
  assert.deepEqual(run(one, [{ k: 'む56a', memo: 'Aの新刊' }], [['む56', '差し入れ']]), ['む56a:差し入れ／Aの新刊']);
  assert.deepEqual(run(one, [{ k: 'む56', memo: '佐藤' }], [['む56b', '', '鈴木']]), ['む56b:佐藤']);
});

test('ほかの催しの番号は登録せずに聞く。この回の番号が別にあればそちらを採る（BP-11・2027-01-01）', () => {
  const ask = { ok, circleName: () => '', penIndex: {}, event: '158' };
  const go = (name, text) => { const c = L.pickSpace(name, text, ask); return c && (c.k || (c.other ? '別:' : '候補:') + [...c.maybe].join('/')); };
  for (const [t, k] of [
    ['【C107】\n12/31(水) 東ヒ12b でお待ちしてます', 'ひ12b'], ['冬コミ 東ヒ12b です', 'ひ12b'], ['コミックマーケット107 2日目 東6 ヒ12b', 'ひ12b'],
    ['関西コミティア76 D-12a で参加します', 'Ｄ12a'], ['文学フリマ東京41 スペースは そ-23 です', 'そ23'], ['COMITIA158ありがとうございました！次回COMITIA159は む12b です', 'む12b'],
  ]) assert.ok([null, '別:' + k].includes(go('山田', t)), t + ' → ' + go('山田', t));
  assert.equal(go('山田@12/31 東ヒ12b', 'COMITIA158 東2 む56b です'), 'む56b');
  for (const t of ['C107お疲れ様でした！次は東2 む56b です', '冬コミありがとうございました！\nCOMITIA158 東2 む56b', 'コミケ107の新刊も持っていきます！東2 む56b', 'コミティア 50部だけの本です 東2 む56b', '12/13 東2 む56b です', '通販は12/31まで！東2 む56b です', '12/29に入稿しました！当日は東2 む56b', '12/30(水)まで受付 東2 む56b']) assert.equal(go('山田', t), 'む56b', t);
  assert.equal(L.pickSpace('山田', '冬コミ 東む56b 見本堂', { ...ask, circleName: (k) => (k === 'む56b' ? '見本堂' : '') }).k, 'む56b', '名前が一致すれば本人の机');
});

test('端末の控え（sw.js）の logic.js の番号は、画面が読む番号と同じ（2027-01-01）', () => {
  const read = (f) => /logic\.js\?v=(\d+)/.exec(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'))[1];
  assert.equal(read('sw.js'), read('index.html'));
});

test('a/b の無い番号は、表示名が片方のサークルとだけ合えば、その a/b に決める（隣の人の X を並べない・2027-01-01）', () => {
  const ctx = { ok, circleName, penIndex: L.buildPenIndex(D.circles), event: 158 };
  const b = D.circles['あ56b'][0].match(/（([^（）]*)）\s*$/)[1];
  assert.equal(L.pickSpace(b, '東3 あ56', ctx).k, 'あ56b');
  assert.equal(L.pickSpace('だれか', '東3 あ56', ctx).k, 'あ56');
  assert.equal(L.sameName('だれかさん @zz', 'めいどいんぱんちゅ（山田）'), false);
  assert.equal(L.sameName('山田@い02b @zz', 'めいどいんぱんちゅ（山田）'), true);
});

test('データ作りの台本は、どのエリアにも入らない机があれば止まる（2027-01-01）', () => {
  const { execFileSync } = require('node:child_process');
  const run = (dx) => execFileSync('python3', ['-B', '-c', `
import sys, json, os, tempfile
sys.path.insert(0, ${JSON.stringify(path.join(__dirname, '..', 'tools'))})
import build_data as b
D = json.loads(open(${JSON.stringify(path.join(__dirname, '..', 'spaces.js'))}, encoding="utf-8").read().split("window.COMITIA_DATA=", 1)[1].rstrip().rstrip(";"))
b.decode_const = lambda p: [[["C158", s[1], "%02d" % s[2], s[3], 0, 0, s[0], s[4] + ${dx}, s[5], s[6], s[7], s[8]] for s in D["spaces"]]]
d = tempfile.mkdtemp(); l = os.path.join(d, "l.html")
rows = "".join("<tr><td>%s</td><td>%s</td></tr>" % (k, '<a href="https://shop.wix.com/mybooks">x</a>') for k in D["circles"])
open(l, "w", encoding="utf-8").write("<title>158参加サークルリスト</title>" + rows)
sys.argv = ["x", "--const", "c", "--const-url", "/158_x", "--list", l, "--out", os.path.join(d, "o.js")]
try: b.main()
except SystemExit as e: print("止まった", e)
`], { encoding: 'utf8' });
  const good = run(0);
  assert.match(good, /エリアごとの数/); assert.doesNotMatch(good, /止まった/); assert.match(good, /X つき 0 /);
  assert.match(run(1700), /止まった.*どのエリアのタブにも入らない/);
});

// 2027-01-02 の通し読み
test('ほかの催しの名前が番号の後ろ・西や南のホール・地方のコミティア・ほかの即売会なら登録せずに聞く', () => {
  const ask = { ok, circleName: () => '', penIndex: {}, event: 158, eastOnly: true };
  const go = (n, t) => { const r = L.pickSpace(n, t, ask); return r && r.k; };
  for (const [n, t] of [['見本', '東ヒ12b（C107）でお待ちしてます'], ['見本', '東ヒ12b です！冬コミ2日目'], ['見本@東ヒ12b C107', '新刊です'], ['見本＠日曜西れ12b', '新刊です'], ['見本', '南2 む12b です'],
    ['見本', '12月30日(火) 東ヒ12b です'], ['見本', '関西コミティア D-12a で参加します'], ['見本', 'J庭 む12b です'], ['見本', '例大祭 む12b です'], ['見本', 'スパコミ 東1 む12b です']]) assert.equal(go(n, t), null, n + ' ' + t);
  for (const t of ['東2 む56b です！C107の新刊も', '東2 む56b です。冬コミも出ます', 'COMITIA158 東2 む56b です。冬コミ2日目も', '通販は12月31日まで！東2 む56b', 'C107お疲れ様でした、次は東2 む56b です', 'COMITIA157ありがとうございました！次は12/13、東2 む56b です']) assert.equal(go('見本', t), 'む56b', t);
  assert.equal(L.otherEvent('COMITIA157ありがとうございました！次は東2 む56b です', 158), '');
});

test('「お隣は○○さん」で、隣の別のサークルの机を登録しない。同じサークルの2机は今までどおり', () => {
  const two = { ok, circleName: (k) => ({ あ01a: '見本堂', あ01b: '見本屋', む56a: '大きい堂', む56b: '大きい堂' })[k] || '', penIndex: {}, event: 158 };
  const r = L.pickSpace('見本', 'お隣は あ01a さん！自分は あ01b です', two);
  assert.equal(r.k, 'あ01b');   // お隣と書いた番号は外し、本人の机に決まる（2027-01-02）
  const r2 = L.pickSpace('見本', 'あ01a と あ01b です', two);
  assert.equal(r2.k, null); assert.deepEqual(r2.maybe, ['あ01a', 'あ01b']);
  assert.equal(L.pickSpace('見本', 'む56a・む56b の2スペース', two).k, 'む56a');
});

test('端末の控え: 新しいページは、その logic.js を控えられたときだけ控える。503 なら控えを出す', async () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8'), on = {}, kept = new Map();
  const abs = (k) => new URL(typeof k === 'string' ? k : k.url, 'https://e.test/m/').href;
  const box2 = { match: async (k) => { const r = kept.get(abs(k)); return r && r.clone(); }, put: async (k, r) => { kept.set(abs(k), r); }, addAll: async () => {},
    add: async (k) => { const r = await net(abs(k)); if (!r.ok) throw new Error('x'); kept.set(abs(k), r); } };
  let net;
  vm.runInNewContext(src, { self: { addEventListener: (n, f) => { on[n] = f; }, location: { origin: 'https://e.test' }, skipWaiting() {} }, caches: { open: async () => box2, match: box2.match }, fetch: (r) => net(abs(r)), URL, Promise, setTimeout, clearTimeout });
  const open = async () => { const w = []; let out; on.fetch({ request: { method: 'GET', url: 'https://e.test/m/', mode: 'navigate' }, waitUntil: (p) => w.push(p), respondWith: (p) => { out = p; } }); const t = await (await out).text(); for (let i = 0; i < w.length; i++) await w[i]; return t; };
  const page = (v) => `<script src="logic.js?v=${v}">`, home = 'https://e.test/m/';
  kept.set(home, new Response(page(1))); kept.set(home + 'logic.js?v=1', new Response('1'));
  net = async (u) => { if (u === home) return new Response(page(2)); throw new Error('弱い電波'); };
  assert.equal(await open(), page(2)); assert.equal(await kept.get(home).clone().text(), page(1), 'logic.js が届かなければ前のページを残す');
  net = async (u) => new Response(u === home ? page(2) : '2');
  await open(); assert.equal(await kept.get(home).clone().text(), page(2)); assert.ok(kept.has(home + 'logic.js?v=2'));
  net = async () => new Response('混み合っています', { status: 503 });
  assert.equal(await open(), page(2));
});

// 2027-01-02 の通し読み（2回目）
test('友人・委託先の番号と、表示名の作家の机と違う番号は、本人の机として登録しない', () => {
  const ask = { ...ctx, event: 158, eastOnly: true }, go = (n, t) => L.pickSpace(n, t, ask) || {};
  const r = go('見本', '友人の す28a さんに新刊を委託しています！'); assert.ok(!r.k); assert.deepEqual([...r.maybe], ['す28a']);
  assert.equal(go('見本', 'スペースは あ01b です！見本書房（す28a）さんにも委託').k, 'あ01b');
  assert.equal(go('かなめなか', '友人の す28a に委託').k, 'あ02a');
  assert.ok(!go('かなめなか', '東2 す28a です').k, '作家名の机と食い違えば聞く');
  assert.equal(go('かなめなか', '東1 あ02a です').k, 'あ02a');
  // 本人の番号のあとの「委託」「様々」「さんかく」は、相手の番号のしるしではない
  for (const t of ['COMITIA158 む56b\n委託：メロンブックス', 'む56b 委託もあります', 'む56b 様々な新刊', 'む56b さんかくの本', 'む56bさんかくの本']) assert.equal(go('見本', t).k, 'む56b', t);
  for (const t of ['す28aさんの隣です', '新刊は す28a に委託', '見本書房（す28a）様にて委託', 'す28aさん\nよろしく']) assert.ok(!go('見本', t).k, t);
  // 自分の番号のすぐ後ろの「委託あります」は、自分の机の話（2027-01-02）
  for (const t of ['COMITIA158 東2 む56b 委託あります', '【COMITIA158】む56b\n委託本もあります', 'む56b 新刊委託もしています']) assert.equal(go('見本', t).k, 'む56b', t);
  // コミケの番号と並べた投稿は、コミティアの番号だけを取る（回の数字が無くても）
  for (const t of ['冬コミは東ヒ12b、コミティアはむ56bです', '12/13コミティア む56b、12/30コミケ 東ヒ12b']) assert.equal(go('見本', t).k, 'む56b', t);
  assert.equal(go('見本@冬コミ東ヒ12b/ティアむ56b', '新刊です').k, 'む56b');
  for (const t of ['コミティアありがとう！次は東ヒ12b です（C107）', '関西コミティア む56b です']) assert.ok(!go('見本', t).k, t);
});

test('年つき・点区切りの日付、「ティア159」、インテックス大阪、「好きな2Bの」を、この回の机と読まない', () => {
  const ask = { ok, circleName: () => '', penIndex: {}, event: 158, eastOnly: true }, go = (t) => (L.pickSpace('見本', t, ask) || {}).k || null;
  for (const t of ['2026/12/31(木) 東ヒ12b', '12.31 東ヒ12b', 'COMITIA158お疲れ様でした！次回ティア159は東2 む12b', '1/10 インテックス大阪 6号館A む12b', '好きな2Bのイラスト描きました', '新しい2Bの鉛筆']) assert.equal(go(t), null, t);
  for (const t of ['通販は2026/12/31まで！東2 む56b', 'スペースは む56b', '当日は む56b', '東2む56b']) assert.equal(go(t), 'む56b', t);
});

test('本の題・お品書き・原稿の進み（漢字＋かな＋数字）を机の番号と読まない（2027-01-02）', () => {
  const ask = { ok: () => true, circleName: (k) => (/^う02/.test(k) ? '犬と両思い2' : ''), penIndex: {}, event: 158, eastOnly: true }, go = (t, n = '見本') => (L.pickSpace(n, t, ask) || {}).k || null;
  for (const t of ['コミティア158 お品書き1/2です', 'コミティア158お品書き①', '新刊『片思い2』のサンプルです！スペースは後日お知らせします', 'コミティア158の新刊「魔法使い3」できました', '「夏祭り4」再販します', 'コミティア原稿 下描き12/24 終わった', 'コミティア原稿 ペン入れ12/24']) assert.equal(go(t), null, t);
  for (const t of ['む56 です！新刊『片思い2』', '東む56 です', 'スペースは む56', '東2 む56 です']) assert.equal(go(t), 'む56', t);
});

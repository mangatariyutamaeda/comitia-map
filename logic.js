// 文字から番号・アカウントを読む部分（画面に依らない・tests/logic.test.js で確かめる）
// 画面（index.html）では window.ComitiaLogic、node では require('./logic.js') で使う。
(function(root){
'use strict';

// 「む56b」「Ｏ39b」の形にそろえる（全角・半角・カタカナ・a/b 無しも通す）
function normalize(raw){
  var s = String(raw || '').normalize('NFKC');
  if (/\d\s*[\-ー－・‐‑–—―−]\s*\d/.test(s)) return null;   // 「あ1-2」を あ12 と読まない（2027-01-01）
  s = s.replace(/[\s\-ー－・‐‑–—―−]/g, '');
  s = s.replace(/[ァ-ヶ]/g, function(c){ return String.fromCharCode(c.charCodeAt(0) - 0x60); });
  var m = s.match(/^([ぁ-ゖA-Za-z])(\d{1,2})([abAB])?$/);
  if (!m) return null;
  var b = m[1];
  if (/[A-Za-z]/.test(b)) b = String.fromCharCode(b.toUpperCase().charCodeAt(0) + 0xFEE0);
  return b + (m[2].length === 1 ? '0' + m[2] : m[2]) + (m[3] ? m[3].toLowerCase() : '');
}

// 入力欄の番号。頭の「東1」などを外し、「む56ab」（2スペース）は a と b の2件にする。読めなければ空
function readSpaces(raw){
  var s = String(raw || '').normalize('NFKC').replace(/^\s*[東西南北]\s*\d{0,2}\s*(?:ホール)?[\s\-・:]*(?=\S)/, '');
  var two = s.match(/^(.*\d)\s*ab$/i), k = normalize(two ? two[1] : s);
  return !k ? [] : two ? [k + 'a', k + 'b'] : [k];
}

// X のアカウント（@id・x.com/… ・twitter.com/… ・id だけ）
function parseX(raw){
  var s = String(raw || '').trim().normalize('NFKC');
  var m = s.match(/(?:^|[^A-Za-z0-9\-])(?:twitter|x)\.com\/(?:#!\/)?@?([A-Za-z0-9_]{1,15})/i) || s.match(/^@([A-Za-z0-9_]{1,15})$/) || s.match(/^([A-Za-z0-9_]{2,15})$/);
  return m ? m[1] : null;
}

// X の投稿の URL（番号が短い初期の投稿も）。「x.com/i/status/…」「x.com/i/web/status/…」は持ち主の載らない形で、id は空（持ち主は投稿を読んで知る・2027-01-01）
function parsePost(raw){
  var m = String(raw || '').normalize('NFKC').match(/(?:^|[^A-Za-z0-9\-])(?:twitter|x)\.com\/(?:#!\/)?@?([A-Za-z0-9_]{1,15})\/(?:web\/)?status(?:es)?\/(\d{1,25})/i);
  return m ? {id: m[1].toLowerCase() === 'i' ? '' : m[1], sid: m[2], url: 'https://x.com/' + m[1] + '/status/' + m[2]} : null;
}

function normName(t){ return String(t || '').normalize('NFKC').toLowerCase().replace(/[\s　・.\-_]/g, ''); }

// 投稿の名前（表示名 @id）が、一覧の名前（サークル名（作家名））と同じ人らしいか
function sameName(who, listed){
  var w = normName(who), m = String(listed || '').match(/^(.*?)（([^（）]*)）\s*$/);
  return [m ? m[1] : listed].concat(m ? m[2].split(/[、,，\/／&＆]/) : []).some(function(p){ var n = normName(p); return n.length >= 2 && w.indexOf(n) >= 0; });
}

// 番号の直前に来る言葉（カタカナはひらがなにそろえたあとの形）
// 「C107の新刊も持っていきます！東2 む56b」「C107で出した本の再販 東2 む56b」は、前の回に触れただけ（2027-01-01）
var COMIKET = /(?:^|[^A-Za-z])c1\d\d(?!\d)(?!\s*(?:の(?:新刊|既刊|本)|で(?:出し|頒布し|発行し)|[はもに]?[^\n。!]{0,8}(?:お疲れ|おつかれ|ありがと)))(?:(?!comitia|こみてぃあ|てぃあ)[^\n!。]){0,24}$/i;
var LABEL = /(?:(?:すぺーす|ぶーす|配置|場所)(?:番号)?[】」]?\s*(?:は|の)?\s*(?:no)?[\s.:「【『(→]*|[東西南北]\s*\d{0,2}\s*(?:ほーる)?\s*(?:は|の)?[\s:「(【『→]*)$/i;

// 番号の前にいちばん近い催しの名前が、この回（n）でないか（at は番号より前・カタカナはひらがなにそろえた形）。改行や「。」をまたいで見る。
// 「【C107】（改行）東ヒ12b」「関西コミティア76 D-12a」「文学フリマ東京41 そ-23」「次回COMITIA159は む12b」を、この回の別の人の机に登録していた（2027-01-01）
var EVENTS = /(?:^|[^a-z])c1\d\d(?!\d)|こみけ(?:っと)?|こみっくまーけっと|[冬夏]こみ|(?:^|[^\d\/.]|20\d\d[\/.年])12(?:[\/.]|月)(?:2[89]|3[01])(?!\d)日?|いんてっくす大阪|(?:関西|名古屋|みちのく|北海道|九州)こみてぃあ(?!\s*\d)|[1-4]日目|文学ふりま|文ふり|j\.?庭|例大祭|すぱこみ|すーぱーこみっくしてぃ|こみっくしてぃ|(?:comitia|(?:こみ)?てぃあ)(?:\s*(\d{2,3})(?!\d))?/ig;
// 番号のすぐ後ろに書いた催しの名前（「東ヒ12b（C107）」「東ヒ12b です！冬コミ2日目」）。この回の名前も文にあれば見ない。「東2 む56b です！C107の新刊も」は前の回に触れただけ（2027-01-02）
var AFTER = /^[^\n]{0,12}?(?:(?:^|[^a-z])c1\d\d(?!\d)|こみけ|こみっくまーけっと|[冬夏]こみ)(?!\s*\d{0,3}\s*(?:の(?:新刊|既刊|本)|で(?:出し|頒布し|発行し)|[はもに]?[^\n。!]{0,8}(?:お疲れ|おつかれ|ありがと|も(?:出|参加))))/i;
// 番号の直前の 西・南・北（東ホールだけの回では、ほかの催しの番号）
var WEST = /(?:^|[^一-鿿]|[土日]曜?)[西南北]\s*\d?\s*(?:ほーる)?[\s「(【『]*$/;
// 友人・お隣・委託先の番号（「友人の す28a さん」「雪洞書房（す28a）さんにも委託」）。本人の机として登録していた（2027-01-02）
var FRIEND = /(?:友人|友達|ともだち|お?隣|おとなり)(?:の|は|が)?[^\n。！!、]{0,10}$/;
// 「委託」だけでは本人の机の話（「む56b（改行）委託：メロンブックス」）。相手に付く言葉（さん・様・に・で）があるときだけ。改行はまたがない（2027-01-02）
var FRIEND_AFTER = /^[^\S\n]*[)」】』]?(?:[^\S\n]*(?:さん|様|さま)(?:に|で|へ|にて|にも|でも)?|[^\S\n]*(?:に|で|へ|にて|にも|でも))[^\S\n]*(?:新刊を?|本を?)?[^\S\n]*委託|^[)」】』]?(?:さん|様|さま)(?![ぁ-んァ-ヶ一-鿿々])|^[)」】』]?(?:さん|様|さま)(?:の|に|で|へ|と|が|は|も|から)/;
function saysHere(s, n){ return !!n && new RegExp('(?:comitia|こみてぃあ|てぃあ)\\s*' + n + '(?!\\d)', 'i').test(s); }
function elsewhere(at, n){
  var m, other = false; EVENTS.lastIndex = 0;
  while ((m = EVENTS.exec(at))){
    var tail = at.slice(EVENTS.lastIndex);
    if (m[1] && /^\s*[円部冊枚人種]/.test(tail)) continue;
    // 締切・入稿の日付（「通販は12/31まで！」「12/29に入稿しました」）は、催しの日ではない（2027-01-02）
    if (/12(?:[\/.]|月)\d\d日?$/.test(m[0]) && /^\s*(?:\([月火水木金土日]\))?\s*(?:まで|(?:に|で)?\s*(?:入稿|脱稿|発送|〆|締))/.test(tail)) continue;
    // 前の回に触れただけ（「C107の新刊も」「冬コミありがとうございました！」）
    if (/^\s*\d{0,3}\s*(?:の(?:新刊|既刊|本)|で(?:出し|頒布し|発行し)|[はもに]?[^\n。!]{0,8}(?:お疲れ|おつかれ|ありがと))/.test(tail)) continue;
    other = m[1] ? !!n && m[1] !== String(n) : !/^(?:comitia|(?:こみ)?てぃあ)$/i.test(m[0]);
  }
  return other;
}

// 文の中からスペース番号を拾う（ひらがな・カタカナ・英字＋数字1〜2桁＋a/b。a/b 無しも）
// ok(k) … その番号が今回の配置にあって空きでないか（画面が配置のデータで答える）
// weak … 英字＋数字だけのもの。「R18」「P24」「B2」は年齢・ページ数・紙の大きさのことが多い（pickSpace が裏付けのあるものだけ採る・2026-12-31）
// n … この地図の回（省けば、ほかの回の COMITIA かは見ない）。other … ほかの催しの番号らしいもの（登録せずに聞く）
function findSpaces(text, ok, n, eastOnly){
  var s = String(text || '').normalize('NFKC').replace(/[ァ-ヶ]/g, function(c){ return String.fromCharCode(c.charCodeAt(0) - 0x60); });
  var re = /(^|[^A-Za-z])([ぁ-ゖA-Za-z])\s*[-ー－‐‑–—―−]?\s*(\d{1,2})(?!\d)\s*([abAB](?![A-Za-z]))?/g, out = [], m;
  while ((m = re.exec(s))){
    re.lastIndex = m.index + 1;
    // 「む56 B5 32P」「む56 A5/40P」の B・A は本の大きさ（2027-01-01）。「む56b2冊」は む56b
    if (m[4] && /\d\s+[ab]$/i.test(m[0]) && /\d/.test(s.charAt(m.index + m[0].length))){ m[0] = m[0].replace(/\s+[ab]$/i, ''); m[4] = ''; }
    var k = normalize(m[2] + m[3] + (m[4] || ''));
    if (!k || !ok(k)) continue;
    var at = s.slice(0, m.index + m[1].length), labeled = LABEL.test(at), joint = /[はのとにへもや]/.test(m[2]);
    if (COMIKET.test(at)) continue;   // 「C107 東ヒ12b」はコミケの番号
    // 「ニーアの2B本」「新刊は3！」「既刊1と2、」は、前の言葉につながった助詞と数。サークル名の裏付けがあるときだけ番号と読む（2027-01-01）
    var weak = (joint || (!!m[4] && m[3].length === 1)) && !labeled && /[ぁ-ゖ一-鿿0-9]/.test(m[1]), two = /^ab(?![A-Za-z])/i.test(s.slice(m.index + m[0].length));
    if (!m[4] && !two){
      // 「A5 40P」「B5/32p」は本の大きさ。a/b の無い A4〜A6・B4〜B6 は机の番号と読まない（別のブースを登録していた・2026-12-29）
      if (/^[ab]$/i.test(m[2]) && /^[456]$/.test(m[3])) continue;
      // a/b 無しは誤読しやすい（「あと2日」など）。前がかな・後ろが文字なら採らない
      var after = s.charAt(m.index + m[0].length);
      var label = LABEL.test(s.slice(0, m.index + m[1].length)), tok = m[0].slice(m[1].length);
      if (/[ぁ-ゖァ-ヶ]/.test(m[1]) && !label) continue;
      // 「ホールの12 時から」「スペースに3 人」「158は13です」「スペースは13です」は、言葉をつなぐかなと数。「東1は06」「スペースはと01です」は番号
      var tail = s.slice(m.index + m[0].length), head = s.slice(0, m.index + m[1].length);
      // 「当日は12/13」「開場は11:00」「新刊は36P」「既刊も10%引き」「価格は1,000円」も日付・時刻・数（別の人の机に登録していた・2027-01-01）。「東3 は06/07」「東3 は06 P24」は番号
      var said = !label || /(?:すぺーす|ぶーす|番号|配置|場所)$/.test(head);
      if (/[はのにとがでもへやを]/.test(m[2]) && (/^\s*(?:[:.,]\s*\d|%)/.test(tail) || (said && /^\s*(?:[\/〜~\-]\s*\d|p(?![a-z]))/i.test(tail)))) continue;
      if (/[はのにとがでもへやを]/.test(m[2]) && (/^\s*[時人番種つ日]/.test(tail) || (/^です/.test(tail) && said))) continue;
      // 後ろが文字でも、「東1 む56 新刊」（前にホールや「スペース」・番号のあとが空き）と「む56です」「む56 にて」は通す
      if (/[ぁ-ゖァ-ヶ一-鿿]/.test(after)){
        var tight = /^\S+\s*$/.test(tok), word = /^(?:です|でお|にて|で、)/.test(tail) || (label && !/[はのとにへもやでが]/.test(m[2]) && /^[でに](?![ぁ-ゖ]?\d)/.test(tail));   // 「東1 む56で参加します」「スペースはむ56になります」も番号
        if (!(tight && ((label && (/\s$/.test(tok) || word)) || (word && !/[一-鿿]/.test(m[1]))))) continue;
      }
      // 「東1【R18】新刊」のかっこは年齢の印。「スペース【R18】」「東2【O39】」は番号
      weak = weak || /[A-Za-z]/.test(m[2]) && (!label || (/^r1[58]$/i.test(m[2] + m[3]) && /[東西南北]\s*\d{0,2}\s*(?:ほーる)?\s*[【『(「]\s*$/.test(s.slice(0, m.index + m[1].length))));
    }
    // 「コミティア158と46b」「サークルは06aです」は、言葉のつなぎかもしれない番号。2桁と a/b まで書いてあれば、捨てずに聞く（「鉛筆は2Bです」は数・2027-01-01）
    // 「お品書き1/2」「『片思い2』」「ペン入れ12/24」: 漢字のすぐあとのかなは言葉の終わり。a/b もホールも「スペース」も無ければ、サークル名が合うときだけ採る
    // （お品書きだけの投稿で、ちがう人の机を「登録しました」と出していた・2027-01-02）
    if (!m[4] && !two && !labeled && /[一-鿿]/.test(m[1]) && /[ぁ-ゖ]/.test(m[2])) weak = true;
    var ask = weak && !!m[4] && joint && m[3].length === 2 && /^\s*(?:です|に|で|$|[\n、。!])/.test(s.slice(m.index + m[0].length));
    out.push({k: k, friend: FRIEND.test(at) || FRIEND_AFTER.test(s.slice(m.index + m[0].length)), ab: !!m[4], label: labeled, weak: weak, ask: ask, other: elsewhere(at, n) || (!!eastOnly && WEST.test(at)) || (!saysHere(s, n) && !/(?:comitia|てぃあ)[^\n。!]{0,8}$/i.test(at) && AFTER.test(s.slice(m.index + m[0].length))), tok: m[0].slice(m[1].length)});
  }
  return out;
}

// 表示名から番号と @ のうしろを除いて名前だけにする
function cleanName(name, tok){
  var n = String(name || '');
  if (tok){ var t = tok.normalize('NFKC'); n = n.normalize('NFKC').replace(t, ' '); }
  n = n.split(/[@＠]/)[0].replace(/[\s\/／|｜・,，、]+$/, '').replace(/^[\s\/／|｜・,，、]+/, '').trim();
  return n || String(name || '').trim();
}

// 一覧の作家名（サークル名の末尾の（…））→ スペース番号の引き
function buildPenIndex(circles){
  var idx = {};
  Object.keys(circles || {}).forEach(function(k){
    var m = circles[k][0].match(/（([^（）]*)）\s*$/); if (!m) return;
    m[1].split(/[、,，\/／&＆]/).forEach(function(p){ var n = normName(p); if (n.length >= 2) (idx[n] = idx[n] || []).push(k); });
  });
  return idx;
}

function nextTo(a, b){ return a.charAt(0) === b.charAt(0) && Math.abs(parseInt(a.slice(1), 10) - parseInt(b.slice(1), 10)) <= 1; }

// 投稿に書いてある回が、この地図の回（n）と違えばその番号。回が書いていない・この回も書いてあるなら空（次の回の机をこの回のブースに登録していた・2027-01-01）
function otherEvent(text, n){
  var re = /(?:comitia|コミティア|ティア)\s*(\d{3})(?!\d)/ig, s = String(text || '').normalize('NFKC'), m, other = '';
  while ((m = re.exec(s))){
    if (m[1] === String(n)) return '';
    var tail = s.slice(re.lastIndex);
    if (/^\s*[円部冊枚人種]/.test(tail)) continue;   // 「コミティア 500円の新刊」「ティア 300部」は値段と数（2027-01-01）
    if (+m[1] < n && /^\s*(?:の(?:新刊|既刊|本)|で(?:出し|頒布し|発行し)|[はもに]?[^\n。!]{0,8}(?:お疲れ|おつかれ|ありがと))/.test(tail)) continue;   // 「COMITIA157で出した本も持っていきます」は前の回に触れただけ
    other = other || m[1];
  }
  return other;
}

// 投稿の表示名と文から、いちばんそれらしいスペースを1つ選ぶ
// ctx = {ok(k), circleName(k) → 一覧の名前か ''、penIndex, event → この地図の回, eastOnly → 東ホールだけの回か}
function pickSpace(name, text, ctx){
  var cands = [];
  findSpaces(name, ctx.ok, ctx.event, ctx.eastOnly).forEach(function(c){ c.score = (c.ab ? 2 : 0) + (c.label ? 1 : 0) + 1; c.from = '表示名'; cands.push(c); });
  findSpaces(text, ctx.ok, ctx.event, ctx.eastOnly).forEach(function(c){ c.score = (c.ab ? 2 : 0) + (c.label ? 1 : 0); c.from = '投稿の文'; cands.push(c); });
  var nt = normName(name + ' ' + text);
  // a/b の無い番号は a と b の両方の名前と比べる（机の名前は2つがつながった形で、一度も当たらなかった・2026-12-31）
  cands.forEach(function(c){
    if ((c.ab ? [c.k] : [c.k, c.k + 'a', c.k + 'b']).some(function(k){ var cn = normName((ctx.circleName(k) || '').replace(/（[^（）]*）\s*$/, '')); return cn.length >= 2 && nt.indexOf(cn) >= 0; })){ c.score += 3; c.named = true; }
  });
  // ほかの催しの番号らしいものは、そのブースのサークル名が文にあるときだけ採る。無ければ登録せずに聞く
  var away = cands.filter(function(c){ return c.other && !c.named && !c.weak; })[0];
  cands = cands.filter(function(c){ return !c.other || c.named; });
  // 友人・お隣の番号は、表示名がそのブースのサークルと合うときだけ本人の机。ほかに番号も作家名の手がかりも無ければ、登録せずに聞く
  var friend = cands.filter(function(c){ return c.friend && !(c.ab ? [c.k] : [c.k + 'a', c.k + 'b']).some(function(k){ return sameName(name, ctx.circleName(k)); }); });
  cands = cands.filter(function(c){ return friend.indexOf(c) < 0; });
  var weak = cands.filter(function(c){ return c.weak && c.score < 3 && c.from === '表示名'; });   // 投稿の文の「R18」は年齢なので、聞く理由にしない
  var ask = cands.filter(function(c){ return c.ask; })[0];
  cands = cands.filter(function(c){ return !c.weak || c.score >= 3; });   // 英字＋数字だけの番号は、そのサークル名が文にあるときだけ
  if (!cands.length){
    // 番号が無いとき: 表示名のどこかが一覧の作家名と同じなら当てる
    var hit = null;
    var plain = String(name || '').replace(/(?:comitia|コミティア|ティア)\s*\d*/ig, ' ').split(/[@＠\/／|｜、,，]+/);
    plain.some(function(part){ var ks = ctx.penIndex[normName(part)]; if (!ks || ks.length > 2) return false;
      // 同じ作家名の別の人（さくら＝あ16a と つ06b）は、どちらとも決めない。2つとも登録するのは隣どうしのときだけ（2026-12-31）
      hit = ks.length === 1 || nextTo(ks[0], ks[1]) ? {k: ks[0], all: ks, from: '作家名', tok: ''} : {k: null, maybe: ks}; return true; });
    // 「井上 岳」の「井上」だけが同じなのは別の人かもしれない。登録せずに候補で出す（も15b の井上さんを登録していた・2027-01-01）
    if (!hit) plain.some(function(part){ return part.trim().split(/[\s　]+/).some(function(w){ var ks = ctx.penIndex[normName(w)]; if (!ks || ks.length > 2) return false; hit = {k: null, maybe: ks.slice()}; return true; }); });
    // 「作家名@R40」: 捨てた番号と作家名のブースが食い違えば、どちらとも決めずに聞く
    if (hit && hit.k && weak.length && !weak.some(function(c){ return hit.all.some(function(k){ return k.slice(0, 3) === c.k; }); })) return {k: null, maybe: hit.all.concat(weak[0].k)};
    // 表示名の「名前@R40」だけで、文に何も無いときは番号として採る（年齢やページ数を @ のうしろには書かない）
    if (!hit || !hit.k){ var at = weak.filter(function(c){ return new RegExp('[@＠]\\s*' + c.tok.replace(/[^A-Za-z0-9]/g, '.')).test(String(name).normalize('NFKC')); })[0]; if (at) return at; }
    return hit || (ask ? {k: null, maybe: [ask.k]} : away ? {k: null, maybe: [away.k], other: true} : friend.length ? {k: null, maybe: [friend[0].k]} : null);
  }
  cands.sort(function(a, b){ return b.score - a.score; });
  // 同じくらいそれらしい番号が離れた机に2つあれば、先に書いてあるほうに決めない（「友人の新刊は あ01a で委託、私は む56b です」・2027-01-01）
  var rival = cands.filter(function(c){ return c.score === cands[0].score && !nextTo(c.k, cands[0].k); })[0];
  if (rival) return {k: null, maybe: [cands[0].k, rival.k]};
  // 隣どうしでも別のサークルなら聞く（「お隣は あ01a さん！自分は あ01b です」で隣の人を登録していた・2027-01-02）
  var side2 = cands.filter(function(c){ return c.ab && cands[0].ab && c.k !== cands[0].k && c.score === cands[0].score && ctx.circleName(c.k) !== ctx.circleName(cands[0].k); })[0];
  if (side2) return {k: null, maybe: [cands[0].k, side2.k]};
  // 表示名がほかの机の作家名とぴったり同じなら、文の番号は友人のものかもしれない。登録せずに聞く（2027-01-02）
  if (!cands[0].named || cands[0].from !== '表示名'){
    var pen = [];
    String(name || '').split(/[@＠\/／|｜、,，]+/).some(function(part){ var ks = ctx.penIndex[normName(part)]; if (!ks || ks.length > 2) return false; pen = ks; return true; });
    if (pen.length && !pen.some(function(k){ return k.slice(0, 3) === cands[0].k.slice(0, 3); }) && !sameName(name, ctx.circleName(cands[0].k))) return {k: null, maybe: [cands[0].k].concat(pen)};
  }
  // 「東3 あ56」のように a/b が無くても、表示名が片方のサークルとだけ合えばその a/b に決める（隣のサークルの X が並んでいた・2027-01-01）
  var top = cands[0], side = top.ab ? [] : ['a', 'b'].filter(function(x){ return ctx.ok(top.k + x) && sameName(name, ctx.circleName(top.k + x)); });
  if (side.length === 1) top.k += side[0];
  return top;
}

// 消したブースを戻すとき、もう登録し直してある cur に前の old を重ねる。どちらのメモも捨てない（auto = 自動で入る名前）
function mergeBack(cur, old, auto){
  var a = String(cur.memo || '').trim(), b = String(old.memo || '').trim(), memo;
  if (!b || b === auto || a.indexOf(b) >= 0) memo = a || b;
  else if (!a || a === auto || b.indexOf(a) >= 0) memo = b;
  else memo = a + '／' + b;
  return {k: cur.k, memo: memo, done: !!(cur.done || old.done), t: cur.t};
}

// 消す前の控え: いまの登録に、前の控えに残っている分を足す。同じブースはメモと「行った」を合わせる
function mergeBackup(now, prev, auto){
  var out = now.slice(), at = {};
  out.forEach(function (x, i) { at[x.k] = i; });
  (prev || []).forEach(function (x) { if (at[x.k] == null) out.push(x); else out[at[x.k]] = mergeBack(out[at[x.k]], x, auto(x.k)); });
  return out;
}

var api = {normalize: normalize, readSpaces: readSpaces, parseX: parseX, parsePost: parsePost, normName: normName, sameName: sameName, findSpaces: findSpaces,
  cleanName: cleanName, buildPenIndex: buildPenIndex, pickSpace: pickSpace, otherEvent: otherEvent, mergeBack: mergeBack, mergeBackup: mergeBackup};
if (typeof module === 'object' && module.exports) module.exports = api;
else root.ComitiaLogic = api;
})(this);

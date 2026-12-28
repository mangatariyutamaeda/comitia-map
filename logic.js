// 文字から番号・アカウントを読む部分（画面に依らない・tests/logic.test.js で確かめる）
// 画面（index.html）では window.ComitiaLogic、node では require('./logic.js') で使う。
(function(root){
'use strict';

// 「む56b」「Ｏ39b」の形にそろえる（全角・半角・カタカナ・a/b 無しも通す）
function normalize(raw){
  var s = String(raw || '').normalize('NFKC').replace(/[\s\-ー－・]/g, '');
  s = s.replace(/[ァ-ヶ]/g, function(c){ return String.fromCharCode(c.charCodeAt(0) - 0x60); });
  var m = s.match(/^([ぁ-ゖA-Za-z])(\d{1,2})([abAB])?$/);
  if (!m) return null;
  var b = m[1];
  if (/[A-Za-z]/.test(b)) b = String.fromCharCode(b.toUpperCase().charCodeAt(0) + 0xFEE0);
  return b + (m[2].length === 1 ? '0' + m[2] : m[2]) + (m[3] ? m[3].toLowerCase() : '');
}

// X のアカウント（@id・x.com/… ・twitter.com/… ・id だけ）
function parseX(raw){
  var s = String(raw || '').trim().normalize('NFKC');
  var m = s.match(/(?:twitter|x)\.com\/(?:#!\/)?@?([A-Za-z0-9_]{1,15})/i) || s.match(/^@([A-Za-z0-9_]{1,15})$/) || s.match(/^([A-Za-z0-9_]{2,15})$/);
  return m ? m[1] : null;
}

// X の投稿の URL（番号が短い初期の投稿も）
function parsePost(raw){
  var m = String(raw || '').normalize('NFKC').match(/(?:twitter|x)\.com\/(?:#!\/)?@?([A-Za-z0-9_]{1,15})\/status(?:es)?\/(\d{1,25})/i);
  return m ? {id: m[1], sid: m[2], url: 'https://x.com/' + m[1] + '/status/' + m[2]} : null;
}

function normName(t){ return String(t || '').normalize('NFKC').toLowerCase().replace(/[\s　・.\-_]/g, ''); }

// 文の中からスペース番号を拾う（ひらがな・カタカナ・英字＋数字1〜2桁＋a/b。a/b 無しも）
// ok(k) … その番号が今回の配置にあって空きでないか（画面が配置のデータで答える）
function findSpaces(text, ok){
  var s = String(text || '').normalize('NFKC').replace(/[ァ-ヶ]/g, function(c){ return String.fromCharCode(c.charCodeAt(0) - 0x60); });
  var re = /(^|[^A-Za-z])([ぁ-ゖA-Za-z])\s*[-ー－]?\s*(\d{1,2})(?!\d)\s*([abAB](?![A-Za-z]))?/g, out = [], m;
  while ((m = re.exec(s))){
    re.lastIndex = m.index + 1;
    var k = normalize(m[2] + m[3] + (m[4] || ''));
    if (!k || !ok(k)) continue;
    if (!m[4]){
      // 「A5 40P」「B5/32p」は本の大きさ。a/b の無い A4〜A6・B4〜B6 は机の番号と読まない（別のブースを登録していた・2026-12-29）
      if (/^[ab]$/i.test(m[2]) && /^[456]$/.test(m[3])) continue;
      // a/b 無しは誤読しやすい（「あと2日」など）。前がかな・後ろが文字なら採らない
      var after = s.charAt(m.index + m[0].length);
      if (/[ぁ-ゖァ-ヶ]/.test(m[1]) || /[ぁ-ゖァ-ヶ一-鿿]/.test(after)) continue;
    }
    out.push({k: k, ab: !!m[4], tok: m[0].slice(m[1].length)});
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

// 投稿の表示名と文から、いちばんそれらしいスペースを1つ選ぶ
// ctx = {ok(k), circleName(k) → 一覧の名前か ''、penIndex}
function pickSpace(name, text, ctx){
  var cands = [];
  findSpaces(name, ctx.ok).forEach(function(c){ c.score = (c.ab ? 2 : 0) + 1; c.from = '表示名'; cands.push(c); });
  findSpaces(text, ctx.ok).forEach(function(c){ c.score = (c.ab ? 2 : 0); c.from = '投稿の文'; cands.push(c); });
  var nt = normName(name + ' ' + text);
  cands.forEach(function(c){ var cname = ctx.circleName(c.k); if (cname){ var cn = normName(cname.replace(/（[^（）]*）\s*$/, '')); if (cn.length >= 2 && nt.indexOf(cn) >= 0) c.score += 3; } });
  if (!cands.length){
    // 番号が無いとき: 表示名のどこかが一覧の作家名と同じなら当てる
    var hit = null;
    String(name || '').split(/[@＠\/／|｜、,，\s　]+/).some(function(part){ var ks = ctx.penIndex[normName(part)]; if (ks && ks.length <= 2){ hit = {k: ks[0], all: ks, from: '作家名', tok: ''}; return true; } return false; });
    return hit;
  }
  cands.sort(function(a, b){ return b.score - a.score; });
  return cands[0];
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

var api = {normalize: normalize, parseX: parseX, parsePost: parsePost, normName: normName, findSpaces: findSpaces,
  cleanName: cleanName, buildPenIndex: buildPenIndex, pickSpace: pickSpace, mergeBack: mergeBack, mergeBackup: mergeBackup};
if (typeof module === 'object' && module.exports) module.exports = api;
else root.ComitiaLogic = api;
})(this);

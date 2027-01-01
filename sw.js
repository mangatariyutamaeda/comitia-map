// 会場で電波が無くても開けるようにする控え。通信を先に試し、届かない・6秒待っても来ないときだけ控えを出す（古い画面を出し続けない）。
// 登録とメモには触らない（画面の localStorage のまま）。X の投稿の読み取りなど、ほかのサイトへの通信も素通し
'use strict';
var BOX = 'comitia-map-v1', FILES = ['./', 'spaces.js', 'logic.js?v=10'];   // logic.js の番号は index.html とそろえる（テストで見る）
self.addEventListener('install', function(e){ self.skipWaiting(); e.waitUntil(caches.open(BOX).then(function(c){ return c.addAll(FILES); })); });
self.addEventListener('activate', function(e){ e.waitUntil(self.clients.claim()); });
self.addEventListener('fetch', function(e){
  var r = e.request;
  if (r.method !== 'GET' || new URL(r.url).origin !== self.location.origin) return;
  var page = r.mode === 'navigate', key = page ? './' : r;
  var net = fetch(r).then(function(res){
    if (!res.ok) return res;
    var copy = res.clone();
    return caches.open(BOX).then(function(c){ return c.put(key, copy); }).then(function(){ return res; }, function(){ return res; });   // 控えられなくても画面は出す
  });
  e.waitUntil(net.catch(function(){}));
  var kept = function(){ return caches.match(key); };
  e.respondWith(new Promise(function(done, fail){
    var t = setTimeout(function(){ kept().then(function(k){ if (k) done(k); }); }, 6000);
    net.then(function(res){ clearTimeout(t); done(res); }, function(err){ clearTimeout(t); kept().then(function(k){ if (k) done(k); else fail(err); }, fail); });
  }));
});

#!/usr/bin/env python3
"""COMITIA の配置（スペースの位置）を spaces.js に書き出す。

次の会に入れ替えるとき:
  1. 下の EVENT と EVENT_INFO を書き換える（会の番号はここ1か所）。HALLS（エリアのタブの範囲・入口などの位置）も、
     その会の配置図を見て直す（机がどのタブにも入らないと止まる。出てくるエリアごとの数を配置図と見比べる）
  2. コミティア WEBカタログ https://comitia-webcatalog.net/map をブラウザで1回開き、
     読み込まれた const/<hash>.js（var c1 = ... のほう）と、公式の参加サークル一覧
     https://www.comitia.co.jp/history/<会>list_sp.html を手元に保存する（リポジトリには入れない）
  3. python3 tools/build_data.py --const <c1のjs> --const-url <c1のURL> --list <list_sp.html>
     会の番号が合わないと止まる（ID の頭 C<会>・素材のパス <会>_・一覧の題 <会>参加サークルリスト）。
一覧のサークル名（作家名）と X のアカウント（一覧のリンクが x.com / twitter.com のもの）も書き出す
（12/13 前田さん: 社内だけで使う・X を登録したら名前を自動で入れる）。
"""
import argparse, html, json, re, sys, urllib.parse

EVENT = 158
EVENT_INFO = {
    "event": EVENT,
    "title": "COMITIA158",
    "date": "2026/12/13（日）",
    "time": "11:00〜16:00",
    "place": "東京ビッグサイト 東1・2・3・7・8ホール",
    "catalog": "https://comitia-webcatalog.net/map",
}
# 地図ごとの名前と、目印（公式の配置図を見て置いたおおよその位置。座標は WEBカタログの位置と同じ単位）
HALLS = {
    0: {"name": "東1・2・3", "views": [["東1", 3600, 60, 5267, 1960], ["東2", 1900, 60, 3600, 1960], ["東3", 106, 60, 1900, 1960]], "labels": [["東3ホール", 1012, 120], ["東2ホール", 2770, 120], ["東1ホール", 4525, 120],
                                         ["入口", 2620, 1900], ["出口", 2937, 1900]],
        "areas": [["見本誌コーナー", 3096, 488, 488, 516]]},
    1: {"name": "東7", "views": [["東7", 176, 140, 2064, 2560]], "labels": [["東7ホール", 300, 200], ["入口", 529, 2470], ["出口", 680, 2470]],
        "areas": [["見本誌コーナー", 999, 1959, 274, 313]]},
}


X_NOT_ID = {"home", "intent", "i", "share", "search", "hashtag", "explore"}


def decode_const(path):
    src = open(path, encoding="utf-8").read()
    m = re.match(r'\s*var (\w+)\s*=\s*"(.*)";?\s*$', src, re.S)
    if not m:
        sys.exit("const の形が想定と違う: " + path)
    dec = urllib.parse.unquote("".join(chr(ord(c) - 3) for c in m.group(2)))
    return json.loads(dec)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--const", required=True)
    ap.add_argument("--const-url", required=True)
    ap.add_argument("--list", required=True)
    ap.add_argument("--out", default="spaces.js")
    a = ap.parse_args()

    if f"/{EVENT}_" not in a.const_url:
        sys.exit(f"止めた: WEBカタログの素材のパスに {EVENT}_ が無い: {a.const_url}")
    groups = decode_const(a.const)
    recs = [r for g in groups for r in g]
    bad = [r[0] for r in recs if not str(r[0]).startswith(f"C{EVENT}")]
    if bad:
        sys.exit(f"止めた: ID の頭が C{EVENT} でないものがある: {bad[:5]}")

    lsrc = open(a.list, encoding="utf-8").read()
    t = re.search(r"<title>([^<]*)</title>", lsrc)
    if not t or f"{EVENT}参加サークルリスト" not in t.group(1):
        sys.exit(f"止めた: 一覧の題が {EVENT} の会でない: {t and t.group(1)}")
    rows = re.findall(r"<tr>\s*<td>([^<]+)</td>\s*<td>(.*?)</td>\s*</tr>", lsrc, re.S)
    circles = {}
    nx = 0
    for sp, cell in rows:
        sp = html.unescape(sp).strip()
        m = re.match(r'\s*<a href="([^"]*)"[^>]*>(.*?)</a>\s*$', cell, re.S)
        url, text = (m.group(1), m.group(2)) if m else ("", cell)
        text = html.unescape(re.sub(r"<[^>]+>", "", text)).strip()
        xm = re.search(r"(?:^|[^A-Za-z0-9\-])(?:twitter|x)\.com/(?:#!/)?@?([A-Za-z0-9_]{1,15})", url, re.I)
        xid = xm.group(1) if xm and xm.group(1).lower() not in X_NOT_ID else ""
        nx += 1 if xid else 0
        circles[sp] = [text, xid] if xid else [text]
    lspaces = set(circles)
    wspaces = {r[1] + r[2] + r[3] for r in recs if r[11] == 0}
    if lspaces != wspaces:
        sys.exit(f"止めた: 一覧と WEBカタログのスペースが合わない（一覧 {len(lspaces)}・地図 {len(wspaces)}）")

    # 1つの列（group）に複数のブロック・地図が混ざることがあるので、スペースごとに持つ
    # [地図, ブロック, 番号, a/b, x, y, 幅, 高さ, 配置なし]
    sps = [[r[6], r[1], int(r[2]), r[3], r[7], r[8], r[9], r[10], 1 if r[11] else 0] for r in recs]
    keys = [s[1] + "%02d" % s[2] + s[3] for s in sps]
    if len(keys) != len(set(keys)):
        sys.exit("止めた: スペース番号が重なっている")
    halls = []
    for hid in sorted({s[0] for s in sps}):
        xs, ys = [], []
        for s in sps:
            if s[0] != hid:
                continue
            xs += [s[4], s[4] + s[6]]
            ys += [s[5], s[5] + s[7]]
        info = HALLS[hid]
        for l in info["labels"]:
            xs.append(l[1]); ys.append(l[2])
        for ar in info["areas"]:
            xs += [ar[1], ar[1] + ar[3]]; ys += [ar[2], ar[2] + ar[4]]
        pad = 60
        halls.append({"id": hid, "name": info["name"], "views": info["views"], "labels": info["labels"], "areas": info["areas"],
                      "bounds": [min(xs) - pad, min(ys) - pad, max(xs) + pad, max(ys) + pad]})
    area = {}
    lost = []
    for s, k in zip(sps, keys):
        cx, cy = s[4] + s[6] / 2, s[5] + s[7] / 2
        v = next((v[0] for v in HALLS[s[0]]["views"] if v[1] <= cx <= v[3] and v[2] <= cy <= v[4]), None)
        if v is None:
            lost.append(k)
        else:
            area[v] = area.get(v, 0) + 1
    if lost:
        sys.exit(f"止めた: どのエリアのタブにも入らない机が {len(lost)} ある（HALLS の範囲を、この会の配置図に合わせて直す）: {lost[:5]}")
    print("エリアごとの数（配置図と見比べる）: " + "・".join(f"{n} {c}" for n, c in area.items()))
    data = dict(EVENT_INFO, halls=halls, spaces=sps, circles=circles, count=len(wspaces), count_x=nx)
    with open(a.out, "w", encoding="utf-8") as f:
        f.write("// 自動生成（tools/build_data.py）。位置のもと: コミティア WEBカタログ COMITIA%d\n" % EVENT)
        f.write("window.COMITIA_DATA=" + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ";\n")
    print(f"COMITIA{EVENT}: サークルのスペース {len(wspaces)}・位置 {len(recs)}・X つき {nx} → {a.out}")


if __name__ == "__main__":
    main()

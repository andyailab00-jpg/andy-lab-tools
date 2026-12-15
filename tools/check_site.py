# -*- coding: utf-8 -*-
"""公開物の静的検査（GitHub Actions の push のたび・0トークン・標準ライブラリだけ）。

  python tools/check_site.py site

置いてよい種類のファイルだけか／鍵・メール・電話・内部パスが無いか／禁止・誇大表現が無いか／
外部の読み込みが許可した物だけか／ページ内のリンクが切れていないか／全ページに CSP があるか。
見つけた値そのものはログに出さない（先頭だけ伏せて出す）。1件でもあれば終了コード 1。
"""
import json
import re
import sys
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlparse, unquote

HERE = Path(__file__).resolve().parent
ALLOWED_EXT = {".html", ".css", ".js", ".svg", ".png", ".xml", ".txt", ".md", ".csv"}
ALLOWED_NAMES = {"_headers"}
CONFIG = json.loads((HERE.parent / "site.config.json").read_text(encoding="utf-8"))
ALLOWED_LINKS = set(CONFIG.get("allowed_external_links", []))
ANALYTICS_HOSTS = {"https://static.cloudflareinsights.com", "https://cloudflareinsights.com"}
WORDS = json.loads((HERE / "banned_words.json").read_text(encoding="utf-8"))
KEYS = [
    re.compile(r"sk-[A-Za-z0-9_\-]{20,}"), re.compile(r"AIza[0-9A-Za-z_\-]{35}"), re.compile(r"gh[pousr]_[A-Za-z0-9]{30,}"),
    re.compile(r"github_pat_[A-Za-z0-9_]{30,}"), re.compile(r"xox[baprs]-[A-Za-z0-9\-]{10,}"), re.compile(r"AKIA[0-9A-Z]{16}"),
    re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----"), re.compile(r"(?:API_KEY|SECRET|TOKEN|PASSWORD)\s*[=:]\s*['\"]?[A-Za-z0-9_\-]{12,}", re.I),
]
EMAIL = re.compile(r"\b[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}\b")
PHONE = re.compile(r"(?<!\d)0\d{1,4}-\d{1,4}-\d{3,4}(?!\d)")
# 内部パスの見つけ方（検査の文字そのものが混入の検査に引っかからないよう、部品から組み立てる）
_U, _O, _R, _S = "Us" + "ers", "One" + "Drive", "raw" + "_transcripts", "owner" + "_secret"
INTERNAL = re.compile(r"(?:(?<![A-Za-z])[A-Za-z]:[\\/]|[\\/]" + _U + r"[\\/]|/home/[a-z]|ops[\\/](?:state|scripts|vault|audits)|\." + _S
                      + r"|\.env\b|" + _R + "|" + _O + ")", re.I)


def mask(s):
    return f"{s[:4]}…(長さ{len(s)})"


BEACON_SRC = "https://static.cloudflareinsights.com/beacon.min.js"


def beacon_ok(a):
    """許す外部の script は Cloudflare Web Analytics の beacon だけ（data-cf-beacon が token 1つの JSON・32桁の16進）。"""
    if a.get("src") != BEACON_SRC:
        return False
    try:
        d = json.loads(a.get("data-cf-beacon") or "")
    except ValueError:
        return False
    return isinstance(d, dict) and set(d) == {"token"} and bool(re.fullmatch(r"[0-9a-f]{32}", str(d["token"])))


class Doc(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.tags, self.ids = [], set()

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        self.tags.append((tag, a))
        if a.get("id"):
            self.ids.add(a["id"])

    handle_startendtag = handle_starttag


def check(site):
    site = Path(site)
    fails = []
    docs = {}
    for p in sorted(x for x in site.rglob("*") if x.is_file()):
        rel = p.relative_to(site).as_posix()
        if any(part.startswith(".") for part in p.relative_to(site).parts):
            fails.append(f"{rel}: 隠しファイル")
            continue
        if p.suffix.lower() not in ALLOWED_EXT and p.name not in ALLOWED_NAMES:
            fails.append(f"{rel}: 置いてよい種類ではない")
            continue
        if p.suffix.lower() == ".png":
            if any(c in p.read_bytes() for c in (b"tEXt", b"iTXt", b"zTXt", b"eXIf")):
                fails.append(f"{rel}: 画像にメタデータ")
            continue
        t = p.read_text(encoding="utf-8", errors="replace")
        for k in KEYS:
            m = k.search(t)
            if m:
                fails.append(f"{rel}: 鍵の形（{mask(m.group(0))}）")
        for m in EMAIL.finditer(t):
            fails.append(f"{rel}: メールアドレス（{mask(m.group(0))}）")
        if PHONE.search(t):
            fails.append(f"{rel}: 電話番号の形")
        m = INTERNAL.search(t)
        if m:
            fails.append(f"{rel}: 内部パス（{mask(m.group(0))}）")
        if p.suffix in (".html", ".md", ".csv", ".txt"):
            visible = re.sub(r"<[^>]+>", " ", re.sub(r"<(script|style)[^>]*>.*?</\1>", " ", t, flags=re.S)) if p.suffix == ".html" else t
            for wd in WORDS:
                if wd and wd in visible:
                    fails.append(f"{rel}: 禁止・誇大の表現「{wd}」")
        if p.suffix == ".js" and re.search(r"\bfetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon|localStorage|sessionStorage|indexedDB|document\.cookie|\.innerHTML\b|eval\s*\(", t):
            fails.append(f"{rel}: 通信・保存・危ない API を使っている")
        if p.suffix == ".html":
            d = Doc()
            d.feed(t)
            docs[rel] = d
    for rel, d in docs.items():
        csp = next((a.get("content", "") for tg, a in d.tags if tg == "meta" and (a.get("http-equiv") or "").lower() == "content-security-policy"), None)
        if not csp:
            fails.append(f"{rel}: CSP が無い")
        else:
            others = set(re.findall(r"https?://[^\s;']+", csp)) - ANALYTICS_HOSTS
            if others or "unsafe-inline" in csp or "unsafe-eval" in csp:
                fails.append(f"{rel}: CSP に許可していない外部・unsafe-")
        base = (site / rel).parent
        for tg, a in d.tags:
            for attr in ("href", "src"):
                v = a.get(attr)
                if not v:
                    continue
                if re.match(r"^(?:https?:)?//", v, re.I):
                    if tg == "a" and v not in ALLOWED_LINKS:
                        fails.append(f"{rel}: 許可していない外部リンク")
                    if tg in ("script", "img", "iframe", "embed", "object", "source"):
                        if not (tg == "script" and attr == "src" and beacon_ok(a)):
                            fails.append(f"{rel}: 外部の読み込み <{tg}>")
                    continue
                if v.startswith(("mailto:", "data:", "blob:", "javascript:")):
                    if v.startswith("javascript:"):
                        fails.append(f"{rel}: javascript: の URL")
                    continue
                u = urlparse(v)
                path = unquote(u.path)
                target = (site / path.lstrip("/")) if path.startswith("/") else ((base / path) if path else site / rel)
                if target.is_dir():
                    target = target / "index.html"
                if not target.exists():
                    fails.append(f"{rel}: リンク切れ {v}")
                elif u.fragment and target.suffix == ".html":
                    trel = target.resolve().relative_to(site.resolve()).as_posix()
                    if trel in docs and u.fragment not in docs[trel].ids:
                        fails.append(f"{rel}: 目印 #{u.fragment} が無い")
    return fails


def main(argv):
    site = argv[1] if len(argv) > 1 else "site"
    fails = check(site)
    for f in fails:
        print("FAIL", f)
    print("PASS（問題0件）" if not fails else f"FAIL {len(fails)}件")
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))

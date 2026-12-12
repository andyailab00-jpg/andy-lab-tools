# -*- coding: utf-8 -*-
"""公開サイトの見張り（0トークン・標準ライブラリだけ）。判定の部品は外部に出ない純粋な関数にしてある。

- 取れなかった数字は推測せず「未計測」（ログイン切れ・401/403・タイムアウトも同じ）
- Issue は同じ題の物が開いていれば作らない（二重起票の防止）
"""
import hashlib
import re

NA = "未計測"
ISSUE_PREFIX = "[site-watch]"
BEACON_RE = re.compile(r"<script[^>]*cloudflareinsights[^>]*>\s*</script>\s*", re.I)


def normalize_html(text):
    """Cloudflare Web Analytics が自動で差し込む beacon のタグと、行末の違いを外してから比べる。"""
    text = BEACON_RE.sub("", text)
    return text.replace("\r\n", "\n").strip()


def sha256_text(text):
    return hashlib.sha256(normalize_html(text).encode("utf-8")).hexdigest()


def evaluate_page(path, status, body, expected_sha):
    """1ページの結果: ok / down / changed / 未計測（取れなかった）。"""
    if status is None:
        return {"path": path, "state": NA, "detail": "応答が取れなかった（通信の失敗・タイムアウト）"}
    if status != 200:
        return {"path": path, "state": "down", "detail": f"HTTP {status}"}
    if expected_sha and sha256_text(body or "") != expected_sha:
        return {"path": path, "state": "changed", "detail": "公開中の中身が、合格したビルドと違う（改ざんか、未検品の更新）"}
    return {"path": path, "state": "ok", "detail": ""}


def note_summary(status, data):
    """note の公開 API の結果 → 件数とスキの合計。取れなければ未計測（ログイン切れ・制限も同じ扱い）。"""
    if status != 200 or not isinstance(data, dict):
        return {"articles": NA, "likes": NA, "why": f"HTTP {status}" if status else "取得できない"}
    items = ((data.get("data") or {}).get("contents")) or []
    if not isinstance(items, list):
        return {"articles": NA, "likes": NA, "why": "形式が違う"}
    likes = sum(int(x.get("likeCount") or 0) for x in items if isinstance(x, dict))
    return {"articles": len(items), "likes": likes, "why": ""}


def alerts_from(pages, live=True):
    """Issue にする異常だけを、毎回同じ題（＝同じ鍵）で返す。公開前（live=False）は HTTP の異常を出さない。"""
    out = []
    if not live:
        return out
    down = [p for p in pages if p["state"] == "down"]
    changed = [p for p in pages if p["state"] == "changed"]
    unknown = [p for p in pages if p["state"] == NA]
    if down:
        out.append({"key": "site-down", "title": f"{ISSUE_PREFIX} 公開サイトが応答しない",
                    "body": "\n".join(f"- {p['path']}: {p['detail']}" for p in down)})
    if changed:
        out.append({"key": "site-changed", "title": f"{ISSUE_PREFIX} 公開中の中身が合格版と違う（要決裁）",
                    "body": "\n".join(f"- {p['path']}" for p in changed) + "\n\n直すか、検品してから公開し直すかを決めてください。"})
    if unknown and len(unknown) == len(pages):
        out.append({"key": "site-unknown", "title": f"{ISSUE_PREFIX} 公開サイトを確かめられない（未計測）",
                    "body": "全ページの応答が取れなかった。通信の一時的な失敗の可能性もある。"})
    return out


def to_create(alerts, open_titles):
    """開いている Issue と同じ題の物は作らない。同じ実行の中の重複も1つにする。"""
    seen, out = set(open_titles), []
    for a in alerts:
        if a["title"] in seen:
            continue
        seen.add(a["title"])
        out.append(a)
    return out


def brief_markdown(today, site_url, pages, note):
    ok = sum(1 for p in pages if p["state"] == "ok")
    lines = [f"# 公開サイトの朝の点検 {today}", "", f"- サイト: {site_url}",
             f"- ページ: {ok}/{len(pages)} 正常" if pages else "- ページ: 未計測（公開前）",
             f"- note: 記事 {note['articles']} 本・スキ {note['likes']}" + (f"（{note['why']}）" if note.get("why") else ""), ""]
    for p in pages:
        if p["state"] != "ok":
            lines.append(f"- {p['state']}: {p['path']} {p['detail']}")
    return "\n".join(lines) + "\n"

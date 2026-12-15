# -*- coding: utf-8 -*-
"""毎朝の点検（GitHub Actions・0トークン）。異常のときだけ Issue を作る（同じ題が開いていれば作らない）。

設定は site.config.json（site_url・live）と site_manifest.json（合格したビルドの各ページの sha256）。
live のときは、公開してはいけないファイル（watch_lib.HIDDEN_PATHS）が見えていないか、トップに CSP などが付いているかも見る。
note の件数は、リポジトリの変数 NOTE_CREATOR があるときだけ公開 API から読む（無ければ未計測）。
"""
import datetime as dt
import json
import os
import sys
import urllib.error
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(HERE))
import watch_lib as w  # noqa: E402

UA = "site-watch/1.0 (+GitHub Actions)"


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a, **k):
        return None


def http_get(url, headers=None, timeout=20, with_headers=False, follow=True):
    """(status, body)。with_headers なら (status, body, 応答ヘッダー)。follow=False なら転送をたどらない（3xx をそのまま返す）。"""
    # ブラウザの移動と同じ見出し（Cloudflare は移動の要求だけ別の道を通す。これが無いと / の 404 を見落とす）
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Sec-Fetch-Mode": "navigate", "Sec-Fetch-Dest": "document",
                                               "Accept": "text/html,application/xhtml+xml,*/*;q=0.8", **(headers or {})})
    opener = urllib.request.build_opener() if follow else urllib.request.build_opener(_NoRedirect)
    try:
        with opener.open(req, timeout=timeout) as r:
            out = (r.status, r.read().decode("utf-8", "replace"), dict(r.headers.items()))
    except urllib.error.HTTPError as e:
        out = (e.code, "", dict(e.headers.items()) if e.headers else {})
    except Exception:
        out = (None, "", {})
    return out if with_headers else out[:2]


def github(method, path, token, payload=None):
    url = "https://api.github.com" + path
    data = json.dumps(payload).encode() if payload is not None else None
    req = urllib.request.Request(url, data=data, method=method, headers={
        "User-Agent": UA, "Accept": "application/vnd.github+json", "Authorization": f"Bearer {token}",
        "X-GitHub-Api-Version": "2022-11-28"})
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.loads(r.read().decode() or "null")


def open_issue_titles(repo, token):
    # ラベルでは絞らない（contents: read のトークンでは、新しい Issue のラベルが黙って外されることがある）。題の接頭辞で照合する
    items = github("GET", f"/repos/{repo}/issues?state=open&per_page=100", token) or []
    return [i.get("title", "") for i in items if "pull_request" not in i and str(i.get("title", "")).startswith(w.ISSUE_PREFIX)]


def main():
    cfg = json.loads((ROOT / "site.config.json").read_text(encoding="utf-8"))
    manifest = json.loads((ROOT / "site_manifest.json").read_text(encoding="utf-8"))
    site_url, live = cfg["site_url"].rstrip("/"), bool(cfg.get("live"))
    pages, hidden, heads = [], [], []
    if live:
        for path, sha in manifest["pages"].items():
            status, body = http_get(f"{site_url}/{path}")
            pages.append(w.evaluate_page(path, status, body, sha))
        for path in w.HIDDEN_PATHS:
            r = http_get(f"{site_url}/{path}", follow=False)
            hidden.append(w.evaluate_hidden(path, r[0]))
        r = http_get(f"{site_url}/", with_headers=True)
        heads.append(w.evaluate_headers("/", r[0], r[2] if len(r) > 2 else {}))
    creator = os.environ.get("NOTE_CREATOR", "").strip()
    if creator:
        status, body = http_get(f"https://note.com/api/v2/creators/{creator}/contents?kind=note&page=1")
        try:
            data = json.loads(body) if body else None
        except ValueError:
            data = None
        note = w.note_summary(status, data)
    else:
        note = {"articles": w.NA, "likes": w.NA, "why": "NOTE_CREATOR が未設定"}
    today = dt.datetime.now(dt.timezone(dt.timedelta(hours=9))).strftime("%Y-%m-%d")
    brief = w.brief_markdown(today, site_url, pages, note, hidden, heads)
    print(brief)
    summary = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary:
        with open(summary, "a", encoding="utf-8") as f:
            f.write(brief)
    alerts = w.alerts_from(pages, live=live, hidden=hidden, headers=heads)
    token, repo = os.environ.get("GITHUB_TOKEN"), os.environ.get("GITHUB_REPOSITORY")
    if alerts and token and repo:
        for a in w.to_create(alerts, open_issue_titles(repo, token)):
            github("POST", f"/repos/{repo}/issues", token, {"title": a["title"], "body": a["body"] + "\n\n" + brief, "labels": ["site-watch"]})
            print("Issue を作った:", a["title"])
    return 0


if __name__ == "__main__":
    sys.exit(main())

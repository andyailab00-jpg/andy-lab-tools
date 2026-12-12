# -*- coding: utf-8 -*-
"""毎朝の点検（GitHub Actions・0トークン）。異常のときだけ Issue を作る（同じ題が開いていれば作らない）。

設定は site.config.json（site_url・live）と site_manifest.json（合格したビルドの各ページの sha256）。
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


def http_get(url, headers=None, timeout=20):
    req = urllib.request.Request(url, headers={"User-Agent": UA, **(headers or {})})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, r.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as e:
        return e.code, ""
    except Exception:
        return None, ""


def github(method, path, token, payload=None):
    url = "https://api.github.com" + path
    data = json.dumps(payload).encode() if payload is not None else None
    req = urllib.request.Request(url, data=data, method=method, headers={
        "User-Agent": UA, "Accept": "application/vnd.github+json", "Authorization": f"Bearer {token}",
        "X-GitHub-Api-Version": "2022-11-28"})
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.loads(r.read().decode() or "null")


def open_issue_titles(repo, token):
    items = github("GET", f"/repos/{repo}/issues?state=open&labels=site-watch&per_page=100", token) or []
    return [i.get("title", "") for i in items if "pull_request" not in i]


def main():
    cfg = json.loads((ROOT / "site.config.json").read_text(encoding="utf-8"))
    manifest = json.loads((ROOT / "site_manifest.json").read_text(encoding="utf-8"))
    site_url, live = cfg["site_url"].rstrip("/"), bool(cfg.get("live"))
    pages = []
    if live:
        for path, sha in manifest["pages"].items():
            status, body = http_get(f"{site_url}/{path}")
            pages.append(w.evaluate_page(path, status, body, sha))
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
    brief = w.brief_markdown(today, site_url, pages, note)
    print(brief)
    summary = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary:
        with open(summary, "a", encoding="utf-8") as f:
            f.write(brief)
    alerts = w.alerts_from(pages, live=live)
    token, repo = os.environ.get("GITHUB_TOKEN"), os.environ.get("GITHUB_REPOSITORY")
    if alerts and token and repo:
        for a in w.to_create(alerts, open_issue_titles(repo, token)):
            github("POST", f"/repos/{repo}/issues", token, {"title": a["title"], "body": a["body"] + "\n\n" + brief, "labels": ["site-watch"]})
            print("Issue を作った:", a["title"])
    return 0


if __name__ == "__main__":
    sys.exit(main())

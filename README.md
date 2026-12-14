# 会議メモ整理ツール（静的サイト）

散らばった会議メモを、やること・担当・期限・未決の表にするブラウザだけで動くツールと、無料テンプレ3枚。

公開先: https://andy-lab-tools.andy-ai-lab-00.workers.dev （Cloudflare Workers の静的アセット。`main` への push で自動デプロイ）

- `site/` … 公開する静的ファイル（公開されるのはこのフォルダの中だけ。ビルドの手順は無い）
- `wrangler.toml` … 本番の Worker（`andy-lab-tools`）の設定。`site/` だけを公開し、`/about.html` を転送せず 200 で返し、見つからないページは `404.html`
- `worker/` … 本番の入口。トップの `/` を `index.html` に読み替えるだけ（入力の処理・外部への通信は無い）
- `tools/` … 0トークンの検査と朝の点検（標準ライブラリの Python だけ）
- `.github/workflows/site_check_and_brief.yml` … push のたびの静的検査と、毎朝 JST 07:00 の点検（応答・中身の一致・非公開ファイルの露出・CSP。異常のときだけ Issue）
- `workers_monitor/` … 別系統の見張り（Worker 名は本番と別の `andy-lab-monitor`・Cron だけ）。鍵は `wrangler secret` で入れ、ファイルには書かない
- `site.config.json` … 公開 URL と、見張りを有効にするか（`live`）

入力した文章はブラウザの中だけで処理し、サーバーや外部の AI には送りません。

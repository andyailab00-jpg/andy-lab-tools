# 会議メモ整理ツール（静的サイト）

散らばった会議メモを、やること・担当・期限・未決の表にするブラウザだけで動くツールと、無料テンプレ3枚。

- `site/` … 公開する静的ファイル（Cloudflare Pages の出力フォルダ。ビルドの手順は無い）
- `tools/` … 0トークンの検査と朝の点検（標準ライブラリの Python だけ）
- `.github/workflows/site_check_and_brief.yml` … push のたびの静的検査と、毎朝 JST 07:00 の点検（異常のときだけ Issue）
- `workers_monitor/` … 別系統の見張り（Cloudflare Workers の Cron）。鍵は `wrangler secret` で入れ、ファイルには書かない
- `site.config.json` … 公開 URL と、見張りを有効にするか（`live`）

入力した文章はブラウザの中だけで処理し、サーバーや外部の AI には送りません。

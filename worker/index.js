// 本番サイトの入口（Cloudflare Workers・無料枠）。中身はすべて site/ の静的アセットから返す。
// wrangler.toml の html_handling = "none" で /about.html を転送せず 200 で返すため、
// トップの "/" と末尾が "/" のパスを index.html に読み替える。それ以外は静的アセットにそのまま渡す（無ければ 404.html）。
// 入力の処理・外部への通信・鍵は、この Worker には無い。

export default {
  async fetch(request, env) {
    if (!env || !env.ASSETS) {
      return new Response("Not Found", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
    }
    const url = new URL(request.url);
    // 指示149: "/" と、末尾が "/" のパス（例: /play/yure/）は、その中の index.html を返す（無ければ 404.html）
    if (url.pathname.endsWith("/")) {
      url.pathname = url.pathname + "index.html";
      return env.ASSETS.fetch(new Request(url.toString(), request));
    }
    return env.ASSETS.fetch(request);
  },
};

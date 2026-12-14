// 別系統の見張り（Cloudflare Workers の Cron・無料枠・0トークン）。
// 本番 URL の応答と、GitHub Actions（site_check_and_brief.yml）の最後の成功時刻を確かめ、
// 止まっている・異常のときだけ GitHub Issue を作る（同じ題が開いていれば作らない）。
// 鍵は `npx wrangler secret put GITHUB_TOKEN` で入れる（このファイルや wrangler.toml には書かない）。

const PREFIX = "[monitor]";

export function evaluate({ live, siteStatus, lastSuccessIso, now, maxAgeHours }) {
  const alerts = [];
  if (live) {
    if (siteStatus === null || siteStatus === undefined) {
      alerts.push({ title: `${PREFIX} 公開サイトを確かめられない（未計測）`, body: "応答が取れなかった（通信の失敗・タイムアウト）。" });
    } else if (siteStatus !== 200) {
      alerts.push({ title: `${PREFIX} 公開サイトが応答しない`, body: `HTTP ${siteStatus}` });
    }
  }
  if (lastSuccessIso === undefined) {
    alerts.push({ title: `${PREFIX} GitHub Actions の状態を確かめられない（未計測）`, body: "GitHub の API が読めなかった（鍵の期限切れ・権限不足・制限の可能性）。" });
  } else if (lastSuccessIso === null) {
    alerts.push({ title: `${PREFIX} GitHub Actions の成功した実行がまだ無い`, body: "朝の点検が一度も成功していない。" });
  } else {
    const ageH = (now - Date.parse(lastSuccessIso)) / 3600000;
    if (!(ageH <= maxAgeHours)) {
      alerts.push({ title: `${PREFIX} GitHub Actions の朝の点検が止まっている`, body: `最後の成功から ${Math.floor(ageH)} 時間（基準 ${maxAgeHours} 時間）。` });
    }
  }
  return alerts;
}

export function toCreate(alerts, openTitles) {
  const seen = new Set(openTitles);
  const out = [];
  for (const a of alerts) {
    if (seen.has(a.title)) continue;
    seen.add(a.title);
    out.push(a);
  }
  return out;
}

function gh(env, path, init = {}, fetchImpl = fetch) {
  return fetchImpl(`https://api.github.com${path}`, {
    ...init,
    headers: {
      "User-Agent": "site-monitor-worker",
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${env.GITHUB_TOKEN}`,
      "X-GitHub-Api-Version": "2022-11-28",
      ...(init.headers || {}),
    },
  });
}

export async function run(env, fetchImpl = fetch, now = Date.now()) {
  const live = String(env.LIVE) === "true";
  let siteStatus = null;
  if (live) {
    try {
      siteStatus = (await fetchImpl(env.SITE_URL, { redirect: "follow" })).status;
    } catch (e) {
      siteStatus = null;
    }
  }
  let lastSuccessIso;
  try {
    const r = await gh(env, `/repos/${env.GITHUB_REPO}/actions/workflows/${env.WORKFLOW_FILE}/runs?status=success&per_page=1`, {}, fetchImpl);
    if (r.ok) {
      const j = await r.json();
      lastSuccessIso = j.workflow_runs && j.workflow_runs.length ? j.workflow_runs[0].updated_at : null;
    }
  } catch (e) {
    lastSuccessIso = undefined;
  }
  const alerts = evaluate({ live, siteStatus, lastSuccessIso, now, maxAgeHours: Number(env.MAX_AGE_HOURS || 26) });
  if (!alerts.length) return { alerts: [], created: [] };
  let openTitles = [];
  try {
    // ラベルでは絞らない（ラベルが付かなかった Issue も同じ題なら二重に作らない）。題の接頭辞で照合する
    const r = await gh(env, `/repos/${env.GITHUB_REPO}/issues?state=open&per_page=100`, {}, fetchImpl);
    if (r.ok) openTitles = (await r.json()).filter((i) => !i.pull_request && String(i.title || "").startsWith(PREFIX)).map((i) => i.title);
    else return { alerts, created: [], error: `issues ${r.status}` };   // 開いている Issue が読めないときは作らない（二重起票の防止）
  } catch (e) {
    return { alerts, created: [], error: "issues の読み取りに失敗" };
  }
  const created = [];
  for (const a of toCreate(alerts, openTitles)) {
    const r = await gh(env, `/repos/${env.GITHUB_REPO}/issues`, {
      method: "POST",
      body: JSON.stringify({ title: a.title, body: a.body, labels: ["monitor"] }),
    }, fetchImpl);
    if (r.ok) created.push(a.title);
  }
  return { alerts, created };
}

export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(run(env));
  },
};

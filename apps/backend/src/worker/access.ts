// Cloudflare AccessのJWTの確認（imple 3節）。管理用API（`/admin/api/*`・`/admin/events`）は、Accessを通った
// 要求だけを受ける。Accessは、認証した要求に`Cf-Access-Jwt-Assertion`ヘッダーでJWTを付けてWorkerへ渡す。
// 確かめること（公式ドキュメント「Validate JWTs」）：署名（RS256。チームの公開鍵
// `{teamDomain}/cdn-cgi/access/certs`）、`iss`がチームのドメイン、`aud`にアプリのAUDタグを含む、`exp`・`nbf`。
// 公開鍵は定期的に入れ替わるため、固定せずにチームのURLから取る（joseのcreateRemoteJWKSetが持っておく）。
// `access.enabled`が`false`のときだけ確認を外す（`wrangler dev`用。本番は`true`）。

import { createRemoteJWKSet, type JWTVerifyGetKey, jwtVerify } from "jose";

export const ACCESS_JWT_HEADER = "cf-access-jwt-assertion";

export type AccessConfig = {
  enabled: boolean;
  /** チームのドメイン（`https://<team>.cloudflareaccess.com`。末尾の / なし） */
  teamDomain: string;
  /** アプリのAUDタグ */
  aud: string;
};

export type AccessResult = { ok: true } | { ok: false; status: 401 | 403 | 500; reason: string };

/** チームの公開鍵（Workerの中で使い回す。チームが変わったら作り直す） */
let remote: { url: string; jwks: JWTVerifyGetKey } | null = null;

/** チームのドメインから、公開鍵を取る関数を作る（同じチームなら使い回す）。 */
export function remoteKeys(teamDomain: string): JWTVerifyGetKey {
  const url = `${teamDomain}/cdn-cgi/access/certs`;
  if (remote?.url !== url) remote = { url, jwks: createRemoteJWKSet(new URL(url)) };
  return remote.jwks;
}

/**
 * ブラウザの別のサイトからの要求でないか（Originがあれば、要求先と同じホストか）。
 * Accessの確認を外した`wrangler dev`でも、別のサイトのページから管理用APIを呼ばせないため。
 */
export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (origin === null) return true;
  try {
    return new URL(origin).host === new URL(request.url).host;
  } catch {
    return false;
  }
}

/**
 * 要求がAccessを通ったものかを確かめる。
 * keysは公開鍵を取る関数（テストで差し替える。なければチームのURLから取る）。
 */
export async function checkAccess(
  request: Request,
  config: AccessConfig,
  keys?: JWTVerifyGetKey,
): Promise<AccessResult> {
  if (!config.enabled) return { ok: true };
  if (config.teamDomain === "" || config.aud === "") {
    // 設定がないまま確認を有効にしたときは、すべて断る（開けたままにしない）。
    return { ok: false, status: 500, reason: "access is enabled but teamDomain or aud is empty" };
  }
  const token = request.headers.get(ACCESS_JWT_HEADER);
  if (!token) return { ok: false, status: 401, reason: "missing access token" };
  try {
    await jwtVerify(token, keys ?? remoteKeys(config.teamDomain), {
      issuer: config.teamDomain,
      audience: config.aud,
      algorithms: ["RS256"],
    });
    return { ok: true };
  } catch (e) {
    return {
      ok: false,
      status: 403,
      reason: `invalid access token: ${e instanceof Error ? e.message : String(e)}`,
    };
  }
}

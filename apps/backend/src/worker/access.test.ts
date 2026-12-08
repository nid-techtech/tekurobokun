import { describe, expect, test } from "bun:test";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { type AccessConfig, checkAccess, isSameOrigin } from "./access.ts";
import { parseAccessVars, VarsError } from "./vars.ts";

// AccessのJWTの確認を、テストで作った鍵で確かめる（本物のチームの公開鍵は取りに行かない）。

const TEAM = "https://tekurobo-test.cloudflareaccess.com";
const AUD = "aud-tag-1234";
const config: AccessConfig = { enabled: true, teamDomain: TEAM, aud: AUD };

const { privateKey, publicKey } = await generateKeyPair("RS256");
const other = await generateKeyPair("RS256");
const jwk = { ...(await exportJWK(publicKey)), kid: "k1", alg: "RS256", use: "sig" };
const keys = createLocalJWKSet({ keys: [jwk] });

/** Accessが付けるのと同じ形のJWT */
function token(
  claims: { iss?: string; aud?: string[]; exp?: string | number; nbf?: number } = {},
  key = privateKey,
) {
  const jwt = new SignJWT({ email: "staff@example.com", type: "app" })
    .setProtectedHeader({ alg: "RS256", kid: "k1" })
    .setIssuer(claims.iss ?? TEAM)
    .setAudience(claims.aud ?? [AUD])
    .setIssuedAt()
    .setExpirationTime(claims.exp ?? "5m");
  if (claims.nbf !== undefined) jwt.setNotBefore(claims.nbf);
  return jwt.sign(key);
}

const request = (jwt?: string, origin?: string) =>
  new Request("https://tekuroboapi.example/admin/api/status", {
    headers: {
      ...(jwt ? { "Cf-Access-Jwt-Assertion": jwt } : {}),
      ...(origin ? { origin } : {}),
    },
  });

describe("checkAccess", () => {
  test("チームの鍵で署名され、issとaudが合い、期限内のJWTは通す", async () => {
    expect(await checkAccess(request(await token()), config, keys)).toEqual({ ok: true });
  });

  test("JWTがなければ401", async () => {
    expect(await checkAccess(request(), config, keys)).toMatchObject({ ok: false, status: 401 });
  });

  test("別の鍵・違うaud・違うiss・期限切れ・まだ有効でないJWTは403", async () => {
    const now = Math.floor(Date.now() / 1000);
    const bad = [
      await token({}, other.privateKey),
      await token({ aud: ["other-app"] }),
      await token({ iss: "https://someone.cloudflareaccess.com" }),
      await token({ exp: now - 60 }),
      await token({ nbf: now + 3600 }),
      "not-a-jwt",
    ];
    for (const jwt of bad) {
      expect(await checkAccess(request(jwt), config, keys)).toMatchObject({
        ok: false,
        status: 403,
      });
    }
  });

  test("確認を外していれば（wrangler dev）、JWTがなくても通す", async () => {
    expect(await checkAccess(request(), { enabled: false, teamDomain: "", aud: "" })).toEqual({
      ok: true,
    });
  });

  test("有効なのにチームのドメインかAUDタグが空なら、すべて断る（500）", async () => {
    const empty = { enabled: true, teamDomain: "", aud: "" };
    expect(await checkAccess(request(await token()), empty, keys)).toMatchObject({
      ok: false,
      status: 500,
    });
  });
});

describe("isSameOrigin", () => {
  test("Originがない・同じホストなら通し、別のホスト・崩れたOriginは断る", () => {
    expect(isSameOrigin(request())).toBe(true);
    expect(isSameOrigin(request(undefined, "https://tekuroboapi.example"))).toBe(true);
    expect(isSameOrigin(request(undefined, "https://evil.example"))).toBe(false);
    expect(isSameOrigin(request(undefined, "null"))).toBe(false);
  });
});

describe("parseAccessVars", () => {
  test("オブジェクトでも、--varで渡したJSONの文字列でも読む。末尾の / を落とす", () => {
    expect(
      parseAccessVars({ access: { enabled: true, teamDomain: `${TEAM}/`, aud: AUD } }),
    ).toEqual(config);
    expect(parseAccessVars({ access: '{"enabled":false}' })).toEqual({
      enabled: false,
      teamDomain: "",
      aud: "",
    });
  });

  test("enabledが真偽でない・accessがないときは失敗する", () => {
    expect(() => parseAccessVars({ access: { enabled: "no" } })).toThrow(VarsError);
    expect(() => parseAccessVars({})).toThrow(VarsError);
  });
});

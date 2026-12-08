// wrangler.jsoncの`vars`を読み、型のそろった設定にする（imple 6節）。
// 値が欠けている・型が違う項目は、どの項目かを示して失敗する（Workerは起動時にファイルを読めないため、
// 設定の誤りは最初の要求で分かるようにする）。
// Phase 13の外部サービスはスタブだけ（stt・llm・ttsのproviderは"stub"）。本物の実装はPhase 14で足す。

import type { ConsoleSettings } from "@tekurobokun/protocol";
import type { PairingConfig } from "../core/device_auth.ts";
import type { AccessConfig } from "./access.ts";

export type HubConfig = {
  /** QRに入れる公開URL（末尾の / なし） */
  publicUrl: string;
  inputSources: { consoles: string[]; active: string };
  pairing: PairingConfig;
  stt: { provider: "stub" };
  llm: { provider: "stub" };
  tts: { provider: "stub" };
  dialogue: { questionLoopThreshold: number };
  session: { idleResetMs: number };
  retention: { days: number };
  /** consoleへ送る設定（idleResetMsは、送るときにsession.idleResetMsから足す） */
  console: Omit<ConsoleSettings, "idleResetMs">;
  speakingGraceMs: number;
  /** 失敗で落としたサービスの状態を戻すまでの時間 */
  healthRetryMs: number;
  historyDisplayTurns: number;
};

export class VarsError extends Error {}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * オブジェクトの項目。`wrangler dev --var`で上書きした値は文字列で届くため、JSONの文字列も受け付ける
 * （例：`--var 'access:{"enabled":false}'`）。
 */
function obj(v: unknown, path: string): Obj {
  let value = v;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value) as unknown;
    } catch {
      // 下で失敗にする
    }
  }
  if (!isObj(value)) throw new VarsError(`vars.${path} must be an object`);
  return value;
}
function num(o: Obj, key: string, path: string, min = 0): number {
  const v = o[key];
  if (typeof v !== "number" || !Number.isFinite(v) || v < min) {
    throw new VarsError(`vars.${path}.${key} must be a number >= ${min}`);
  }
  return v;
}
function str(o: Obj, key: string, path: string): string {
  const v = o[key];
  if (typeof v !== "string") throw new VarsError(`vars.${path}.${key} must be a string`);
  return v;
}
function stub(o: Obj, key: string): { provider: "stub" } {
  const v = obj(o[key], key);
  if (v.provider !== "stub") {
    throw new VarsError(`vars.${key}.provider must be "stub" (real services come in Phase 14)`);
  }
  return { provider: "stub" };
}

/** `env`（varsとバインディング）から設定を読む。 */
export function parseVars(env: unknown): HubConfig {
  const root = obj(env, "(root)");
  const sources = obj(root.inputSources, "inputSources");
  const consoles = sources.consoles;
  if (!Array.isArray(consoles) || !consoles.every((c) => typeof c === "string")) {
    throw new VarsError("vars.inputSources.consoles must be an array of strings");
  }
  const pairing = obj(root.pairing, "pairing");
  const consoleVars = obj(root.console, "console");
  const prompt = obj(consoleVars.prompt, "console.prompt");
  return {
    publicUrl: str(root, "publicUrl", "(root)").replace(/\/+$/, ""),
    inputSources: { consoles: [...consoles], active: str(sources, "active", "inputSources") },
    pairing: {
      codeTtlMs: num(pairing, "codeTtlMs", "pairing", 1),
      maxFailures: num(pairing, "maxFailures", "pairing"),
      failureWindowMs: num(pairing, "failureWindowMs", "pairing"),
      lockMs: num(pairing, "lockMs", "pairing"),
    },
    stt: stub(root, "stt"),
    llm: stub(root, "llm"),
    tts: stub(root, "tts"),
    dialogue: {
      questionLoopThreshold: num(
        obj(root.dialogue, "dialogue"),
        "questionLoopThreshold",
        "dialogue",
      ),
    },
    session: { idleResetMs: num(obj(root.session, "session"), "idleResetMs", "session") },
    retention: { days: num(obj(root.retention, "retention"), "days", "retention", 1) },
    console: {
      autosendMs: num(consoleVars, "autosendMs", "console"),
      fontSizePx: num(consoleVars, "fontSizePx", "console", 1),
      bottomInsetPx: num(consoleVars, "bottomInsetPx", "console"),
      prompt: {
        user: str(prompt, "user", "console.prompt"),
        host: str(prompt, "host", "console.prompt"),
        dir: str(prompt, "dir", "console.prompt"),
      },
    },
    speakingGraceMs: num(root, "speakingGraceMs", "(root)"),
    healthRetryMs: num(root, "healthRetryMs", "(root)", 1),
    historyDisplayTurns: num(root, "historyDisplayTurns", "(root)"),
  };
}

/**
 * Accessの確認の設定（`vars.access`）。`enabled`が`false`のときだけ確認を外す（`wrangler dev`用）。
 * 有効なときにチームのドメインかAUDタグが空なら、checkAccessがすべての要求を断る。
 */
export function parseAccessVars(env: unknown): AccessConfig {
  const access = obj(obj(env, "(root)").access, "access");
  if (typeof access.enabled !== "boolean")
    throw new VarsError("vars.access.enabled must be a boolean");
  if (!access.enabled) return { enabled: false, teamDomain: "", aud: "" };
  return {
    enabled: true,
    teamDomain: str(access, "teamDomain", "access").replace(/\/+$/, ""),
    aud: str(access, "aud", "access"),
  };
}

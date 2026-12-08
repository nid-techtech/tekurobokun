// 開発用の管理CLI（imple 4節）。Workerの管理用API（`/admin/api/*`）を呼ぶ。
// 接続先は環境変数TEKUROBO_ADMIN_URL（既定 http://127.0.0.1:8787。`bun run backend:dev`の`wrangler dev`）。
// 本番（Accessで守る）に向けるときは、Accessのサービストークンを環境変数
// TEKUROBO_ACCESS_CLIENT_ID・TEKUROBO_ACCESS_CLIENT_SECRETで渡す（CF-Access-Client-Id・-Secretのヘッダーにする）。
//   bun run admin status                  状態を出す
//   bun run admin pair [--out FILE]       登録コードを発行し、文字で出してQRをSVGに書き出す（既定 data/pairing_qr.svg）
//   bun run admin exchange [--role robot|console] [--device NAME] [CODE]
//                                         コードをトークンに交換して出す（CODEを省くと発行してから交換する）。
//                                         機体の config.local.json の backend.token に書く（カメラのない開発機で登録するため）
//   bun run admin devices                 登録済みの端末を出す
//   bun run admin revoke ID               端末の登録を解除する
//   bun run admin source NAME             入力元を切り替える（robot か、設定のconsoleの名前）
//   bun run admin mic pause|resume        機体のマイクを一時停止・再開する
//   bun run admin gesture on|off          身振りを戻す・止める
//   bun run admin reset                   LLMに渡す会話の履歴を消す（区切りの行を出す）
//   bun run admin wake                    声（tts）を起こす
//   bun run admin logs [--from YYYY-MM-DD] [--to YYYY-MM-DD] [--out FILE]
//                                         会話ログをJSON Linesで書き出す（既定 data/logs_export.jsonl）

import { mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  ADMIN_PATHS,
  type AdminStatus,
  type DeviceRole,
  isDeviceRole,
  type PairingCode,
  parseAdminStatus,
  parsePairingCode,
  parseServerMessage,
  wsUrlFor,
} from "@tekurobokun/protocol";
import { qrSvg } from "./lib/qr_svg.ts";

const USAGE = [
  "usage: bun run admin <command>",
  "  status",
  "  pair [--out FILE]",
  "  exchange [--role robot|console] [--device NAME] [CODE]",
  "  devices",
  "  revoke ID",
  "  source NAME",
  "  mic pause|resume",
  "  gesture on|off",
  "  reset",
  "  wake",
  "  logs [--from YYYY-MM-DD] [--to YYYY-MM-DD] [--out FILE]",
  "env: TEKUROBO_ADMIN_URL (default http://127.0.0.1:8787),",
  "     TEKUROBO_ACCESS_CLIENT_ID / TEKUROBO_ACCESS_CLIENT_SECRET (Access service token)",
].join("\n");

class CliError extends Error {}

const REPO_ROOT = fileURLToPath(new URL("../", import.meta.url));
const baseUrl = (process.env.TEKUROBO_ADMIN_URL ?? "http://127.0.0.1:8787").replace(/\/+$/, "");

/** Accessのサービストークン（あれば） */
function accessHeaders(): Record<string, string> {
  const id = process.env.TEKUROBO_ACCESS_CLIENT_ID;
  const secret = process.env.TEKUROBO_ACCESS_CLIENT_SECRET;
  if (!id && !secret) return {};
  if (!id || !secret) {
    throw new CliError("set both TEKUROBO_ACCESS_CLIENT_ID and TEKUROBO_ACCESS_CLIENT_SECRET");
  }
  return { "CF-Access-Client-Id": id, "CF-Access-Client-Secret": secret };
}

async function call(path: string, init: RequestInit = {}): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(`${baseUrl}${path}`, {
      ...init,
      headers: { ...accessHeaders(), ...(init.headers as Record<string, string> | undefined) },
      // Accessのログインページへのリダイレクトを、成功と取り違えないため
      redirect: "manual",
    });
  } catch {
    throw new CliError(`cannot reach the admin api at ${baseUrl}. Is wrangler dev running?`);
  }
  if (res.status >= 300 && res.status < 400) {
    throw new CliError(
      `${init.method ?? "GET"} ${path}: redirected (${res.status}). Access needs a service token`,
    );
  }
  if (!res.ok) {
    throw new CliError(`${init.method ?? "GET"} ${path}: ${res.status} ${await res.text()}`);
  }
  return res;
}

const putJson = (path: string, body: unknown) =>
  call(path, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

async function getStatus(): Promise<AdminStatus> {
  const status = parseAdminStatus(await (await call(ADMIN_PATHS.status)).json());
  if (!status) throw new CliError(`unexpected response from ${ADMIN_PATHS.status}`);
  return status;
}

async function issueCode(): Promise<PairingCode> {
  const res = await call(ADMIN_PATHS.pairingCodes, { method: "POST" });
  const code = parsePairingCode(await res.json());
  if (!code) throw new CliError(`unexpected response from ${ADMIN_PATHS.pairingCodes}`);
  return code;
}

/** 機体・consoleのWebSocketにpairを送り、トークンを受け取る。 */
function exchange(role: DeviceRole, device: string | undefined, code: string): Promise<string> {
  const url = wsUrlFor(baseUrl);
  return new Promise((resolvePromise, reject) => {
    const ws = new WebSocket(url);
    const timer = setTimeout(() => {
      ws.close();
      reject(new CliError("no answer from the backend within 10 s"));
    }, 10_000);
    const finish = (fn: () => void) => {
      clearTimeout(timer);
      ws.close();
      fn();
    };
    ws.onopen = () => {
      ws.send(JSON.stringify({ type: "pair", role, ...(device ? { device } : {}), code }));
    };
    ws.onmessage = (e) => {
      const message = parseServerMessage(String(e.data));
      if (message?.type === "paired") finish(() => resolvePromise(message.token));
      if (message?.type === "pair_failed") {
        finish(() => reject(new CliError(`pairing failed: ${message.reason}`)));
      }
    };
    ws.onerror = () => finish(() => reject(new CliError(`cannot connect to ${url}`)));
  });
}

function takeOption(args: string[], name: string): string | undefined {
  const i = args.indexOf(name);
  if (i < 0) return undefined;
  const value = args[i + 1];
  if (value === undefined || value.startsWith("--")) throw new CliError(`${name} needs a value`);
  args.splice(i, 2);
  return value;
}

async function main(argv: string[]): Promise<void> {
  const [command, ...args] = argv;
  switch (command) {
    case "status": {
      const s = await getStatus();
      const up = (v: boolean) => (v ? "up" : "DOWN");
      const { health: h, usage } = s;
      console.log(
        `session=${s.session} input=${s.inputSource} mic=${s.micPaused ? "paused" : "on"}`,
      );
      console.log(
        `stt=${up(h.stt)} llm=${up(h.llm)} tts=${h.tts} search=${up(h.search)} robot=${s.robotConnected ? "connected" : "disconnected"} gesture=${s.gestureEnabled ? "on" : "off"}`,
      );
      console.log(
        `usage(${usage.month}) search=${usage.searchCount} tokens=${usage.inputTokens}/${usage.outputTokens} logs=${s.logCount} public=${s.publicUrl}`,
      );
      console.log(`devices=${s.devices.length}`);
      return;
    }
    case "pair": {
      const out = resolve(takeOption(args, "--out") ?? `${REPO_ROOT}data/pairing_qr.svg`);
      const issued = await issueCode();
      await mkdir(dirname(out), { recursive: true });
      await Bun.write(out, await qrSvg(issued.qr));
      console.log(`code    ${issued.code}`);
      console.log(`expires ${issued.expiresAt}`);
      console.log(`qr      ${issued.qr}`);
      console.log(`svg     ${out}`);
      return;
    }
    case "exchange": {
      const role = takeOption(args, "--role") ?? "robot";
      if (!isDeviceRole(role)) throw new CliError(`--role must be robot or console`);
      const device = takeOption(args, "--device");
      if (role === "console" && !device) throw new CliError("--device is required for a console");
      const code = args[0] ?? (await issueCode()).code;
      const token = await exchange(role, device, code);
      console.log(`token ${token}`);
      if (role === "robot") {
        const { publicUrl } = await getStatus();
        console.log("write to apps/robot/src/config/config.local.json:");
        console.log(JSON.stringify({ backend: { url: wsUrlFor(publicUrl), token } }, null, 2));
      }
      return;
    }
    case "devices": {
      const { devices } = await getStatus();
      if (devices.length === 0) console.log("(no devices)");
      for (const d of devices) {
        console.log(
          `${d.id}  ${d.role.padEnd(7)} ${d.name.padEnd(8)} ${d.registeredAt}  ${d.connected ? "connected" : "-"}`,
        );
      }
      return;
    }
    case "revoke": {
      const id = args[0];
      if (!id) throw new CliError("usage: bun run admin revoke ID");
      await call(`${ADMIN_PATHS.devices}/${encodeURIComponent(id)}`, { method: "DELETE" });
      console.log(`revoked ${id}`);
      return;
    }
    case "source": {
      const source = args[0];
      if (!source) throw new CliError("usage: bun run admin source NAME");
      await putJson(ADMIN_PATHS.inputSource, { source });
      console.log(`input source ${source}`);
      return;
    }
    case "mic": {
      const action = args[0];
      if (action !== "pause" && action !== "resume") {
        throw new CliError("usage: bun run admin mic pause|resume");
      }
      await putJson(ADMIN_PATHS.mic, { paused: action === "pause" });
      console.log(`mic ${action === "pause" ? "paused" : "resumed"}`);
      return;
    }
    case "gesture": {
      const action = args[0];
      if (action !== "on" && action !== "off") {
        throw new CliError("usage: bun run admin gesture on|off");
      }
      await putJson(ADMIN_PATHS.gesture, { enabled: action === "on" });
      console.log(`gesture ${action}`);
      return;
    }
    case "reset": {
      await call(ADMIN_PATHS.reset, { method: "POST" });
      console.log("history cleared");
      return;
    }
    case "wake": {
      await call(ADMIN_PATHS.ttsWake, { method: "POST" });
      console.log("tts wake requested (see tts in `bun run admin status`)");
      return;
    }
    case "logs": {
      const params = new URLSearchParams();
      const from = takeOption(args, "--from");
      const to = takeOption(args, "--to");
      if (from) params.set("from", from);
      if (to) params.set("to", to);
      const out = resolve(takeOption(args, "--out") ?? `${REPO_ROOT}data/logs_export.jsonl`);
      const query = params.size > 0 ? `?${params}` : "";
      const body = await (await call(`${ADMIN_PATHS.logs}${query}`)).text();
      await mkdir(dirname(out), { recursive: true });
      await Bun.write(out, body);
      const lines = body === "" ? 0 : body.trimEnd().split("\n").length;
      console.log(`${lines} lines -> ${out}`);
      return;
    }
    default:
      throw new CliError(USAGE);
  }
}

try {
  await main(process.argv.slice(2));
} catch (e) {
  if (!(e instanceof CliError)) throw e;
  console.error(e.message);
  process.exit(1);
}

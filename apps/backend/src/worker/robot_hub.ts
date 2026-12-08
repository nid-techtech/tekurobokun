// RobotHub（Durable Object、SQLiteストレージ）：1つだけ作る（名前は固定）。中身はHub（hub.ts）。
// WebSocket Hibernation APIで機体・consoleの接続を受ける（ctx.acceptWebSocket）。
// 休止から戻るとconstructorが走り直し、Hubが保存した状態と接続の添付を読み直す。
// alarmは、会話ログの古い行の削除（1日1回）に使う。会話のタイマー（聞き取り・再生・履歴の区切り）は
// setTimeoutのまま（予定されたsetTimeoutがある間は休止しないため、途中の状態は失われない）。

import { DurableObject } from "cloudflare:workers";
import { Hub, originOf } from "./hub.ts";
import { parseVars } from "./vars.ts";

/** RobotHubの名前（1つだけ） */
export const ROBOT_HUB_NAME = "robot-hub";
const DAY_MS = 24 * 60 * 60 * 1000;

const log = (line: string) => console.log(`[robot-hub] ${line}`);

export class RobotHub extends DurableObject<Env> {
  private readonly hub: Hub;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.hub = new Hub({
      config: parseVars(env),
      sql: ctx.storage.sql,
      sockets: () => ctx.getWebSockets(),
      log,
    });
    // 初めて作られたとき（alarmがない）は、すぐ1回消し、以後は1日1回。
    void ctx.blockConcurrencyWhile(async () => {
      if ((await ctx.storage.getAlarm()) === null) await ctx.storage.setAlarm(Date.now());
    });
  }

  /** `/ws`のWebSocketの要求（Workerの入口から渡る）。 */
  override async fetch(request: Request): Promise<Response> {
    if (request.headers.get("upgrade")?.toLowerCase() !== "websocket") {
      return new Response("Expected a WebSocket", { status: 426 });
    }
    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    this.ctx.acceptWebSocket(server);
    this.hub.accept(server, originOf(request));
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (typeof message !== "string") return;
    await this.hub.message(ws, message);
  }

  override async webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
    this.hub.closed(ws);
    // 閉じる応答はランタイムが返す（web_socket_auto_reply_to_close）。古い互換日付でも閉じるように呼ぶ。
    try {
      ws.close(code, reason);
    } catch {
      // すでに閉じている・閉じられないコード（1005・1006など）
    }
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    this.hub.closed(ws);
  }

  override async alarm(): Promise<void> {
    try {
      this.hub.pruneLogs();
    } catch (e) {
      log(`pruning logs failed: ${e instanceof Error ? e.message : String(e)}`);
    }
    await this.ctx.storage.setAlarm(Date.now() + DAY_MS);
  }
}

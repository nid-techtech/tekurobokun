// Workerの入口（imple 3節）：要求を振り分ける。
// - `/ws`：機体・consoleのWebSocket。RobotHub（1つだけ）へ渡す
// - それ以外：consoleの静的ファイル（assets。wrangler.jsoncのrun_worker_firstで/wsだけ先にここを通る）
// 管理用API（`/admin/api/*`・`/admin/events`）とAccessの確認はT13-4で足す。

import { ROBOT_HUB_NAME } from "./robot_hub.ts";

export { RobotHub } from "./robot_hub.ts";

/** 機体・consoleのWebSocketのパス（console・機体と同じ） */
const WS_PATH = "/ws";

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === WS_PATH) return env.ROBOT_HUB.getByName(ROBOT_HUB_NAME).fetch(request);
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;

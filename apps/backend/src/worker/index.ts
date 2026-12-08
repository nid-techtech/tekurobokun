// Workerの入口（imple 3節）：要求を振り分ける。
// - `/ws`：機体・consoleのWebSocket。RobotHub（1つだけ）へ渡す
// - `/admin/api/*`・`/admin/events`：管理用API。別のサイトからの要求を断り、AccessのJWTを確かめてから
//   RobotHubへ渡す（`vars.access.enabled`が`false`のときだけJWTの確認を外す。`wrangler dev`用）
// - それ以外：静的ファイル（assets。wrangler.jsoncのrun_worker_firstで、上のパスだけ先にここを通る）

import { ADMIN_PATHS } from "@tekurobokun/protocol";
import { checkAccess, isSameOrigin } from "./access.ts";
import { adminError } from "./admin_api.ts";
import { ADMIN_API_PREFIX, ROBOT_HUB_NAME, WS_PATH } from "./robot_hub.ts";
import { parseAccessVars } from "./vars.ts";

export { RobotHub } from "./robot_hub.ts";

export default {
  async fetch(request, env): Promise<Response> {
    const { pathname } = new URL(request.url);
    const hub = () => env.ROBOT_HUB.getByName(ROBOT_HUB_NAME);
    if (pathname === WS_PATH) return hub().fetch(request);
    if (pathname === ADMIN_PATHS.events || pathname.startsWith(ADMIN_API_PREFIX)) {
      if (!isSameOrigin(request)) return adminError(403, "cross-origin request");
      const access = await checkAccess(request, parseAccessVars(env));
      if (!access.ok) {
        console.log(`[worker] admin ${request.method} ${pathname} refused: ${access.reason}`);
        return adminError(
          access.status,
          access.status === 500 ? "access misconfigured" : "forbidden",
        );
      }
      return hub().fetch(request);
    }
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;

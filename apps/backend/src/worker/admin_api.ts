// 管理用APIのHTTP（imple 4節）。Workerの入口でAccessの確認を済ませた要求だけが、RobotHubを通ってここに来る。
// 機体・consoleのトークンでは呼べない（トークンは見ない。Accessだけで守る）。
// `/admin/events`（WebSocket）はRobotHubが受け、ここでは扱わない。

import {
  ADMIN_PATHS,
  type PairingCode,
  pairingQrText,
  parseGestureRequest,
  parseInputSourceRequest,
  parseLogsRange,
  parseMicRequest,
} from "@tekurobokun/protocol";
import { jstDate, toJstIso } from "../core/time.ts";
import type { Hub } from "./hub.ts";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
export const adminError = (status: number, message: string) => json({ error: message }, status);
const noContent = () => new Response(null, { status: 204 });
const methodNotAllowed = () => adminError(405, "method not allowed");

/** 本文のJSON。読めなければnull。 */
async function readJson(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    return null;
  }
}

/** `/admin/api/*`の要求を処理する。 */
export async function handleAdminApi(hub: Hub, req: Request): Promise<Response> {
  const url = new URL(req.url);
  const { pathname } = url;
  const method = req.method;

  if (pathname === ADMIN_PATHS.status) {
    return method === "GET" ? json(hub.adminStatus()) : methodNotAllowed();
  }
  if (pathname === ADMIN_PATHS.pairingCodes) {
    if (method !== "POST") return methodNotAllowed();
    const { code, expiresAt } = hub.issuePairingCode();
    const body: PairingCode = {
      code,
      expiresAt: toJstIso(expiresAt),
      qr: pairingQrText(hub.adminStatus().publicUrl, code),
    };
    return json(body, 201);
  }
  const devicePrefix = `${ADMIN_PATHS.devices}/`;
  if (pathname.startsWith(devicePrefix)) {
    if (method !== "DELETE") return methodNotAllowed();
    const id = decodeURIComponent(pathname.slice(devicePrefix.length));
    return hub.revokeDevice(id) ? noContent() : adminError(404, "no such device");
  }
  if (pathname === ADMIN_PATHS.inputSource) {
    if (method !== "PUT") return methodNotAllowed();
    const body = parseInputSourceRequest(await readJson(req));
    if (!body) return adminError(400, "expected { source: string }");
    return hub.sources.setActive(body.source)
      ? noContent()
      : adminError(400, "no such input source");
  }
  if (pathname === ADMIN_PATHS.mic) {
    if (method !== "PUT") return methodNotAllowed();
    const body = parseMicRequest(await readJson(req));
    if (!body) return adminError(400, "expected { paused: boolean }");
    hub.sources.setMicPaused(body.paused);
    return noContent();
  }
  if (pathname === ADMIN_PATHS.gesture) {
    if (method !== "PUT") return methodNotAllowed();
    const body = parseGestureRequest(await readJson(req));
    if (!body) return adminError(400, "expected { enabled: boolean }");
    hub.setGestureEnabled(body.enabled);
    return noContent();
  }
  if (pathname === ADMIN_PATHS.reset) {
    if (method !== "POST") return methodNotAllowed();
    hub.session.resetHistory();
    return noContent();
  }
  if (pathname === ADMIN_PATHS.ttsWake) {
    if (method !== "POST") return methodNotAllowed();
    // 起きるのは待たない（状態の変化は/admin/eventsで知らせる）。
    void hub.wakeTts();
    return new Response(null, { status: 202 });
  }
  if (pathname === ADMIN_PATHS.logs) {
    if (method !== "GET") return methodNotAllowed();
    const range = parseLogsRange(url.searchParams);
    if (!range) return adminError(400, "from and to must be YYYY-MM-DD (from <= to)");
    const lines = hub.exportLogs(range);
    const name = `tekurobokun_logs_${range.from ?? "all"}_${range.to ?? jstDate(hub.clock.now())}.jsonl`;
    return new Response(lines.length > 0 ? `${lines.join("\n")}\n` : "", {
      headers: {
        "content-type": "application/jsonl; charset=utf-8",
        "content-disposition": `attachment; filename="${name}"`,
        "cache-control": "no-store",
      },
    });
  }
  return adminError(404, "not found");
}

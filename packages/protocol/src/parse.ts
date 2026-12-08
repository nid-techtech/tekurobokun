import {
  ADMIN_EVENT_KINDS,
  type AdminEvent,
  type AdminEventKind,
  type AdminStatus,
  AUTH_REQUIRED_REASONS,
  type AuthRequiredReason,
  type Citation,
  type ClientMessage,
  type ConsoleSettings,
  DEVICE_ROLES,
  type Device,
  type DeviceRole,
  EMOTIONS,
  type Emotion,
  GESTURES,
  type Gesture,
  type GestureRequest,
  type Health,
  type HelloMessage,
  HISTORY_CLEARED_REASONS,
  type HistoryClearedReason,
  type InputSourceRequest,
  type LogsRange,
  type MicRequest,
  PAIR_FAILED_REASONS,
  type PairFailedReason,
  type PairingCode,
  PROTOCOL_VERSION,
  type ProtocolMismatchMessage,
  type Reply,
  SESSION_STATES,
  type ServerMessage,
  type SessionState,
  TTS_STATES,
  type TtsState,
  type Turn,
  type TurnSearch,
  type Usage,
  VIAS,
  type Via,
} from "./types.ts";

// 受け取ったメッセージを検証する。形が崩れていれば null を返す。
// 返す値は、型にある項目だけで組み立て直す（余分な項目は持ち込まない）。

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === "string";
const isBool = (v: unknown): v is boolean => typeof v === "boolean";
const isNonNegNum = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v) && v >= 0;
const isIndex = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;
const isStrOrNull = (v: unknown): v is string | null => v === null || isStr(v);
const oneOf =
  <T>(list: readonly T[]) =>
  (v: unknown): v is T =>
    (list as readonly unknown[]).includes(v);

export const isEmotion = oneOf<Emotion>(EMOTIONS);
export const isGesture = oneOf<Gesture>(GESTURES);
export const isTtsState = oneOf<TtsState>(TTS_STATES);
export const isSessionState = oneOf<SessionState>(SESSION_STATES);
export const isDeviceRole = oneOf<DeviceRole>(DEVICE_ROLES);
const isVia = oneOf<Via>(VIAS);
const isAuthReason = oneOf<AuthRequiredReason>(AUTH_REQUIRED_REASONS);
const isPairFailedReason = oneOf<PairFailedReason>(PAIR_FAILED_REASONS);
const isClearedReason = oneOf<HistoryClearedReason>(HISTORY_CLEARED_REASONS);
const isAdminEventKind = oneOf<AdminEventKind>(ADMIN_EVENT_KINDS);

/** http・httpsの絶対URLだけを受け付ける（javascript: などを出典として表示しない） */
function isHttpUrl(v: unknown): v is string {
  if (!isStr(v)) return false;
  try {
    const { protocol } = new URL(v);
    return protocol === "http:" || protocol === "https:";
  } catch {
    return false;
  }
}

function toObj(raw: string | unknown): Obj | null {
  if (!isStr(raw)) return isObj(raw) ? raw : null;
  try {
    const v: unknown = JSON.parse(raw);
    return isObj(v) ? v : null;
  } catch {
    return null;
  }
}

/** 要素をすべて変換できたときだけ配列を返す */
function toList<T>(v: unknown, to: (item: unknown) => T | null): T[] | null {
  if (!Array.isArray(v)) return null;
  const list: T[] = [];
  for (const item of v) {
    const x = to(item);
    if (x === null) return null;
    list.push(x);
  }
  return list;
}

function toCitation(v: unknown): Citation | null {
  if (!isObj(v) || !isStr(v.title) || !isHttpUrl(v.url)) return null;
  return { title: v.title, url: v.url };
}

function toReply(v: Obj): Reply | null {
  if (!isStr(v.say) || !isEmotion(v.emotion) || !isGesture(v.gesture)) return null;
  if (!isNonNegNum(v.thinkingMs)) return null;
  return { say: v.say, emotion: v.emotion, gesture: v.gesture, thinkingMs: v.thinkingMs };
}

function toSearch(v: unknown): TurnSearch | null {
  if (!isObj(v) || !isStr(v.query) || !isStr(v.preSay)) return null;
  if (!(v.searchMs === null || isNonNegNum(v.searchMs))) return null;
  if (!(v.ok === null || isBool(v.ok))) return null;
  const citations = toList(v.citations, toCitation);
  if (!citations) return null;
  return { query: v.query, preSay: v.preSay, searchMs: v.searchMs, ok: v.ok, citations };
}

function toTurn(v: unknown): Turn | null {
  if (!isObj(v)) return null;
  if (!isStr(v.id) || !isStr(v.at) || !isStr(v.source) || !isVia(v.via) || !isStr(v.text)) {
    return null;
  }
  const turn: Turn = { id: v.id, at: v.at, source: v.source, via: v.via, text: v.text };
  if (v.ignored !== undefined) {
    if (v.ignored !== true) return null;
    turn.ignored = true;
  }
  if (v.reply !== undefined) {
    const reply = isObj(v.reply) ? toReply(v.reply) : null;
    if (!reply) return null;
    turn.reply = reply;
  }
  if (v.search !== undefined) {
    const search = toSearch(v.search);
    if (!search) return null;
    turn.search = search;
  }
  return turn;
}

function toHealth(v: unknown): Health | null {
  if (!isObj(v)) return null;
  if (!isBool(v.stt) || !isBool(v.llm) || !isBool(v.search) || !isTtsState(v.tts)) return null;
  if (!isBool(v.robot)) return null;
  return { stt: v.stt, llm: v.llm, search: v.search, tts: v.tts, robot: v.robot };
}

function toSettings(v: unknown): ConsoleSettings | null {
  if (!isObj(v) || !isObj(v.prompt)) return null;
  const { prompt } = v;
  if (!isNonNegNum(v.autosendMs) || !isNonNegNum(v.fontSizePx) || !isNonNegNum(v.bottomInsetPx)) {
    return null;
  }
  if (!isNonNegNum(v.idleResetMs)) return null;
  if (!isStr(prompt.user) || !isStr(prompt.host) || !isStr(prompt.dir)) return null;
  return {
    autosendMs: v.autosendMs,
    fontSizePx: v.fontSizePx,
    bottomInsetPx: v.bottomInsetPx,
    prompt: { user: prompt.user, host: prompt.host, dir: prompt.dir },
    idleResetMs: v.idleResetMs,
  };
}

function toHello(v: Obj): HelloMessage | null {
  if (!isStrOrNull(v.token)) return null;
  // v8までの機体・consoleは protocol を送らない。食い違いとして扱えるよう 0 にする。
  if (v.protocol !== undefined && !isIndex(v.protocol)) return null;
  const protocol = v.protocol ?? 0;
  if (v.role === "console") {
    return isStr(v.device)
      ? { type: "hello", protocol, role: "console", device: v.device, token: v.token }
      : null;
  }
  return v.role === "robot" ? { type: "hello", protocol, role: "robot", token: v.token } : null;
}

/** console・robot → RobotHub のメッセージを検証する。 */
export function parseClientMessage(raw: string): ClientMessage | null {
  const v = toObj(raw);
  if (!v) return null;
  switch (v.type) {
    case "hello":
      return toHello(v);
    case "pair": {
      if (!isDeviceRole(v.role) || !isStr(v.code)) return null;
      if (v.device !== undefined && !isStr(v.device)) return null;
      return v.device === undefined
        ? { type: "pair", role: v.role, code: v.code }
        : { type: "pair", role: v.role, device: v.device, code: v.code };
    }
    case "utterance":
      return isStr(v.text) ? { type: "utterance", text: v.text } : null;
    case "playback_done":
      return isStr(v.turnId) && isIndex(v.index)
        ? { type: "playback_done", turnId: v.turnId, index: v.index }
        : null;
    case "listening":
      return isBool(v.active) ? { type: "listening", active: v.active } : null;
    case "voice":
      return isStr(v.wav) && isNonNegNum(v.durationMs)
        ? { type: "voice", wav: v.wav, durationMs: v.durationMs }
        : null;
    default:
      return null;
  }
}

/**
 * helloの版を確かめる。食い違えば、送り返して切断するための protocol_mismatch を返す。
 * 合っていれば null。
 */
export function protocolMismatch(hello: HelloMessage): ProtocolMismatchMessage | null {
  return hello.protocol === PROTOCOL_VERSION
    ? null
    : { type: "protocol_mismatch", expected: PROTOCOL_VERSION };
}

/** RobotHub → console・robot のメッセージを検証する。 */
export function parseServerMessage(raw: string): ServerMessage | null {
  const v = toObj(raw);
  if (!v) return null;
  switch (v.type) {
    case "welcome": {
      const settings = toSettings(v.settings);
      const history = toList(v.history, toTurn);
      return settings && history ? { type: "welcome", settings, history } : null;
    }
    case "status": {
      const health = toHealth(v.health);
      if (!health || !isSessionState(v.session) || !isStr(v.inputSource) || !isBool(v.micPaused)) {
        return null;
      }
      if (!isBool(v.gestureEnabled)) return null;
      return {
        type: "status",
        session: v.session,
        inputSource: v.inputSource,
        micPaused: v.micPaused,
        gestureEnabled: v.gestureEnabled,
        health,
      };
    }
    case "turn_started": {
      const turn = toTurn(v.turn);
      return turn ? { type: "turn_started", turn } : null;
    }
    case "turn_replied": {
      const reply = toReply(v);
      return reply && isStr(v.turnId) ? { type: "turn_replied", turnId: v.turnId, ...reply } : null;
    }
    case "turn_search_started":
      if (
        !isStr(v.turnId) ||
        !isStr(v.query) ||
        !isStr(v.preSay) ||
        !isEmotion(v.emotion) ||
        !isNonNegNum(v.thinkingMs)
      ) {
        return null;
      }
      return {
        type: "turn_search_started",
        turnId: v.turnId,
        query: v.query,
        preSay: v.preSay,
        emotion: v.emotion,
        thinkingMs: v.thinkingMs,
      };
    case "turn_search_done": {
      const citations = toList(v.citations, toCitation);
      if (!citations || !isStr(v.turnId) || !isNonNegNum(v.searchMs) || !isBool(v.ok)) {
        return null;
      }
      return {
        type: "turn_search_done",
        turnId: v.turnId,
        searchMs: v.searchMs,
        ok: v.ok,
        citations,
      };
    }
    case "turn_ignored":
      return isStr(v.turnId) ? { type: "turn_ignored", turnId: v.turnId } : null;
    case "history_cleared":
      return isStr(v.at) && isClearedReason(v.reason)
        ? { type: "history_cleared", at: v.at, reason: v.reason }
        : null;
    case "speech":
      if (
        !isStr(v.turnId) ||
        !isIndex(v.index) ||
        !isBool(v.last) ||
        !isStr(v.text) ||
        !isEmotion(v.emotion) ||
        !isStr(v.wav)
      ) {
        return null;
      }
      return {
        type: "speech",
        turnId: v.turnId,
        index: v.index,
        last: v.last,
        text: v.text,
        emotion: v.emotion,
        wav: v.wav,
      };
    case "protocol_mismatch":
      return isIndex(v.expected) ? { type: "protocol_mismatch", expected: v.expected } : null;
    case "auth_required":
      return isAuthReason(v.reason) ? { type: "auth_required", reason: v.reason } : null;
    case "paired":
      return isStr(v.token) && v.token !== "" ? { type: "paired", token: v.token } : null;
    case "pair_failed":
      return isPairFailedReason(v.reason) ? { type: "pair_failed", reason: v.reason } : null;
    default:
      return null;
  }
}

// ===== 管理用API =====

function toDevice(v: unknown): Device | null {
  if (!isObj(v) || !isStr(v.id) || !isDeviceRole(v.role) || !isStr(v.name)) return null;
  if (!isStr(v.registeredAt) || !isBool(v.connected)) return null;
  return {
    id: v.id,
    role: v.role,
    name: v.name,
    registeredAt: v.registeredAt,
    connected: v.connected,
  };
}

function toUsage(v: unknown): Usage | null {
  if (!isObj(v) || !isStr(v.month)) return null;
  if (!isIndex(v.searchCount) || !isIndex(v.inputTokens) || !isIndex(v.outputTokens)) return null;
  return {
    month: v.month,
    searchCount: v.searchCount,
    inputTokens: v.inputTokens,
    outputTokens: v.outputTokens,
  };
}

function toAdminStatus(v: Obj): AdminStatus | null {
  const health = toHealth(v.health);
  if (!health || !isSessionState(v.session) || !isStr(v.inputSource) || !isBool(v.micPaused)) {
    return null;
  }
  if (!isBool(v.gestureEnabled) || !isIndex(v.logCount) || !isStr(v.publicUrl)) return null;
  if (!isBool(v.robotConnected)) return null;
  const usage = toUsage(v.usage);
  const devices = toList(v.devices, toDevice);
  if (!usage || !devices) return null;
  return {
    session: v.session,
    inputSource: v.inputSource,
    micPaused: v.micPaused,
    gestureEnabled: v.gestureEnabled,
    health,
    usage,
    logCount: v.logCount,
    devices,
    publicUrl: v.publicUrl,
    robotConnected: v.robotConnected,
  };
}

/** GET /admin/api/status の応答を検証する。 */
export function parseAdminStatus(raw: string | unknown): AdminStatus | null {
  const v = toObj(raw);
  return v ? toAdminStatus(v) : null;
}

/** POST /admin/api/pairing-codes の応答を検証する。 */
export function parsePairingCode(raw: string | unknown): PairingCode | null {
  const v = toObj(raw);
  if (!v || !isStr(v.code) || !isStr(v.expiresAt) || !isStr(v.qr)) return null;
  return { code: v.code, expiresAt: v.expiresAt, qr: v.qr };
}

/** WS /admin/events のメッセージを検証する。 */
export function parseAdminEvent(raw: string | unknown): AdminEvent | null {
  const v = toObj(raw);
  if (!v) return null;
  if (v.type === "status") {
    const status = toAdminStatus(v);
    return status ? { type: "status", ...status } : null;
  }
  if (v.type === "event") {
    if (!isStr(v.at) || !isAdminEventKind(v.kind) || !isStr(v.detail)) return null;
    return { type: "event", at: v.at, kind: v.kind, detail: v.detail };
  }
  return null;
}

/** PUT /admin/api/input-source の本文を検証する。 */
export function parseInputSourceRequest(raw: string | unknown): InputSourceRequest | null {
  const v = toObj(raw);
  return v && isStr(v.source) && v.source !== "" ? { source: v.source } : null;
}

/** PUT /admin/api/mic の本文を検証する。 */
export function parseMicRequest(raw: string | unknown): MicRequest | null {
  const v = toObj(raw);
  return v && isBool(v.paused) ? { paused: v.paused } : null;
}

/** PUT /admin/api/gesture の本文を検証する。 */
export function parseGestureRequest(raw: string | unknown): GestureRequest | null {
  const v = toObj(raw);
  return v && isBool(v.enabled) ? { enabled: v.enabled } : null;
}

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

/** 実在する日付の`YYYY-MM-DD`か */
function isDate(v: string): boolean {
  const m = DATE_PATTERN.exec(v);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d;
}

/**
 * GET /admin/api/logs.jsonl の絞り込み（`?from=YYYY-MM-DD&to=YYYY-MM-DD`）を検証する。
 * どちらも省略できる。日付が崩れているか、fromがtoより後なら null。
 */
export function parseLogsRange(params: URLSearchParams): LogsRange | null {
  const range: LogsRange = {};
  const from = params.get("from");
  const to = params.get("to");
  if (from !== null) {
    if (!isDate(from)) return null;
    range.from = from;
  }
  if (to !== null) {
    if (!isDate(to)) return null;
    range.to = to;
  }
  if (range.from !== undefined && range.to !== undefined && range.from > range.to) return null;
  return range;
}

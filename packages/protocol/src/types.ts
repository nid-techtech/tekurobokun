// WebSocketでやり取りするメッセージと、管理用APIの型（imple 4節）。
// Worker（RobotHub）・console・robot・管理ページが共有する。
// 形を壊す変更のたびに PROTOCOL_VERSION を上げる。古い版との互換は保たない（同時に更新する）。

/** やりとりの形の版。機体・console・管理ページとRobotHubの形を壊す変更のたびに上げる */
export const PROTOCOL_VERSION = 1;

export const SESSION_STATES = [
  "idle",
  "listening",
  "judging",
  "thinking",
  "searching",
  "speaking",
] as const;
export type SessionState = (typeof SESSION_STATES)[number];

export const EMOTIONS = ["neutral", "happy", "surprised", "curious", "troubled"] as const;
export type Emotion = (typeof EMOTIONS)[number];

export const GESTURES = ["none", "shake", "look_left", "look_right"] as const;
export type Gesture = (typeof GESTURES)[number];

/** 声（tts）の状態。稼働中・起動中・休止・落ちている */
export const TTS_STATES = ["running", "starting", "sleeping", "down"] as const;
export type TtsState = (typeof TTS_STATES)[number];

/** 外部サービスの状態と、機体の接続の有無 */
export type Health = { stt: boolean; llm: boolean; search: boolean; tts: TtsState; robot: boolean };

/** 検索の出典（ページ名とURL。URLはhttp・httpsだけ） */
export type Citation = { title: string; url: string };

/** 入力元。`robot`（機体のマイク）か、設定のconsoleの名前（`tablet`・`phone`など） */
export type InputSource = string;
export const ROBOT_SOURCE = "robot";

export const VIAS = ["mic", "text"] as const;
export type Via = (typeof VIAS)[number];

export type Reply = { say: string; emotion: Emotion; gesture: Gesture; thinkingMs: number };

/** 検索したターンの検索の情報。searchMs・okは、検索が終わるまでnull。citationsは終わるまで空 */
export type TurnSearch = {
  query: string;
  preSay: string;
  searchMs: number | null;
  ok: boolean | null;
  citations: Citation[];
};

export type Turn = {
  id: string;
  /** ISO 8601 */
  at: string;
  source: InputSource;
  via: Via;
  text: string;
  /** 聞き流した発言（返事をしなかった） */
  ignored?: true;
  reply?: Reply;
  search?: TurnSearch;
};

export type ConsoleSettings = {
  autosendMs: number;
  fontSizePx: number;
  /** 入力ページの下に空ける余白（キーボードとのずれの調節） */
  bottomInsetPx: number;
  prompt: { user: string; host: string; dir: string };
  /** だれも話さない時間で履歴を区切るまでの時間（区切りの行の「{seconds}秒」に使う） */
  idleResetMs: number;
};

export const DEVICE_ROLES = ["console", "robot"] as const;
export type DeviceRole = (typeof DEVICE_ROLES)[number];

// console・robot → RobotHub（未登録でも受け付けるのはhelloとpairだけ）
/**
 * protocol は送り手の PROTOCOL_VERSION。食い違えば RobotHub は protocol_mismatch を返して切断する。
 * protocol を送らない hello（v8までの版）は、検証で 0 として扱う。
 */
export type ConsoleHelloMessage = {
  type: "hello";
  protocol: number;
  role: "console";
  device: string;
  token: string | null;
};
export type RobotHelloMessage = {
  type: "hello";
  protocol: number;
  role: "robot";
  token: string | null;
};
export type HelloMessage = ConsoleHelloMessage | RobotHelloMessage;
export type PairMessage = { type: "pair"; role: DeviceRole; device?: string; code: string };

// console → RobotHub
export type UtteranceMessage = { type: "utterance"; text: string };

// robot → RobotHub
export type PlaybackDoneMessage = { type: "playback_done"; turnId: string; index: number };
/** 声を検出した（true）・取り消した（false） */
export type ListeningMessage = { type: "listening"; active: boolean };
export type VoiceMessage = { type: "voice" /** base64 */; wav: string; durationMs: number };

export type ConsoleMessage = ConsoleHelloMessage | PairMessage | UtteranceMessage;
export type RobotMessage =
  | RobotHelloMessage
  | PairMessage
  | PlaybackDoneMessage
  | ListeningMessage
  | VoiceMessage;
export type ClientMessage = ConsoleMessage | RobotMessage;

// RobotHub → 接続元のみ
/** helloの版が食い違った。送ったあと切断する */
export type ProtocolMismatchMessage = { type: "protocol_mismatch"; expected: number };
export const AUTH_REQUIRED_REASONS = ["missing", "invalid", "revoked"] as const;
export type AuthRequiredReason = (typeof AUTH_REQUIRED_REASONS)[number];
export type AuthRequiredMessage = { type: "auth_required"; reason: AuthRequiredReason };
export type PairedMessage = { type: "paired"; token: string };
export const PAIR_FAILED_REASONS = [
  "invalid",
  "expired",
  "rate_limited",
  "unknown_device",
] as const;
export type PairFailedReason = (typeof PAIR_FAILED_REASONS)[number];
export type PairFailedMessage = { type: "pair_failed"; reason: PairFailedReason };

// RobotHub → console・robot（両方に配信）
export type WelcomeMessage = { type: "welcome"; settings: ConsoleSettings; history: Turn[] };
export type StatusMessage = {
  type: "status";
  session: SessionState;
  inputSource: InputSource;
  micPaused: boolean;
  gestureEnabled: boolean;
  health: Health;
};
export type TurnStartedMessage = { type: "turn_started"; turn: Turn };
export type TurnRepliedMessage = { type: "turn_replied"; turnId: string } & Reply;
export type TurnSearchStartedMessage = {
  type: "turn_search_started";
  turnId: string;
  query: string;
  preSay: string;
  emotion: Emotion;
  thinkingMs: number;
};
export type TurnSearchDoneMessage = {
  type: "turn_search_done";
  turnId: string;
  searchMs: number;
  ok: boolean;
  citations: Citation[];
};
/** 返事をしないと決めた発言 */
export type TurnIgnoredMessage = { type: "turn_ignored"; turnId: string };
export const HISTORY_CLEARED_REASONS = ["idle", "manual"] as const;
export type HistoryClearedReason = (typeof HISTORY_CLEARED_REASONS)[number];
export type HistoryClearedMessage = {
  type: "history_cleared";
  at: string;
  reason: HistoryClearedReason;
};

// RobotHub → robot のみ
export type SpeechMessage = {
  type: "speech";
  turnId: string;
  index: number;
  last: boolean;
  text: string;
  emotion: Emotion;
  /** base64 */
  wav: string;
};

export type BroadcastMessage =
  | WelcomeMessage
  | StatusMessage
  | TurnStartedMessage
  | TurnRepliedMessage
  | TurnSearchStartedMessage
  | TurnSearchDoneMessage
  | TurnIgnoredMessage
  | HistoryClearedMessage;
export type DirectMessage =
  | ProtocolMismatchMessage
  | AuthRequiredMessage
  | PairedMessage
  | PairFailedMessage;
export type ServerMessage = BroadcastMessage | SpeechMessage | DirectMessage;

// ===== 管理用API（Accessで守るパス） =====

export const ADMIN_PATHS = {
  status: "/admin/api/status",
  pairingCodes: "/admin/api/pairing-codes",
  /** DELETE {devices}/{id} */
  devices: "/admin/api/devices",
  inputSource: "/admin/api/input-source",
  mic: "/admin/api/mic",
  gesture: "/admin/api/gesture",
  reset: "/admin/api/reset",
  ttsWake: "/admin/api/tts/wake",
  /** ?from=YYYY-MM-DD&to=YYYY-MM-DD で絞れる */
  logs: "/admin/api/logs.jsonl",
  /** WebSocket */
  events: "/admin/events",
} as const;

export type Device = {
  id: string;
  role: DeviceRole;
  name: string;
  /** ISO 8601 */
  registeredAt: string;
  connected: boolean;
};

/** 月ごとの使用量（JSTの`YYYY-MM`） */
export type Usage = {
  month: string;
  searchCount: number;
  inputTokens: number;
  outputTokens: number;
};

/** GET /admin/api/status */
export type AdminStatus = {
  session: SessionState;
  inputSource: InputSource;
  micPaused: boolean;
  gestureEnabled: boolean;
  health: Health;
  usage: Usage;
  /** 保存している会話ログの行数 */
  logCount: number;
  devices: Device[];
  publicUrl: string;
  robotConnected: boolean;
};

/** POST /admin/api/pairing-codes */
export type PairingCode = {
  code: string;
  /** ISO 8601 */
  expiresAt: string;
  /** QRに入れる文字列（`{publicUrl}/pair#{code}`） */
  qr: string;
};

/** PUT /admin/api/input-source */
export type InputSourceRequest = { source: InputSource };
/** PUT /admin/api/mic */
export type MicRequest = { paused: boolean };
/** PUT /admin/api/gesture */
export type GestureRequest = { enabled: boolean };
/** GET /admin/api/logs.jsonl の絞り込み（JSTの`YYYY-MM-DD`。両端を含む） */
export type LogsRange = { from?: string; to?: string };

export const ADMIN_EVENT_KINDS = [
  "robot_connected",
  "robot_disconnected",
  "paired",
  "unpaired",
  "reset",
  "input_source",
  "mic",
  "gesture",
  "tts_starting",
  "tts_running",
  "service_down",
  "service_up",
] as const;
export type AdminEventKind = (typeof ADMIN_EVENT_KINDS)[number];

/** WS /admin/events で流すもの */
export type AdminStatusEvent = { type: "status" } & AdminStatus;
export type AdminEventMessage = {
  type: "event";
  /** ISO 8601 */
  at: string;
  kind: AdminEventKind;
  detail: string;
};
export type AdminEvent = AdminStatusEvent | AdminEventMessage;

import { describe, expect, test } from "bun:test";
import {
  parseAdminEvent,
  parseAdminStatus,
  parseClientMessage,
  parseGestureRequest,
  parseInputSourceRequest,
  parseLogsRange,
  parseMicRequest,
  parsePairingCode,
  parseServerMessage,
  protocolMismatch,
} from "./parse.ts";
import {
  type AdminEvent,
  type AdminStatus,
  type ClientMessage,
  type ConsoleSettings,
  type Health,
  PROTOCOL_VERSION,
  type Reply,
  type ServerMessage,
  type Turn,
  type TurnSearch,
} from "./types.ts";

const j = (v: unknown) => JSON.stringify(v);
const P = PROTOCOL_VERSION;

const turn: Turn = {
  id: "t1",
  at: "2026-11-14T10:00:00+09:00",
  source: "tablet",
  via: "text",
  text: "こんにちは",
};
const reply: Reply = { say: "やあ。", emotion: "happy", gesture: "none", thinkingMs: 1234 };
const citation = { title: "東京タワー - Wikipedia", url: "https://ja.wikipedia.org/wiki/x" };
const search: TurnSearch = {
  query: "東京タワー 高さ",
  preSay: "調べるね。",
  searchMs: null,
  ok: null,
  citations: [],
};
const settings: ConsoleSettings = {
  autosendMs: 3000,
  fontSizePx: 20,
  bottomInsetPx: 12,
  prompt: { user: "guest", host: "tekurobokun", dir: "~" },
  idleResetMs: 90000,
};
const health: Health = { stt: true, llm: true, search: true, tts: "running", robot: true };
const status = {
  type: "status",
  session: "idle",
  inputSource: "tablet",
  micPaused: false,
  gestureEnabled: true,
  health,
};

describe("PROTOCOL_VERSION", () => {
  test("整数の1", () => {
    expect(PROTOCOL_VERSION).toBe(1);
  });
});

describe("parseClientMessage", () => {
  const valid: ClientMessage[] = [
    { type: "hello", protocol: P, role: "console", device: "tablet", token: null },
    { type: "hello", protocol: P, role: "console", device: "tablet", token: "abc" },
    { type: "hello", protocol: P, role: "robot", token: null },
    { type: "hello", protocol: P, role: "robot", token: "abc" },
    { type: "hello", protocol: 2, role: "robot", token: "abc" },
    { type: "pair", role: "console", device: "phone", code: "ABCD-EFGH" },
    { type: "pair", role: "robot", code: "abcdefgh" },
    { type: "utterance", text: "こんにちは" },
    { type: "utterance", text: "" },
    { type: "playback_done", turnId: "t1", index: 0 },
    { type: "listening", active: true },
    { type: "listening", active: false },
    { type: "voice", wav: "UklGRg==", durationMs: 1500 },
  ];
  test.each(valid)("正しい形を受け付ける: %o", (msg) => {
    expect(parseClientMessage(j(msg))).toEqual(msg);
  });

  test("余分な項目は落とす", () => {
    expect(
      parseClientMessage(
        j({ type: "hello", protocol: P, role: "robot", token: null, device: "x", extra: 1 }),
      ),
    ).toEqual({ type: "hello", protocol: P, role: "robot", token: null });
  });

  test("protocolを送らないhello（v8まで）は0として受け付ける", () => {
    expect(parseClientMessage(j({ type: "hello", role: "robot", token: null }))).toEqual({
      type: "hello",
      protocol: 0,
      role: "robot",
      token: null,
    });
  });

  const invalid: [string, string][] = [
    ["JSONでない", "{"],
    ["空文字列", ""],
    ["配列", j([])],
    ["null", "null"],
    ["文字列", j("hello")],
    ["typeがない", j({ text: "a" })],
    ["未知のtype", j({ type: "speech", text: "a" })],
    ["roleが未知", j({ type: "hello", protocol: P, role: "admin", token: null })],
    ["helloにtokenがない", j({ type: "hello", protocol: P, role: "robot" })],
    ["tokenが数値", j({ type: "hello", protocol: P, role: "robot", token: 1 })],
    ["protocolが文字列", j({ type: "hello", protocol: "1", role: "robot", token: null })],
    ["protocolが小数", j({ type: "hello", protocol: 1.5, role: "robot", token: null })],
    ["protocolが負", j({ type: "hello", protocol: -1, role: "robot", token: null })],
    ["protocolがnull", j({ type: "hello", protocol: null, role: "robot", token: null })],
    ["consoleでdeviceがない", j({ type: "hello", protocol: P, role: "console", token: null })],
    ["deviceが数値", j({ type: "hello", protocol: P, role: "console", device: 1, token: null })],
    ["pairのcodeがない", j({ type: "pair", role: "robot" })],
    ["pairのroleが未知", j({ type: "pair", role: "admin", code: "ABCD-EFGH" })],
    ["pairのdeviceが数値", j({ type: "pair", role: "console", device: 1, code: "ABCD-EFGH" })],
    ["textがない", j({ type: "utterance" })],
    ["textがnull", j({ type: "utterance", text: null })],
    ["indexが負", j({ type: "playback_done", turnId: "t1", index: -1 })],
    ["indexが小数", j({ type: "playback_done", turnId: "t1", index: 0.5 })],
    ["indexが文字列", j({ type: "playback_done", turnId: "t1", index: "0" })],
    ["turnIdがない", j({ type: "playback_done", index: 0 })],
    ["listeningのactiveがない", j({ type: "listening" })],
    ["voiceのwavがない", j({ type: "voice", durationMs: 1 })],
    ["voiceのdurationMsが負", j({ type: "voice", wav: "", durationMs: -1 })],
  ];
  test.each(invalid)("崩れた形は null: %s", (_, raw) => {
    expect(parseClientMessage(raw)).toBeNull();
  });
});

describe("protocolMismatch", () => {
  test("版が合えば null", () => {
    expect(protocolMismatch({ type: "hello", protocol: P, role: "robot", token: null })).toBeNull();
  });

  test.each([0, P + 1])("版が食い違えば protocol_mismatch: %d", (protocol) => {
    expect(
      protocolMismatch({ type: "hello", protocol, role: "console", device: "tablet", token: "a" }),
    ).toEqual({ type: "protocol_mismatch", expected: P });
  });

  test("protocolを送らないhelloは食い違いになる", () => {
    const hello = parseClientMessage(j({ type: "hello", role: "robot", token: null }));
    expect(hello?.type).toBe("hello");
    if (hello?.type !== "hello") return;
    expect(protocolMismatch(hello)).toEqual({ type: "protocol_mismatch", expected: P });
  });
});

describe("parseServerMessage", () => {
  const valid: ServerMessage[] = [
    { type: "welcome", settings, history: [] },
    {
      type: "welcome",
      settings,
      history: [
        turn,
        { ...turn, id: "t2", reply },
        { ...turn, id: "t3", ignored: true },
        {
          ...turn,
          id: "t4",
          reply,
          search: { ...search, searchMs: 1204, ok: true, citations: [citation] },
        },
      ],
    },
    {
      type: "status",
      session: "idle",
      inputSource: "tablet",
      micPaused: false,
      gestureEnabled: true,
      health,
    },
    {
      type: "status",
      session: "listening",
      inputSource: "robot",
      micPaused: true,
      gestureEnabled: false,
      health,
    },
    {
      type: "status",
      session: "judging",
      inputSource: "robot",
      micPaused: false,
      gestureEnabled: true,
      health,
    },
    {
      type: "status",
      session: "thinking",
      inputSource: "",
      micPaused: false,
      gestureEnabled: true,
      health,
    },
    {
      type: "status",
      session: "searching",
      inputSource: "robot",
      micPaused: false,
      gestureEnabled: true,
      health: { ...health, search: false },
    },
    {
      type: "status",
      session: "speaking",
      inputSource: "phone",
      micPaused: false,
      gestureEnabled: true,
      health: { ...health, tts: "sleeping" },
    },
    { type: "turn_started", turn },
    { type: "turn_started", turn: { ...turn, source: "robot", via: "mic" } },
    { type: "turn_started", turn: { ...turn, search } },
    { type: "turn_replied", turnId: "t1", ...reply },
    { type: "turn_replied", turnId: "t1", ...reply, gesture: "look_left" },
    {
      type: "turn_search_started",
      turnId: "t1",
      query: "東京タワー 高さ",
      preSay: "調べるね。",
      emotion: "curious",
      thinkingMs: 800,
    },
    { type: "turn_search_done", turnId: "t1", searchMs: 1204, ok: true, citations: [citation] },
    { type: "turn_search_done", turnId: "t1", searchMs: 3000, ok: false, citations: [] },
    { type: "turn_ignored", turnId: "t1" },
    { type: "history_cleared", at: "2026-11-14T10:00:00+09:00", reason: "idle" },
    { type: "history_cleared", at: "2026-11-14T10:00:00+09:00", reason: "manual" },
    {
      type: "speech",
      turnId: "t1",
      index: 2,
      last: true,
      text: "やあ。",
      emotion: "curious",
      wav: "UklGRg==",
    },
    { type: "protocol_mismatch", expected: P },
    { type: "auth_required", reason: "missing" },
    { type: "auth_required", reason: "invalid" },
    { type: "auth_required", reason: "revoked" },
    { type: "paired", token: "abc" },
    { type: "pair_failed", reason: "invalid" },
    { type: "pair_failed", reason: "expired" },
    { type: "pair_failed", reason: "rate_limited" },
    { type: "pair_failed", reason: "unknown_device" },
  ];
  test.each(valid)("正しい形を受け付ける: %o", (msg) => {
    expect(parseServerMessage(j(msg))).toEqual(msg);
  });

  test("感情はすべて受け付ける", () => {
    for (const emotion of ["neutral", "happy", "surprised", "curious", "troubled"]) {
      expect(
        parseServerMessage(j({ type: "turn_replied", turnId: "t1", ...reply, emotion })),
      ).not.toBeNull();
    }
  });

  test("身振りはすべて受け付ける", () => {
    for (const gesture of ["none", "shake", "look_left", "look_right"]) {
      expect(
        parseServerMessage(j({ type: "turn_replied", turnId: "t1", ...reply, gesture })),
      ).not.toBeNull();
    }
  });

  test("ttsの状態はすべて受け付ける", () => {
    for (const tts of ["running", "starting", "sleeping", "down"]) {
      expect(parseServerMessage(j({ ...status, health: { ...health, tts } }))).not.toBeNull();
    }
  });

  test("ネストした余分な項目も落とす", () => {
    const parsed = parseServerMessage(
      j({
        type: "turn_started",
        turn: {
          ...turn,
          secret: 1,
          reply: { ...reply, raw: "x" },
          search: { ...search, citations: [{ ...citation, snippet: "x" }] },
        },
        extra: 1,
      }),
    );
    expect(parsed).toEqual({
      type: "turn_started",
      turn: { ...turn, reply, search: { ...search, citations: [citation] } },
    });
  });

  const invalid: [string, unknown][] = [
    ["クライアント向けのtype", { type: "utterance", text: "a" }],
    ["settingsがない", { type: "welcome", history: [] }],
    [
      "promptが欠ける",
      { type: "welcome", settings: { ...settings, prompt: { user: "a" } }, history: [] },
    ],
    ["autosendMsが負", { type: "welcome", settings: { ...settings, autosendMs: -1 }, history: [] }],
    [
      "bottomInsetPxがない",
      { type: "welcome", settings: { ...settings, bottomInsetPx: undefined }, history: [] },
    ],
    [
      "bottomInsetPxが負",
      { type: "welcome", settings: { ...settings, bottomInsetPx: -1 }, history: [] },
    ],
    ["historyが配列でない", { type: "welcome", settings, history: {} }],
    ["historyに崩れた要素", { type: "welcome", settings, history: [turn, { id: "t2" }] }],
    ["sessionが未知", { ...status, session: "sleep" }],
    ["gestureEnabledがない", { ...status, gestureEnabled: undefined }],
    ["health.searchがない", { ...status, health: { ...health, search: undefined } }],
    ["health.ttsが真偽値（v8の形）", { ...status, health: { ...health, tts: true } }],
    ["health.ttsが未知", { ...status, health: { ...health, tts: "booting" } }],
    ["health.llmがない", { ...status, health: { ...health, llm: undefined } }],
    ["health.sttがない", { ...status, health: { ...health, stt: undefined } }],
    ["health.robotがない", { ...status, health: { ...health, robot: undefined } }],
    [
      "v8のhealth",
      {
        ...status,
        health: { backend: true, llm: true, tts: true, stt: true, robot: true },
      },
    ],
    ["inputSourceがない", { ...status, inputSource: undefined }],
    ["micPausedがない", { ...status, micPaused: undefined }],
    ["turnのtextがない", { type: "turn_started", turn: { ...turn, text: undefined } }],
    [
      "turnのsourceがない(v5のdevice)",
      { type: "turn_started", turn: { id: "t1", at: "x", device: "a", via: "text", text: "a" } },
    ],
    ["turnのviaが未知", { type: "turn_started", turn: { ...turn, via: "voice" } }],
    ["turnのignoredがfalse", { type: "turn_started", turn: { ...turn, ignored: false } }],
    ["turnのreplyが崩れている", { type: "turn_started", turn: { ...turn, reply: { say: "a" } } }],
    ["turnのreplyがnull", { type: "turn_started", turn: { ...turn, reply: null } }],
    [
      "turnのreplyにgestureがない（v8の形）",
      {
        type: "turn_started",
        turn: { ...turn, reply: { say: "a", emotion: "happy", thinkingMs: 1 } },
      },
    ],
    [
      "turnのsearchが崩れている",
      { type: "turn_started", turn: { ...turn, search: { query: "a", preSay: "b" } } },
    ],
    [
      "turnのsearchにcitationsがない（v8の形）",
      { type: "turn_started", turn: { ...turn, search: { ...search, citations: undefined } } },
    ],
    [
      "出典のURLがjavascript:",
      {
        type: "turn_started",
        turn: { ...turn, search: { ...search, citations: [{ title: "a", url: "javascript:x" }] } },
      },
    ],
    ["emotionが未知", { type: "turn_replied", turnId: "t1", ...reply, emotion: "angry" }],
    ["gestureが未知", { type: "turn_replied", turnId: "t1", ...reply, gesture: "jump" }],
    ["gestureがない", { type: "turn_replied", turnId: "t1", ...reply, gesture: undefined }],
    ["thinkingMsが文字列", { type: "turn_replied", turnId: "t1", ...reply, thinkingMs: "1" }],
    ["thinkingMsがnull", { type: "turn_replied", turnId: "t1", ...reply, thinkingMs: null }],
    ["turnIdがない", { type: "turn_replied", ...reply }],
    [
      "turn_search_startedのqueryがない",
      { type: "turn_search_started", turnId: "t1", preSay: "a", emotion: "happy", thinkingMs: 1 },
    ],
    [
      "turn_search_doneのokがない",
      { type: "turn_search_done", turnId: "t1", searchMs: 1, citations: [] },
    ],
    [
      "turn_search_doneのcitationsがない",
      { type: "turn_search_done", turnId: "t1", searchMs: 1, ok: true },
    ],
    [
      "turn_search_doneの出典のtitleがない",
      {
        type: "turn_search_done",
        turnId: "t1",
        searchMs: 1,
        ok: true,
        citations: [{ url: "https://example.test/" }],
      },
    ],
    [
      "turn_search_doneの出典のURLが相対",
      {
        type: "turn_search_done",
        turnId: "t1",
        searchMs: 1,
        ok: true,
        citations: [{ title: "a", url: "/wiki/x" }],
      },
    ],
    ["turn_ignoredのturnIdがない", { type: "turn_ignored" }],
    ["history_clearedのreasonが未知", { type: "history_cleared", at: "x", reason: "auto" }],
    [
      "speechのlastがない",
      { type: "speech", turnId: "t1", index: 0, text: "a", emotion: "happy", wav: "" },
    ],
    [
      "speechのwavが数値",
      { type: "speech", turnId: "t1", index: 0, last: false, text: "a", emotion: "happy", wav: 1 },
    ],
    [
      "speechのindexが負",
      {
        type: "speech",
        turnId: "t1",
        index: -1,
        last: false,
        text: "a",
        emotion: "happy",
        wav: "",
      },
    ],
    ["protocol_mismatchのexpectedがない", { type: "protocol_mismatch" }],
    ["protocol_mismatchのexpectedが文字列", { type: "protocol_mismatch", expected: "1" }],
    ["auth_requiredのreasonが未知", { type: "auth_required", reason: "expired" }],
    ["pairedのtokenが空", { type: "paired", token: "" }],
    ["pair_failedのreasonがない", { type: "pair_failed" }],
  ];
  test.each(invalid)("崩れた形は null: %s", (_, msg) => {
    expect(parseServerMessage(j(msg))).toBeNull();
  });

  test("JSONでなければ null", () => {
    expect(parseServerMessage("not json")).toBeNull();
  });
});

describe("管理用API", () => {
  const adminStatus: AdminStatus = {
    session: "idle",
    inputSource: "robot",
    micPaused: false,
    gestureEnabled: true,
    health,
    usage: { month: "2026-11", searchCount: 12, inputTokens: 34567, outputTokens: 890 },
    logCount: 42,
    devices: [
      {
        id: "d1",
        role: "robot",
        name: "robot",
        registeredAt: "2026-11-20T10:00:00+09:00",
        connected: true,
      },
    ],
    publicUrl: "https://example.test",
    robotConnected: true,
  };

  test("statusの応答", () => {
    expect(parseAdminStatus(j(adminStatus))).toEqual(adminStatus);
    expect(parseAdminStatus(adminStatus)).toEqual(adminStatus);
    expect(parseAdminStatus({ ...adminStatus, extra: 1 })).toEqual(adminStatus);
  });

  const invalidStatus: [string, unknown][] = [
    ["端末が崩れている", { ...adminStatus, devices: [{ id: "d1" }] }],
    ["usageが欠ける", { ...adminStatus, usage: { month: "2026-11", searchCount: 1 } }],
    ["usageの数が負", { ...adminStatus, usage: { ...adminStatus.usage, inputTokens: -1 } }],
    ["logCountがない", { ...adminStatus, logCount: undefined }],
    ["robotConnectedがない", { ...adminStatus, robotConnected: undefined }],
    ["gestureEnabledがない", { ...adminStatus, gestureEnabled: undefined }],
    [
      "v8の形（llmModel・searchCount）",
      {
        ...adminStatus,
        usage: undefined,
        llmModel: "main",
        searchCount: { month: "2026-11", count: 12 },
      },
    ],
  ];
  test.each(invalidStatus)("崩れたstatusは null: %s", (_, v) => {
    expect(parseAdminStatus(v)).toBeNull();
  });

  test("登録コードの応答", () => {
    const code = {
      code: "ABCD-EFGH",
      expiresAt: "2026-11-20T10:01:00+09:00",
      qr: "https://example.test/pair#ABCD-EFGH",
    };
    expect(parsePairingCode(j(code))).toEqual(code);
    expect(parsePairingCode({ ...code, qr: undefined })).toBeNull();
  });

  test("できごと", () => {
    const at = "2026-11-20T10:00:00+09:00";
    const events: AdminEvent[] = [
      { type: "status", ...adminStatus },
      ...(
        [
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
        ] as const
      ).map((kind) => ({ type: "event" as const, at, kind, detail: "robot" })),
    ];
    for (const e of events) expect(parseAdminEvent(j(e))).toEqual(e);
    expect(parseAdminEvent(j({ type: "event", at, kind: "boom", detail: "" }))).toBeNull();
    expect(parseAdminEvent(j({ type: "event", at, kind: "llm_timeout", detail: "" }))).toBeNull();
    expect(parseAdminEvent(j({ type: "other" }))).toBeNull();
  });

  test("要求の本文", () => {
    expect(parseInputSourceRequest(j({ source: "phone" }))).toEqual({ source: "phone" });
    expect(parseInputSourceRequest(j({ source: "" }))).toBeNull();
    expect(parseMicRequest(j({ paused: true }))).toEqual({ paused: true });
    expect(parseMicRequest(j({ paused: "yes" }))).toBeNull();
    expect(parseMicRequest("not json")).toBeNull();
    expect(parseGestureRequest(j({ enabled: false }))).toEqual({ enabled: false });
    expect(parseGestureRequest(j({ enabled: 1 }))).toBeNull();
    expect(parseGestureRequest(j({}))).toBeNull();
  });

  test("会話ログの書き出しの絞り込み", () => {
    const q = (s: string) => parseLogsRange(new URLSearchParams(s));
    expect(q("")).toEqual({});
    expect(q("from=2026-09-01")).toEqual({ from: "2026-09-01" });
    expect(q("to=2026-11-30")).toEqual({ to: "2026-11-30" });
    expect(q("from=2026-11-01&to=2026-11-30")).toEqual({ from: "2026-11-01", to: "2026-11-30" });
    expect(q("from=2026-11-30&to=2026-11-30")).toEqual({ from: "2026-11-30", to: "2026-11-30" });
    expect(q("from=2026-12-01&to=2026-11-30")).toBeNull();
    expect(q("from=2026-11-31")).toBeNull();
    expect(q("from=2026-02-29")).toBeNull();
    expect(q("from=2028-02-29")).toEqual({ from: "2028-02-29" });
    expect(q("from=2026-1-1")).toBeNull();
    expect(q("to=2026-11-30T00:00:00Z")).toBeNull();
    expect(q("from=")).toBeNull();
  });
});

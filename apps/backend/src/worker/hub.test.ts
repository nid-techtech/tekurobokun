import { describe, expect, test } from "bun:test";
import {
  ADMIN_PATHS,
  type AdminEvent,
  type AdminStatus,
  PROTOCOL_VERSION,
  parseAdminStatus,
  parsePairingCode,
  type ServerMessage,
} from "@tekurobokun/protocol";
import { bunSql } from "../bun_sql.ts";
import type { LogEntry } from "../core/conversation_log.ts";
import type { Clock, Random, Timers } from "../core/runtime.ts";
import { toJstIso } from "../core/time.ts";
import { DEFAULT_STUB_DATA, StubDialogueEngine } from "../dialogue/stub.ts";
import { DEFAULT_STUB_SEARCH_DATA, StubWebSearcher } from "../search/stub.ts";
import { StubSpeechRecognizer } from "../stt/stub.ts";
import { encodeWav } from "../tts/engine.ts";
import { StubTtsEngine } from "../tts/stub.ts";
import { handleAdminApi } from "./admin_api.ts";
import { CLOSE_PROTOCOL_MISMATCH, CLOSE_REVOKED, Hub, type HubSocket } from "./hub.ts";
import { SqlLogStore } from "./sql_store.ts";
import type { HubConfig } from "./vars.ts";

// Hub（RobotHubの中身）を、bun:sqliteのメモリのDBと偽のWebSocketで動かして確かめる。
// 外部サービスは待ち時間0のスタブ。会話のタイマーは手で進める。

/** 手で進める時計とタイマー。 */
class ManualClock implements Clock, Timers {
  ms = Date.parse("2026-12-08T01:00:00.000Z");
  private queue: { at: number; fn: () => void; id: number }[] = [];
  private nextId = 0;

  now(): number {
    return this.ms;
  }
  set(fn: () => void, ms: number): unknown {
    const id = ++this.nextId;
    this.queue.push({ at: this.ms + ms, fn, id });
    return id;
  }
  clear(handle: unknown): void {
    this.queue = this.queue.filter((t) => t.id !== handle);
  }
  advance(ms: number): void {
    this.ms += ms;
    const due = this.queue.filter((t) => t.at <= this.ms).sort((a, b) => a.at - b.at);
    this.queue = this.queue.filter((t) => t.at > this.ms);
    for (const t of due) t.fn();
  }
}

/** 偽のWebSocket（Durable ObjectのWebSocketの使う部分）。 */
class FakeSocket implements HubSocket {
  sent: ServerMessage[] = [];
  closed: { code?: number; reason?: string } | null = null;
  private attachment: unknown = null;

  send(message: string): void {
    if (this.closed) throw new Error("closed");
    this.sent.push(JSON.parse(message) as ServerMessage);
  }
  close(code?: number, reason?: string): void {
    this.closed = { code, reason };
  }
  serializeAttachment(value: unknown): void {
    this.attachment = structuredClone(value);
  }
  deserializeAttachment(): unknown {
    return structuredClone(this.attachment);
  }
  types(): string[] {
    return this.sent.map((m) => m.type);
  }
  last<T extends ServerMessage["type"]>(type: T): Extract<ServerMessage, { type: T }> | undefined {
    return [...this.sent].reverse().find((m) => m.type === type) as
      | Extract<ServerMessage, { type: T }>
      | undefined;
  }
}

const config: HubConfig = {
  publicUrl: "http://localhost:8787",
  inputSources: { consoles: ["tablet", "phone"], active: "robot" },
  pairing: { codeTtlMs: 60_000, maxFailures: 5, failureWindowMs: 60_000, lockMs: 300_000 },
  stt: { provider: "stub" },
  llm: { provider: "stub" },
  tts: { provider: "stub" },
  dialogue: { questionLoopThreshold: 2 },
  session: { idleResetMs: 90_000 },
  retention: { days: 90 },
  console: {
    autosendMs: 3000,
    fontSizePx: 18,
    bottomInsetPx: 0,
    prompt: { user: "user", host: "nid-techtech", dir: "~/makers" },
  },
  speakingGraceMs: 5000,
  healthRetryMs: 5000,
  historyDisplayTurns: 50,
};

let counter = 0;
const countingRandom: Random = {
  bytes: (n) => Uint8Array.from({ length: n }, (_, i) => (counter++ * 31 + i * 7) % 256),
};

/** 待ち時間0のスタブ・メモリのSQLite・手で進める時計で、Hubを作る（同じsql・socketsで作り直せる）。 */
function setup() {
  const clock = new ManualClock();
  const sql = bunSql();
  const sockets: FakeSocket[] = [];
  const admins: FakeSocket[] = [];
  /** 声を起こす（テストで差し替える） */
  const ttsWake = { run: async () => {} };
  let ids = 0;
  const make = () =>
    new Hub({
      config,
      sql,
      sockets: () => sockets.filter((s) => s.closed === null),
      adminSockets: () => admins.filter((s) => s.closed === null),
      clock,
      timers: clock,
      random: countingRandom,
      newId: () => `turn-${++ids}`,
      services: (usage) => ({
        dialogue: new StubDialogueEngine({ ...DEFAULT_STUB_DATA, delayMs: 0 }),
        tts: new StubTtsEngine({ delayMs: 0 }),
        stt: new StubSpeechRecognizer({ delayMs: 0 }),
        searcher: new StubWebSearcher({ usage, data: { ...DEFAULT_STUB_SEARCH_DATA, delayMs: 0 } }),
        wakeTts: () => ttsWake.run(),
      }),
    });
  const env = { clock, sql, sockets, admins, ttsWake, hub: make() };
  /** 新しい接続（接続元はorigin） */
  const connect = (origin = "203.0.113.1") => {
    const ws = new FakeSocket();
    sockets.push(ws);
    env.hub.accept(ws, origin);
    return ws;
  };
  const send = (ws: FakeSocket, message: object) => env.hub.message(ws, JSON.stringify(message));
  /** 休止から戻る（メモリを捨て、同じSQLiteと接続でHubを作り直す） */
  const wake = () => {
    env.hub = make();
  };
  /** 登録して、トークンでhelloまで済ませた接続 */
  const pairAndHello = async (role: "robot" | "console", device = "tablet") => {
    const ws = connect();
    const { code } = env.hub.issuePairingCode();
    await send(ws, { type: "pair", role, device, code });
    const token = ws.last("paired")?.token ?? null;
    await send(ws, { type: "hello", protocol: PROTOCOL_VERSION, role, device, token });
    return { ws, token };
  };
  /** 管理用の/admin/eventsの接続 */
  const connectAdmin = () => {
    const ws = new FakeSocket();
    admins.push(ws);
    env.hub.acceptAdmin(ws);
    return ws;
  };
  /** 管理用APIを呼ぶ */
  const api = (method: string, path: string, body?: unknown) =>
    handleAdminApi(
      env.hub,
      new Request(`http://localhost:8787${path}`, {
        method,
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
    );
  return Object.assign(env, { connect, send, wake, pairAndHello, connectAdmin, api });
}

/** スタブのSTTが文を返す長さ（1.5秒）の無音のWAV */
const voiceWav = () => Buffer.from(encodeWav(new Int16Array(24_000), 16_000)).toString("base64");

/** スタブ（待ち時間0）の非同期の処理を進める */
const flush = async () => {
  for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0));
};

describe("Hub：登録とトークン", () => {
  test("トークンのないhelloはauth_required。登録コードを交換したトークンでwelcomeとstatus", async () => {
    const h = setup();
    const ws = h.connect();
    await h.send(ws, {
      type: "hello",
      protocol: PROTOCOL_VERSION,
      role: "console",
      device: "tablet",
      token: null,
    });
    expect(ws.last("auth_required")?.reason).toBe("missing");

    const { code } = h.hub.issuePairingCode();
    await h.send(ws, { type: "pair", role: "console", device: "tablet", code });
    const token = ws.last("paired")?.token;
    expect(token).toBeString();
    await h.send(ws, {
      type: "hello",
      protocol: PROTOCOL_VERSION,
      role: "console",
      device: "tablet",
      token,
    });
    expect(ws.types().slice(-2)).toEqual(["welcome", "status"]);
    expect(ws.last("welcome")?.settings.idleResetMs).toBe(90_000);
  });

  test("同じコードの2回目はinvalid。60秒を過ぎたコードはexpired", async () => {
    const h = setup();
    const a = h.connect();
    const { code } = h.hub.issuePairingCode();
    await h.send(a, { type: "pair", role: "robot", code });
    expect(a.last("paired")).toBeDefined();
    const b = h.connect();
    await h.send(b, { type: "pair", role: "robot", code });
    expect(b.last("pair_failed")?.reason).toBe("invalid");

    const next = h.hub.issuePairingCode();
    h.clock.advance(60_000);
    await h.send(b, { type: "pair", role: "robot", code: next.code });
    expect(b.last("pair_failed")?.reason).toBe("expired");
  });

  test("同じ接続元（CF-Connecting-IP）で5回失敗すると、正しいコードでもrate_limited。別の接続元は通る", async () => {
    const h = setup();
    const bad = h.connect("198.51.100.7");
    for (let i = 0; i < 5; i++)
      await h.send(bad, { type: "pair", role: "robot", code: "AAAA-AAAA" });
    const { code } = h.hub.issuePairingCode();
    await h.send(bad, { type: "pair", role: "robot", code });
    expect(bad.last("pair_failed")?.reason).toBe("rate_limited");
    const other = h.connect("198.51.100.8");
    await h.send(other, { type: "pair", role: "robot", code });
    expect(other.last("paired")).toBeDefined();
  });

  test("helloの版が食い違うと、protocol_mismatchを送って切断する（版のないhelloも）", async () => {
    const h = setup();
    const ws = h.connect();
    await h.send(ws, { type: "hello", protocol: PROTOCOL_VERSION + 1, role: "robot", token: null });
    expect(ws.last("protocol_mismatch")?.expected).toBe(PROTOCOL_VERSION);
    expect(ws.closed?.code).toBe(CLOSE_PROTOCOL_MISMATCH);
    const old = h.connect();
    await h.send(old, { type: "hello", role: "robot", token: null });
    expect(old.closed?.code).toBe(CLOSE_PROTOCOL_MISMATCH);
  });

  test("無効化した端末の接続を切り、そのトークンはrevoked", async () => {
    const h = setup();
    const { ws, token } = await h.pairAndHello("console", "phone");
    const id = h.hub.auth.devices()[0]?.id ?? "";
    expect(h.hub.isConnected(id)).toBe(true);
    h.hub.auth.revoke(id);
    h.hub.disconnectDevice(id);
    expect(ws.closed?.code).toBe(CLOSE_REVOKED);
    const again = h.connect();
    await h.send(again, {
      type: "hello",
      protocol: PROTOCOL_VERSION,
      role: "console",
      device: "phone",
      token,
    });
    expect(again.last("auth_required")?.reason).toBe("revoked");
  });

  test("未登録の接続には配信せず、会話のメッセージも受け付けない", async () => {
    const h = setup();
    const stranger = h.connect();
    await h.send(stranger, { type: "utterance", text: "こんにちは" });
    h.hub.sources.setActive("tablet");
    expect(stranger.sent).toEqual([]);
    expect(h.hub.logStore.count()).toBe(0);
  });
});

describe("Hub：会話（スタブ）", () => {
  test("consoleの文字の発言に返事をし、会話ログに1行残す", async () => {
    const h = setup();
    const { ws } = await h.pairAndHello("console", "tablet");
    h.hub.sources.setActive("tablet");
    await h.send(ws, { type: "utterance", text: "こんにちは" });
    expect(ws.types()).toContain("turn_started");
    expect(ws.last("turn_replied")?.say).toBeString();
    // 機体がいないので、返事を得たら待機中
    expect(ws.last("status")?.session).toBe("idle");
    expect(h.hub.logStore.count()).toBe(1);
  });

  test("機体の声（voice）を文字にして返事をし、文の声を機体へ送り、最後のplayback_doneで待機中に戻る", async () => {
    const h = setup();
    const { ws: robot } = await h.pairAndHello("robot");
    expect(robot.last("status")?.health.robot).toBe(true);
    await h.send(robot, { type: "voice", wav: voiceWav(), durationMs: 1500 });
    await flush();
    const speech = robot.sent.filter((m) => m.type === "speech");
    expect(speech.length).toBeGreaterThan(0);
    const last = speech.at(-1);
    if (last?.type !== "speech") throw new Error("no speech");
    expect(last.last).toBe(true);
    expect(robot.last("status")?.session).toBe("speaking");
    await h.send(robot, { type: "playback_done", turnId: last.turnId, index: last.index });
    expect(robot.last("status")?.session).toBe("idle");
    const line = JSON.parse([...h.hub.logStore.export()][0] ?? "{}") as LogEntry;
    expect(line.via).toBe("mic");
    expect(line.stt).not.toBeNull();
  });

  test("機体がすべて切断したら、health.robotをfalseにして配信する", async () => {
    const h = setup();
    const { ws: tablet } = await h.pairAndHello("console", "tablet");
    const { ws: robot } = await h.pairAndHello("robot");
    robot.closed = { code: 1000 };
    h.hub.closed(robot);
    expect(tablet.last("status")?.health.robot).toBe(false);
  });

  test("返事のあと90秒だれも話さなければ、LLMに渡す履歴を区切り、会話ログに残す", async () => {
    const h = setup();
    const { ws } = await h.pairAndHello("console", "tablet");
    h.hub.sources.setActive("tablet");
    await h.send(ws, { type: "utterance", text: "こんにちは" });
    h.clock.advance(89_999);
    expect(ws.last("history_cleared")).toBeUndefined();
    h.clock.advance(1);
    expect(ws.last("history_cleared")?.reason).toBe("idle");
    expect(h.hub.logStore.count()).toBe(2);
  });
});

describe("Hub：休止から戻る", () => {
  test("端末・入力元・マイク・表示用とLLMに渡す履歴・登録コードを、SQLiteから読み直す", async () => {
    const h = setup();
    const { ws: tablet, token } = await h.pairAndHello("console", "tablet");
    h.hub.sources.setActive("tablet");
    h.hub.sources.setMicPaused(true);
    await h.send(tablet, { type: "utterance", text: "こんにちは" });
    const { code } = h.hub.issuePairingCode();
    const before = h.hub.session.snapshot();
    expect(before.llmTurnIds).toHaveLength(1);

    h.wake();
    // 接続の添付が残っているので、helloし直さずに会話を続けられる
    expect(h.hub.isConnected(h.hub.auth.devices()[0]?.id ?? "")).toBe(true);
    expect(h.hub.sources.active()).toBe("tablet");
    expect(h.hub.sources.micPaused()).toBe(true);
    expect(h.hub.session.snapshot()).toEqual(before);
    expect(h.hub.auth.verify(token).ok).toBe(true);
    const phone = h.connect();
    await h.send(phone, { type: "pair", role: "console", device: "phone", code });
    expect(phone.last("paired")).toBeDefined();

    await h.send(tablet, { type: "utterance", text: "もう一回" });
    expect(tablet.last("turn_replied")).toBeDefined();
  });

  test("休止の前に機体がつながっていれば、戻ってもhealth.robotはtrue", async () => {
    const h = setup();
    await h.pairAndHello("robot");
    h.wake();
    expect(h.hub.session.status().health.robot).toBe(true);
  });

  test("失敗の制限も、休止をまたいで続く", async () => {
    const h = setup();
    const bad = h.connect("198.51.100.7");
    for (let i = 0; i < 5; i++)
      await h.send(bad, { type: "pair", role: "robot", code: "AAAA-AAAA" });
    h.wake();
    const { code } = h.hub.issuePairingCode();
    await h.send(bad, { type: "pair", role: "robot", code });
    expect(bad.last("pair_failed")?.reason).toBe("rate_limited");
  });
});

describe("Hub：会話ログの古い行の削除", () => {
  test("retention.days（90日）より古い行だけを消す", () => {
    const h = setup();
    const store = new SqlLogStore(h.sql);
    const day = 24 * 60 * 60 * 1000;
    const at = (ms: number) => toJstIso(h.clock.now() - ms);
    store.append({ kind: "history_cleared", at: at(91 * day), reason: "idle" });
    store.append({ kind: "history_cleared", at: at(90 * day + 1), reason: "idle" });
    store.append({ kind: "history_cleared", at: at(90 * day), reason: "idle" });
    store.append({ kind: "history_cleared", at: at(day), reason: "manual" });
    expect(h.hub.pruneLogs()).toBe(2);
    expect(h.hub.logStore.count()).toBe(2);
    expect(h.hub.pruneLogs()).toBe(0);
  });
});

/** 管理用の接続に流れたもの */
const adminEvents = (ws: FakeSocket) => ws.sent as unknown as AdminEvent[];
const kinds = (ws: FakeSocket) =>
  adminEvents(ws).flatMap((e) => (e.type === "event" ? [`${e.kind}:${e.detail}`] : []));
const lastAdminStatus = (ws: FakeSocket) =>
  [...adminEvents(ws)].reverse().find((e) => e.type === "status") as AdminStatus | undefined;

describe("Hub：管理用API", () => {
  test("状態：会話・入力元・サービス・今月の使用量・会話ログの件数・端末と接続・公開URL", async () => {
    const h = setup();
    await h.pairAndHello("console", "phone");
    const res = await h.api("GET", ADMIN_PATHS.status);
    expect(res.status).toBe(200);
    const status = parseAdminStatus(await res.json());
    expect(status).not.toBeNull();
    expect(status?.usage).toEqual({
      month: "2026-12",
      searchCount: 0,
      inputTokens: 0,
      outputTokens: 0,
    });
    expect(status?.devices.map((d) => [d.role, d.name, d.connected])).toEqual([
      ["console", "phone", true],
    ]);
    expect(status?.publicUrl).toBe("http://localhost:8787");
    expect(status?.gestureEnabled).toBe(true);
  });

  test("登録コードの発行：コード・期限・QRの文字列（201）。交換すると/admin/eventsにpaired", async () => {
    const h = setup();
    const admin = h.connectAdmin();
    expect(adminEvents(admin)[0]?.type).toBe("status");
    const res = await h.api("POST", ADMIN_PATHS.pairingCodes);
    expect(res.status).toBe(201);
    const code = parsePairingCode(await res.json());
    expect(code?.qr).toBe(`http://localhost:8787/pair#${code?.code}`);
    const ws = h.connect();
    await h.send(ws, { type: "pair", role: "robot", code: code?.code });
    expect(kinds(admin).some((k) => k.startsWith("paired:robot robot "))).toBe(true);
  });

  test("端末の無効化：204で接続を切り、unpairedを出す。2回目・知らないidは404", async () => {
    const h = setup();
    const admin = h.connectAdmin();
    const { ws } = await h.pairAndHello("robot");
    const id = h.hub.auth.devices()[0]?.id ?? "";
    expect((await h.api("DELETE", `${ADMIN_PATHS.devices}/${id}`)).status).toBe(204);
    expect(ws.closed?.code).toBe(CLOSE_REVOKED);
    h.hub.closed(ws);
    expect(kinds(admin)).toContain(`unpaired:${id}`);
    expect(kinds(admin)).toContain("robot_disconnected:");
    expect(lastAdminStatus(admin)?.devices).toEqual([]);
    expect((await h.api("DELETE", `${ADMIN_PATHS.devices}/${id}`)).status).toBe(404);
    expect((await h.api("DELETE", `${ADMIN_PATHS.devices}/nope`)).status).toBe(404);
  });

  test("入力元・マイク：切り替えて配信し、できごとを出す。一覧にない入力元・崩れた本文は400", async () => {
    const h = setup();
    const admin = h.connectAdmin();
    const { ws } = await h.pairAndHello("console", "tablet");
    expect((await h.api("PUT", ADMIN_PATHS.inputSource, { source: "tablet" })).status).toBe(204);
    expect((await h.api("PUT", ADMIN_PATHS.mic, { paused: true })).status).toBe(204);
    expect(ws.last("status")?.inputSource).toBe("tablet");
    expect(ws.last("status")?.micPaused).toBe(true);
    expect(kinds(admin)).toEqual(expect.arrayContaining(["input_source:tablet", "mic:paused"]));
    expect((await h.api("PUT", ADMIN_PATHS.inputSource, { source: "tv" })).status).toBe(400);
    expect((await h.api("PUT", ADMIN_PATHS.mic, { paused: "yes" })).status).toBe(400);
  });

  test("身振りの停止：statusのgestureEnabledを変えて配信し、休止をまたいで保つ", async () => {
    const h = setup();
    const admin = h.connectAdmin();
    const { ws } = await h.pairAndHello("robot");
    expect((await h.api("PUT", ADMIN_PATHS.gesture, { enabled: false })).status).toBe(204);
    expect(ws.last("status")?.gestureEnabled).toBe(false);
    expect(kinds(admin)).toContain("gesture:disabled");
    expect((await h.api("PUT", ADMIN_PATHS.gesture, {})).status).toBe(400);
    h.wake();
    expect(h.hub.session.status().gestureEnabled).toBe(false);
  });

  test("履歴の区切り：204で区切りの行を配信し、会話ログとできごと（reset:manual）に残す", async () => {
    const h = setup();
    const admin = h.connectAdmin();
    const { ws } = await h.pairAndHello("console", "tablet");
    expect((await h.api("POST", ADMIN_PATHS.reset)).status).toBe(204);
    expect(ws.last("history_cleared")?.reason).toBe("manual");
    expect(kinds(admin)).toContain("reset:manual");
    expect(h.hub.logStore.count()).toBe(1);
  });

  test("声を起こす：202。起きていれば何もしない。落ちていれば起動中→稼働中、起こしている途中の2回目は何もしない", async () => {
    const h = setup();
    const admin = h.connectAdmin();
    let calls = 0;
    let finish = () => {};
    h.ttsWake.run = () => {
      calls++;
      return new Promise<void>((r) => {
        finish = r;
      });
    };
    expect((await h.api("POST", ADMIN_PATHS.ttsWake)).status).toBe(202);
    expect(calls).toBe(0);

    h.hub.health.markTtsDown();
    expect(kinds(admin)).toContain("service_down:tts");
    await h.api("POST", ADMIN_PATHS.ttsWake);
    await h.api("POST", ADMIN_PATHS.ttsWake);
    expect(calls).toBe(1);
    expect(lastAdminStatus(admin)?.health.tts).toBe("starting");
    finish();
    await flush();
    expect(lastAdminStatus(admin)?.health.tts).toBe("running");
    expect(kinds(admin)).toEqual(expect.arrayContaining(["tts_starting:", "tts_running:"]));
  });

  test("声を起こせなければdownにし、healthRetryMsののちに戻す", async () => {
    const h = setup();
    h.hub.health.markTtsDown();
    h.clock.advance(5000);
    h.hub.health.setTts("sleeping");
    h.ttsWake.run = async () => {
      throw new Error("no container");
    };
    await h.api("POST", ADMIN_PATHS.ttsWake);
    await flush();
    expect(h.hub.health.snapshot().tts).toBe("down");
    h.clock.advance(5000);
    expect(h.hub.health.snapshot().tts).toBe("running");
  });

  test("会話ログの書き出し：JSON Lines（atの昇順）、日付で絞れる。崩れた日付は400", async () => {
    const h = setup();
    const store = new SqlLogStore(h.sql);
    store.append({ kind: "history_cleared", at: "2026-12-07T10:00:00.000+09:00", reason: "idle" });
    store.append({
      kind: "history_cleared",
      at: "2026-12-08T09:00:00.000+09:00",
      reason: "manual",
    });
    const all = await h.api("GET", ADMIN_PATHS.logs);
    expect(all.headers.get("content-type")).toStartWith("application/jsonl");
    expect(all.headers.get("content-disposition")).toContain("attachment");
    const lines = (await all.text()).trimEnd().split("\n");
    expect(lines.map((l) => (JSON.parse(l) as { at: string }).at.slice(0, 10))).toEqual([
      "2026-12-07",
      "2026-12-08",
    ]);
    const one = await h.api("GET", `${ADMIN_PATHS.logs}?from=2026-12-08&to=2026-12-08`);
    expect((await one.text()).trimEnd().split("\n")).toHaveLength(1);
    expect((await h.api("GET", `${ADMIN_PATHS.logs}?from=2026-13-01`)).status).toBe(400);
    expect((await h.api("GET", `${ADMIN_PATHS.logs}?from=2026-12-09&to=2026-12-08`)).status).toBe(
      400,
    );
  });

  test("違うメソッドは405、知らないパスは404", async () => {
    const h = setup();
    expect((await h.api("POST", ADMIN_PATHS.status)).status).toBe(405);
    expect((await h.api("GET", ADMIN_PATHS.reset)).status).toBe(405);
    expect((await h.api("GET", "/admin/api/nope")).status).toBe(404);
  });

  test("機体の接続・切断を、できごとと状態で流す", async () => {
    const h = setup();
    const admin = h.connectAdmin();
    const { ws } = await h.pairAndHello("robot");
    expect(kinds(admin)).toContain("robot_connected:");
    expect(lastAdminStatus(admin)?.robotConnected).toBe(true);
    ws.closed = { code: 1000 };
    h.hub.closed(ws);
    expect(kinds(admin)).toContain("robot_disconnected:");
    expect(lastAdminStatus(admin)?.robotConnected).toBe(false);
  });
});

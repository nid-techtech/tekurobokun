// Hub：RobotHub（Durable Object）の中身。v8のServer（Bun.serve）の役割を、Workersの実行環境から切り離して持つ
// （imple 3節）。Durable ObjectのAPIには、HubSocket（WebSocket）・SqlExec（SQLite）の形だけで依存し、
// bun testではメモリのSQLiteと偽のWebSocketで動かす（hub.test.ts）。
//
// - WebSocket：接続ごとの端末の情報（役割・名前・id・接続元）は、接続に添付して持つ（serializeAttachment）。
//   休止から戻ると、受け付けた接続と添付を読み直す（メモリの集合は持たない）
// - 登録とトークン：v8のServerと同じ。helloの版の食い違いはprotocol_mismatchを送って切断（4002）、
//   トークンが通らなければauth_required、pairは登録コードをトークンと交換する。接続元はCF-Connecting-IP
// - 保存：端末・使用量・会話ログはSQLiteの表。入力元・マイクの一時停止・履歴・登録コードと失敗の記録は
//   state表に書き、休止から戻ったときに読み直す（休止は会話の途中には起きない。タイマーがある間は休止しない）
// - 会話ログの古い行：pruneLogs（RobotHubのalarmから1日1回）で、retention.daysより古い行を消す
// - 管理用API：状態・登録コード・端末の無効化・入力元・マイク・身振りの停止・履歴の区切り・声を起こす・
//   会話ログの書き出し（admin_api.tsがHTTPを受けて呼ぶ）。`/admin/events`に状態とできごとを流す
// - 外部サービス：Phase 13は音声認識・LLM（検索を含む）・声のスタブだけ

import {
  type AdminEvent,
  type AdminEventKind,
  type AdminStatus,
  type BroadcastMessage,
  type DeviceRole,
  type Health,
  type HelloMessage,
  type LogsRange,
  type PairMessage,
  parseClientMessage,
  protocolMismatch,
  type ServerMessage,
  type SpeechMessage,
} from "@tekurobokun/protocol";
import filterDefaults from "../../../../config/filter.default.json" with { type: "json" };
import { fromBase64 } from "../core/bytes.ts";
import { parseFilterConfig, WordListFilter } from "../core/content_filter.ts";
import { ConversationLog } from "../core/conversation_log.ts";
import { DeviceAuth, type IssuedCode, type PairingState } from "../core/device_auth.ts";
import { InputSourceRegistry } from "../core/input_sources.ts";
import {
  type Clock,
  cryptoRandom,
  type Random,
  systemClock,
  systemTimers,
  type Timers,
} from "../core/runtime.ts";
import { ConversationSession, type SessionSnapshot } from "../core/session.ts";
import { jstMonth, sleep, toJstIso } from "../core/time.ts";
import type { DialogueEngine } from "../dialogue/engine.ts";
import { DEFAULT_STUB_DATA, StubDialogueEngine } from "../dialogue/stub.ts";
import type { WebSearcher } from "../search/engine.ts";
import { StubWebSearcher } from "../search/stub.ts";
import { SearchUsage } from "../search/usage.ts";
import type { SpeechRecognizer } from "../stt/engine.ts";
import { StubSpeechRecognizer } from "../stt/stub.ts";
import type { TtsEngine } from "../tts/engine.ts";
import { StubTtsEngine } from "../tts/stub.ts";
import { HubHealth } from "./hub_health.ts";
import {
  migrate,
  SqlDeviceStore,
  type SqlExec,
  SqlLogStore,
  SqlStateStore,
  SqlUsageStore,
} from "./sql_store.ts";
import type { HubConfig } from "./vars.ts";

/** 無効化で切るときのWebSocketのclose code（アプリ用の範囲） */
export const CLOSE_REVOKED = 4001;
/** helloの版が食い違ったときに切る理由のコード */
export const CLOSE_PROTOCOL_MISMATCH = 4002;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Durable ObjectのWebSocketのうち、使う部分。 */
export interface HubSocket {
  send(message: string): void;
  close(code?: number, reason?: string): void;
  serializeAttachment(value: unknown): void;
  deserializeAttachment(): unknown;
}

/** 接続に添付する端末の情報（休止しても残る。16KBまで）。 */
export type Attachment = {
  /** 登録済みと確かめた役割。確かめるまではnull */
  role: DeviceRole | null;
  /** consoleの名前（robotは空） */
  device: string;
  /** 登録済みの端末のid。確かめるまではnull */
  deviceId: string | null;
  /** 接続元（失敗の制限に使う） */
  origin: string;
};

/** 外部サービス（テストで差し替える。なければスタブ） */
export type HubServices = {
  dialogue: DialogueEngine;
  tts: TtsEngine;
  stt: SpeechRecognizer;
  searcher: WebSearcher;
  /** 声を起こし、応答するまで待つ（管理用APIの「ttsを起こす」）。起こせなければ例外 */
  wakeTts: () => Promise<void>;
};

export type HubOptions = {
  config: HubConfig;
  sql: SqlExec;
  /** 機体・consoleのWebSocket（Durable Objectの`ctx.getWebSockets("device")`） */
  sockets: () => HubSocket[];
  /** 管理用の`/admin/events`のWebSocket（`ctx.getWebSockets("admin")`）。なければ流さない */
  adminSockets?: () => HubSocket[];
  clock?: Clock;
  timers?: Timers;
  random?: Random;
  /** 発言のid（テストで差し替える） */
  newId?: () => string;
  services?: (usage: SearchUsage) => HubServices;
  log?: (line: string) => void;
};

/** 接続元：CF-Connecting-IP（Cloudflareが付ける）、なければ"unknown"。 */
export function originOf(req: Request): string {
  return req.headers.get("cf-connecting-ip")?.trim() || "unknown";
}

const STATE_SOURCES = "sources";
const STATE_SESSION = "session";
const STATE_PAIRING = "pairing";
const STATE_GESTURE = "gesture";

type SourcesState = { active: string; micPaused: boolean };
type GestureState = { enabled: boolean };

/** スタブの声を起こすのにかかる時間 */
const STUB_WAKE_MS = 1500;

function attachmentOf(ws: HubSocket): Attachment | null {
  const a = ws.deserializeAttachment() as Attachment | null;
  return a && typeof a === "object" && "origin" in a ? a : null;
}

/** スタブの外部サービス（Phase 13）。 */
function stubServices(usage: SearchUsage): HubServices {
  return {
    dialogue: new StubDialogueEngine(),
    tts: new StubTtsEngine(),
    stt: new StubSpeechRecognizer(),
    searcher: new StubWebSearcher({ usage }),
    wakeTts: () => sleep(STUB_WAKE_MS),
  };
}

/** サービスの状態の変化を、/admin/eventsのできごとにする。 */
function healthEvents(before: Health, after: Health): [AdminEventKind, string][] {
  const out: [AdminEventKind, string][] = [];
  for (const name of ["stt", "llm", "search"] as const) {
    if (before[name] !== after[name]) out.push([after[name] ? "service_up" : "service_down", name]);
  }
  if (before.tts !== after.tts) {
    if (after.tts === "starting") out.push(["tts_starting", ""]);
    else if (after.tts === "down") out.push(["service_down", "tts"]);
    else if (after.tts === "running") {
      out.push(before.tts === "down" ? ["service_up", "tts"] : ["tts_running", ""]);
    }
  }
  if (before.robot !== after.robot) {
    out.push([after.robot ? "robot_connected" : "robot_disconnected", ""]);
  }
  return out;
}

export class Hub {
  readonly auth: DeviceAuth;
  readonly sources: InputSourceRegistry;
  readonly session: ConversationSession;
  readonly health: HubHealth;
  readonly conversationLog: ConversationLog;
  readonly logStore: SqlLogStore;
  readonly usage: SearchUsage;
  private readonly usageStore: SqlUsageStore;
  private readonly state: SqlStateStore;
  readonly clock: Clock;
  private readonly log: (line: string) => void;
  private readonly services: HubServices;
  /** 身振りを止めていないか（管理用API） */
  private gestureEnabled = true;
  /** 直前のサービスの状態（できごとを出すため） */
  private lastHealth: Health;

  constructor(private readonly options: HubOptions) {
    const { config, sql } = options;
    this.clock = options.clock ?? systemClock;
    const timers = options.timers ?? systemTimers;
    const random = options.random ?? cryptoRandom;
    this.log = options.log ?? (() => {});
    migrate(sql);
    this.state = new SqlStateStore(sql);

    this.auth = new DeviceAuth({
      store: new SqlDeviceStore(sql),
      pairing: config.pairing,
      consoles: config.inputSources.consoles,
      clock: this.clock,
      random,
      log: this.log,
    });
    const pairing = this.state.get(STATE_PAIRING) as PairingState | undefined;
    if (pairing) this.auth.restorePairingState(pairing);

    this.sources = new InputSourceRegistry(
      config.inputSources.consoles,
      config.inputSources.active,
    );
    const sources = this.state.get(STATE_SOURCES) as SourcesState | undefined;
    if (sources) {
      this.sources.setActive(sources.active);
      this.sources.setMicPaused(sources.micPaused);
    }

    const gesture = this.state.get(STATE_GESTURE) as GestureState | undefined;
    if (gesture) this.gestureEnabled = gesture.enabled;

    this.health = new HubHealth({ retryMs: config.healthRetryMs, timers });
    this.health.setRobot(this.robotSockets().length > 0);
    this.lastHealth = this.health.snapshot();

    this.usageStore = new SqlUsageStore(sql);
    this.usage = new SearchUsage({ store: this.usageStore, clock: this.clock, log: this.log });
    const services = (options.services ?? stubServices)(this.usage);
    this.services = services;

    // 禁止語。スタブのLLMのときは、差し替えを確かめるためのスタブの禁止語を足す（v8のスタブの起動と同じ）。
    // filter.local.jsonを合わせるのは、config/の生成のスクリプト（imple 6節）を作るとき。
    const filterConfig = parseFilterConfig(filterDefaults);
    if (config.llm.provider === "stub") filterConfig.words.push(...DEFAULT_STUB_DATA.filterWords);

    this.logStore = new SqlLogStore(sql);
    this.conversationLog = new ConversationLog({
      store: this.logStore,
      clock: this.clock,
      log: this.log,
    });

    this.session = new ConversationSession({
      filter: new WordListFilter(filterConfig),
      dialogue: services.dialogue,
      tts: services.tts,
      stt: services.stt,
      searcher: services.searcher,
      sources: this.sources,
      health: this.health,
      emit: (message) => {
        this.broadcast(message);
        // 状態が変わる・履歴を区切るたびに、休止から戻すための履歴を書く。
        if (message.type === "status" || message.type === "history_cleared") this.saveSession();
        // 会話の状態が変わったら（会話ログの件数・使用量も変わる）、管理用の購読者にも流す。
        if (message.type === "status") this.publishAdminStatus();
      },
      sendToRobot: (message) => this.sendToRobot(message),
      displayTurns: config.historyDisplayTurns,
      speakingGraceMs: config.speakingGraceMs,
      questionLoopThreshold: config.dialogue.questionLoopThreshold,
      idleResetMs: config.session.idleResetMs,
      clock: this.clock,
      timers,
      random,
      newId: options.newId,
      record: (entry) => this.conversationLog.append(entry),
      onHistoryCleared: (reason) => this.event("reset", reason),
      // v9のできごとにllm_timeoutはないため、サービスの停止として知らせる（T13-1と同じ）。
      onLlmTimeout: () => this.event("service_down", "llm timeout"),
      gestureEnabled: () => this.gestureEnabled,
      log: this.log,
    });
    const snapshot = this.state.get(STATE_SESSION) as SessionSnapshot | undefined;
    if (snapshot) this.session.restoreSnapshot(snapshot);
    // 初めて作られたときは、当日の会話ログの末尾を表示用の履歴として戻す（v8の起動と同じ）。
    else this.session.restoreHistory(this.conversationLog.loadRecent(config.historyDisplayTurns));

    // 応答の有無・機体の接続、入力元・マイクが変わったら、全員にstatusを送り、できごとを出す。
    this.health.onChange((health) => {
      for (const [kind, detail] of healthEvents(this.lastHealth, health)) this.event(kind, detail);
      this.lastHealth = health;
      this.session.inputConditionsChanged();
      this.session.broadcastStatus();
    });
    this.sources.onChange((change) => {
      this.state.put(STATE_SOURCES, {
        active: this.sources.active(),
        micPaused: this.sources.micPaused(),
      } satisfies SourcesState);
      if (change.kind === "source") this.event("input_source", change.source);
      else this.event("mic", change.paused ? "paused" : "resumed");
      this.session.inputConditionsChanged();
      this.session.broadcastStatus();
    });
  }

  // ===== 管理用API（Accessの確認はWorkerの入口で済んでいる） =====

  /** 管理用のいまの状態（GET /admin/api/status、/admin/eventsのstatus）。 */
  adminStatus(): AdminStatus {
    const { session, inputSource, micPaused, gestureEnabled, health } = this.session.status();
    const month = jstMonth(this.clock.now());
    return {
      session,
      inputSource,
      micPaused,
      gestureEnabled,
      health,
      usage: { month, ...this.usageStore.get(month) },
      logCount: this.logStore.count(),
      devices: this.auth.devices((id) => this.isConnected(id)),
      publicUrl: this.options.config.publicUrl,
      robotConnected: health.robot,
    };
  }

  /** `/admin/events`の接続を受け付けた。いまの状態を送る。 */
  acceptAdmin(ws: HubSocket): void {
    this.trySend(
      ws,
      JSON.stringify({ type: "status", ...this.adminStatus() } satisfies AdminEvent),
    );
  }

  /** できごとを`/admin/events`に流す。 */
  event(kind: AdminEventKind, detail = ""): void {
    this.log(`event ${kind} ${detail}`.trim());
    this.publishAdmin({ type: "event", at: toJstIso(this.clock.now()), kind, detail });
  }

  /** 状態を`/admin/events`に流す（購読者がいるときだけ組み立てる）。 */
  publishAdminStatus(): void {
    if ((this.options.adminSockets?.() ?? []).length === 0) return;
    this.publishAdmin({ type: "status", ...this.adminStatus() });
  }

  /** 登録コードを発行する（POST /admin/api/pairing-codes）。前のコードは失効する。 */
  issuePairingCode(): IssuedCode {
    const issued = this.auth.issueCode();
    this.savePairing();
    this.log(`pairing code issued (expires ${toJstIso(issued.expiresAt)})`);
    return issued;
  }

  /** 端末を無効にし、その接続を切る（DELETE /admin/api/devices/{id}）。なければ・無効ならfalse。 */
  revokeDevice(id: string): boolean {
    if (!this.auth.revoke(id)) return false;
    this.disconnectDevice(id);
    this.event("unpaired", id);
    this.publishAdminStatus();
    return true;
  }

  /** 身振りを止める（false）・戻す（true）（PUT /admin/api/gesture）。 */
  setGestureEnabled(enabled: boolean): void {
    if (enabled === this.gestureEnabled) return;
    this.gestureEnabled = enabled;
    this.state.put(STATE_GESTURE, { enabled } satisfies GestureState);
    this.event("gesture", enabled ? "enabled" : "disabled");
    this.session.broadcastStatus();
  }

  /**
   * 声を起こす（POST /admin/api/tts/wake）。起きている・起こしている途中なら何もしない。
   * 起こし始めたら`starting`、応答したら`running`、起こせなければ`down`（retryMsののちに戻る）。
   */
  async wakeTts(): Promise<void> {
    const state = this.health.snapshot().tts;
    if (state === "running" || state === "starting") return;
    this.health.setTts("starting");
    try {
      await this.services.wakeTts();
      this.health.setTts("running");
    } catch (e) {
      this.log(`tts wake failed: ${e instanceof Error ? e.message : String(e)}`);
      this.health.markTtsDown();
    }
  }

  /** 会話ログをJSONの1行ずつ（`at`の昇順）で返す（GET /admin/api/logs.jsonl）。 */
  exportLogs(range: LogsRange): string[] {
    return [...this.logStore.export(range.from, range.to)];
  }

  /** 受け付けたWebSocketに、未登録の情報を添付する。 */
  accept(ws: HubSocket, origin: string): void {
    ws.serializeAttachment({ role: null, device: "", deviceId: null, origin } satisfies Attachment);
  }

  /** WebSocketのメッセージ。受け付けた会話の処理（返事を得るまで）を待つ。 */
  async message(ws: HubSocket, raw: string): Promise<void> {
    const a = attachmentOf(ws);
    const message = parseClientMessage(raw);
    if (!a || !message) return;

    if (message.type === "hello") {
      this.hello(ws, a, message);
      return;
    }
    if (message.type === "pair") {
      if (!a.role) this.pair(ws, a, message);
      return;
    }

    // ここから先は、登録済みの接続だけ
    if (!a.role) return;
    const session = this.session;
    if (message.type === "utterance" && a.role === "console") {
      await session.handleUtterance(a.device, message.text);
      return;
    }
    if (a.role !== "robot") return;
    if (message.type === "playback_done") session.handlePlaybackDone(message.turnId, message.index);
    if (message.type === "listening") session.handleListening(message.active);
    if (message.type === "voice") {
      let wav: Uint8Array;
      try {
        wav = fromBase64(message.wav);
      } catch {
        this.log("dropped voice: not base64");
        return;
      }
      await session.handleVoice(wav);
    }
  }

  /** WebSocketが閉じた（切断・エラー）。 */
  closed(ws: HubSocket): void {
    const a = attachmentOf(ws);
    if (!a?.role) return;
    this.log(`${a.role} disconnected ${a.device}`.trim());
    // 閉じたことを添付に残す（閉じたばかりの接続がgetWebSocketsに残っていても、つながっていないとする）。
    try {
      ws.serializeAttachment({ ...a, role: null, deviceId: null } satisfies Attachment);
    } catch {
      // 閉じた接続には添付を書けないことがある（そのときはgetWebSocketsからも外れている）
    }
    if (a.role === "robot" && this.robotSockets(ws).length === 0) {
      // 話し中なら先に待機中へ戻し、health.robotの変化で配信するstatusに反映させる。
      this.session.robotDisconnected();
      this.health.setRobot(false);
    }
    this.publishAdminStatus();
  }

  /** その端末がいまつながっているか。 */
  isConnected(deviceId: string): boolean {
    return this.authed().some(([, a]) => a.deviceId === deviceId);
  }

  /** 無効化した端末の接続を切る。端末は再接続し、auth_required（revoked）を受け取る。 */
  disconnectDevice(deviceId: string): void {
    for (const [ws, a] of this.authed()) {
      if (a.deviceId === deviceId) ws.close(CLOSE_REVOKED, "revoked");
    }
  }

  /** retention.daysより古い会話ログの行を消し、消した数を返す（alarmから1日1回）。 */
  pruneLogs(): number {
    const cutoff = toJstIso(this.clock.now() - this.options.config.retention.days * DAY_MS);
    const n = this.logStore.deleteBefore(cutoff);
    if (n > 0) this.log(`deleted ${n} log lines before ${cutoff}`);
    return n;
  }

  /** 登録済みの入力ページと機体の両方に配信する。 */
  broadcast(message: BroadcastMessage): void {
    const text = JSON.stringify(message);
    for (const [ws] of this.authed()) this.trySend(ws, text);
  }

  /** 登録済みの機体にだけ送る（音声）。 */
  sendToRobot(message: SpeechMessage): void {
    const text = JSON.stringify(message);
    for (const ws of this.robotSockets()) this.trySend(ws, text);
  }

  private hello(ws: HubSocket, a: Attachment, message: HelloMessage): void {
    if (a.role) return; // 名乗り直しは受け付けない
    const mismatch = protocolMismatch(message);
    if (mismatch) {
      this.send(ws, mismatch);
      ws.close(CLOSE_PROTOCOL_MISMATCH, "protocol mismatch");
      return;
    }
    const result = this.auth.verify(message.token);
    // 役割と名前は登録したときのもの。名乗った役割・名前と違うトークンは通さない。
    const name = message.role === "console" ? message.device : "";
    if (
      !result.ok ||
      result.device.role !== message.role ||
      (message.role === "console" && result.device.name !== name)
    ) {
      this.send(ws, { type: "auth_required", reason: result.ok ? "invalid" : result.reason });
      return;
    }
    ws.serializeAttachment({
      ...a,
      role: message.role,
      device: name,
      deviceId: result.device.id,
    } satisfies Attachment);
    this.log(`${message.role} connected ${name}`.trim());
    const { config } = this.options;
    this.send(ws, {
      type: "welcome",
      settings: { ...config.console, idleResetMs: config.session.idleResetMs },
      history: this.session.history(),
    });
    this.send(ws, this.session.status());
    // 機体の接続でhealth.robotが変わると、onChangeで全員にstatusが届く。
    if (message.role === "robot") this.health.setRobot(true);
    this.publishAdminStatus();
  }

  /** 登録コードをトークンと交換する。成功したら、端末はそのトークンでhelloを送り直す。 */
  private pair(ws: HubSocket, a: Attachment, message: PairMessage): void {
    const result = this.auth.pair({
      role: message.role,
      device: message.device,
      code: message.code,
      origin: a.origin,
    });
    this.savePairing();
    if (!result.ok) {
      this.log(`pairing failed from ${a.origin}: ${result.reason}`);
      this.send(ws, { type: "pair_failed", reason: result.reason });
      return;
    }
    this.send(ws, { type: "paired", token: result.token });
    const d = result.device;
    this.event("paired", `${d.role} ${d.name} ${d.id}`);
    this.publishAdminStatus();
  }

  private publishAdmin(event: AdminEvent): void {
    const text = JSON.stringify(event);
    for (const ws of this.options.adminSockets?.() ?? []) this.trySend(ws, text);
  }

  /** 登録済みと確かめた接続と、その添付。 */
  private authed(): [HubSocket, Attachment][] {
    const out: [HubSocket, Attachment][] = [];
    for (const ws of this.options.sockets()) {
      const a = attachmentOf(ws);
      if (a?.role) out.push([ws, a]);
    }
    return out;
  }

  /** 登録済みの機体の接続（exceptを除く。閉じたばかりの接続を数えないため）。 */
  private robotSockets(except?: HubSocket): HubSocket[] {
    return this.authed()
      .filter(([ws, a]) => a.role === "robot" && ws !== except)
      .map(([ws]) => ws);
  }

  private send(ws: HubSocket, message: ServerMessage): void {
    this.trySend(ws, JSON.stringify(message));
  }

  /** 閉じかけの接続への送信の失敗は無視する（閉じたことはwebSocketCloseで知る）。 */
  private trySend(ws: HubSocket, text: string): void {
    try {
      ws.send(text);
    } catch {
      // 送れなかった
    }
  }

  private saveSession(): void {
    this.state.put(STATE_SESSION, this.session.snapshot());
  }

  private savePairing(): void {
    this.state.put(STATE_PAIRING, this.auth.pairingState());
  }
}

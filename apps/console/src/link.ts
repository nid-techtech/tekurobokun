// Link：バックエンドとのWebSocketの接続と自動再接続（imple 3節）。
// つながるたびにhelloで端末名とトークンを名乗る。
// 登録（S01i）：pairedを受けたらトークンを保存して、同じ接続でhelloを送り直す。
// 無効・無効化済みのトークンでauth_requiredを受けたら、保存したトークンを消す。
// helloの版が食い違って（protocol_mismatch）切られたら、再接続をやめる（版の食い違いは再接続で直らない。
// 表示はS01fのまま。ページを読み直すと、新しい版のconsoleでつなぎ直す）。

import {
  type ConsoleMessage,
  PROTOCOL_VERSION,
  parseServerMessage,
  type ServerMessage,
} from "@tekurobokun/protocol";
import type { TokenStore } from "./token_store.ts";

export const WS_PATH = "/ws";

export type LinkHandlers = {
  onMessage: (message: ServerMessage) => void;
  onOpen: () => void;
  onClose: () => void;
};

const RETRY_MIN_MS = 1000;
const RETRY_MAX_MS = 5000;
const OPEN = 1;

/** WebSocketのうち、Linkが使う部分（テストで差し替える）。 */
export type SocketLike = {
  readonly readyState: number;
  onopen: ((ev: Event) => void) | null;
  onmessage: ((ev: MessageEvent) => void) | null;
  onclose: ((ev: CloseEvent) => void) | null;
  send(data: string): void;
};

export type LinkOptions = {
  createSocket?: (url: string) => SocketLike;
  setTimer?: (fn: () => void, ms: number) => void;
};

export class Link {
  private ws: SocketLike | null = null;
  private retryMs = RETRY_MIN_MS;
  /** protocol_mismatchを受けた（再接続しない）。期待された版 */
  private mismatchExpected: number | null = null;
  private readonly createSocket: (url: string) => SocketLike;
  private readonly setTimer: (fn: () => void, ms: number) => void;

  constructor(
    private readonly url: string,
    private readonly device: string,
    private readonly tokens: TokenStore,
    private readonly handlers: LinkHandlers,
    options: LinkOptions = {},
  ) {
    this.createSocket = options.createSocket ?? ((u) => new WebSocket(u));
    this.setTimer = options.setTimer ?? ((fn, ms) => void setTimeout(fn, ms));
  }

  /** 入力ページを配信しているホストの/wsにつなぐ。 */
  static urlFor(location: Location): string {
    const protocol = location.protocol === "https:" ? "wss:" : "ws:";
    return `${protocol}//${location.host}${WS_PATH}`;
  }

  /** protocol_mismatchで切られ、再接続をやめているか。期待された版（なければnull） */
  get protocolMismatch(): number | null {
    return this.mismatchExpected;
  }

  get connected(): boolean {
    return this.ws?.readyState === OPEN;
  }

  connect(): void {
    const ws = this.createSocket(this.url);
    this.ws = ws;
    ws.onopen = () => {
      this.retryMs = RETRY_MIN_MS;
      this.hello();
      this.handlers.onOpen();
    };
    ws.onmessage = (event) => {
      if (typeof event.data !== "string") return;
      const message = parseServerMessage(event.data);
      if (!message) return;
      if (message.type === "paired") {
        this.tokens.set(message.token);
        this.hello();
      }
      if (message.type === "auth_required" && message.reason !== "missing") this.tokens.clear();
      if (message.type === "protocol_mismatch") {
        this.mismatchExpected = message.expected;
        console.error(
          `[link] protocol mismatch: this page speaks ${PROTOCOL_VERSION}, the backend expects ${message.expected}`,
        );
      }
      this.handlers.onMessage(message);
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.handlers.onClose();
      // 版の食い違いは再接続で直らないため、つなぎ直さない。
      if (this.mismatchExpected !== null) return;
      this.setTimer(() => this.connect(), this.retryMs);
      this.retryMs = Math.min(this.retryMs * 2, RETRY_MAX_MS);
    };
    // onerrorのあとには必ずoncloseが来るので、再接続はoncloseに任せる。
  }

  /** 登録コードを送る（S01i）。 */
  pair(code: string): boolean {
    return this.send({ type: "pair", role: "console", device: this.device, code });
  }

  send(message: ConsoleMessage): boolean {
    if (!this.connected || !this.ws) return false;
    this.ws.send(JSON.stringify(message));
    return true;
  }

  private hello(): void {
    this.send({
      type: "hello",
      protocol: PROTOCOL_VERSION,
      role: "console",
      device: this.device,
      token: this.tokens.get(),
    });
  }
}

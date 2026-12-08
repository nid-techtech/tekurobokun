import { describe, expect, test } from "bun:test";
import { PROTOCOL_VERSION, type ServerMessage } from "@tekurobokun/protocol";
import { Link, type SocketLike } from "./link.ts";
import { type StorageLike, TokenStore } from "./token_store.ts";

class FakeSocket implements SocketLike {
  readyState = 0;
  sent: string[] = [];
  onopen: ((ev: Event) => void) | null = null;
  onmessage: ((ev: MessageEvent) => void) | null = null;
  onclose: ((ev: CloseEvent) => void) | null = null;
  constructor(readonly url: string) {}
  send(data: string): void {
    this.sent.push(data);
  }
  open(): void {
    this.readyState = 1;
    this.onopen?.(new Event("open"));
  }
  receive(data: unknown): void {
    this.onmessage?.({ data: JSON.stringify(data) } as MessageEvent);
  }
  drop(): void {
    this.readyState = 3;
    this.onclose?.({} as CloseEvent);
  }
  json(): unknown[] {
    return this.sent.map((s) => JSON.parse(s));
  }
}

function setup(token: string | null = "tok") {
  const data = new Map<string, string>();
  const storage: StorageLike = {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
  const tokens = new TokenStore("tablet", storage);
  if (token) tokens.set(token);
  const sockets: FakeSocket[] = [];
  const timers: { fn: () => void; ms: number }[] = [];
  const messages: ServerMessage[] = [];
  const events: string[] = [];
  const link = new Link(
    "wss://tekuroboapi.example/ws",
    "tablet",
    tokens,
    {
      onMessage: (m) => messages.push(m),
      onOpen: () => events.push("open"),
      onClose: () => events.push("close"),
    },
    {
      createSocket: (url) => {
        const s = new FakeSocket(url);
        sockets.push(s);
        return s;
      },
      setTimer: (fn, ms) => timers.push({ fn, ms }),
    },
  );
  return { link, sockets, timers, messages, events, tokens };
}

describe("Link", () => {
  test("Workersの配信元と同じホストの/wsにつなぐ（httpsならwss）", () => {
    expect(Link.urlFor({ protocol: "https:", host: "tekuroboapi.example" } as Location)).toBe(
      "wss://tekuroboapi.example/ws",
    );
    expect(Link.urlFor({ protocol: "http:", host: "192.168.0.10:8787" } as Location)).toBe(
      "ws://192.168.0.10:8787/ws",
    );
  });

  test("つながったら、版とトークン付きのhelloで名乗る", () => {
    const { link, sockets, events } = setup();
    link.connect();
    sockets[0]?.open();
    expect(sockets[0]?.json()).toEqual([
      {
        type: "hello",
        protocol: PROTOCOL_VERSION,
        role: "console",
        device: "tablet",
        token: "tok",
      },
    ]);
    expect(events).toEqual(["open"]);
  });

  test("切れたら間をおいて再接続し、間隔は5秒まで伸びる", () => {
    const { link, sockets, timers } = setup();
    link.connect();
    for (let i = 0; i < 4; i++) {
      sockets.at(-1)?.drop();
      timers.at(-1)?.fn();
    }
    expect(timers.map((t) => t.ms)).toEqual([1000, 2000, 4000, 5000]);
    expect(sockets).toHaveLength(5);
  });

  test("protocol_mismatchで切られたら再接続しない（S01fのまま）", () => {
    const { link, sockets, timers, messages, events } = setup();
    link.connect();
    sockets[0]?.open();
    sockets[0]?.receive({ type: "protocol_mismatch", expected: PROTOCOL_VERSION + 1 });
    sockets[0]?.drop();
    expect(messages.at(-1)).toEqual({ type: "protocol_mismatch", expected: PROTOCOL_VERSION + 1 });
    expect(link.protocolMismatch).toBe(PROTOCOL_VERSION + 1);
    expect(events).toEqual(["open", "close"]);
    expect(timers).toHaveLength(0);
    expect(sockets).toHaveLength(1);
  });

  test("pairedでトークンを保存してhelloを送り直す。無効化されたトークンは消す", () => {
    const { link, sockets, tokens } = setup(null);
    link.connect();
    sockets[0]?.open();
    sockets[0]?.receive({ type: "paired", token: "new" });
    expect(tokens.get()).toBe("new");
    expect(sockets[0]?.json().at(-1)).toMatchObject({ type: "hello", token: "new" });
    sockets[0]?.receive({ type: "auth_required", reason: "revoked" });
    expect(tokens.get()).toBeNull();
  });
});

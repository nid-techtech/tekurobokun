import { describe, expect, test } from "bun:test";
import {
  type ClearEntry,
  ConversationLog,
  entryToTurn,
  type LogEntry,
  parseLogLine,
} from "./conversation_log.ts";
import { MemoryLogStore } from "./memory.ts";
import type { LogStore } from "./runtime.ts";

const entry = (over: Partial<LogEntry> = {}): LogEntry => ({
  kind: "turn",
  at: "2026-11-14T10:02:11.000+09:00",
  source: "tablet",
  via: "text",
  input: "こんにちは",
  stt: null,
  thinkingMs: 1200,
  raw: '{"say":"やあ。","emotion":"happy"}',
  rawFirst: null,
  search: null,
  model: "main",
  antiLoop: false,
  say: "やあ。",
  emotion: "happy",
  filtered: "none",
  error: null,
  ...over,
});

/** 時計（JSTで2026-11-14 10:30は、UTCでは同じ日。UTCで前日になる時刻も試す） */
const at = (iso: string) => ({ now: () => Date.parse(iso) });

/** export（範囲は見ない）で、決まった行を返す保存。appendはしない。 */
function rawStore(lines: string[]): LogStore {
  return {
    append: () => {},
    count: () => lines.length,
    export: () => lines,
    deleteBefore: () => 0,
  };
}

describe("ConversationLog", () => {
  test("1回の発言につき1行、履歴の区切りも1行を、保存に足す", () => {
    const store = new MemoryLogStore();
    const log = new ConversationLog({ store, clock: at("2026-11-14T01:30:00.000Z") });
    const clear: ClearEntry = {
      kind: "history_cleared",
      at: "2026-11-14T10:05:00.000+09:00",
      reason: "manual",
    };
    log.append(entry({ input: "1" }));
    log.append(clear);
    expect(store.lines).toEqual([entry({ input: "1" }), clear]);
  });

  test("書き込みに失敗しても例外を投げず、ターミナルに出す", () => {
    const lines: string[] = [];
    const store: LogStore = {
      ...rawStore([]),
      append: () => {
        throw new Error("disk full");
      },
    };
    const log = new ConversationLog({
      store,
      clock: at("2026-11-14T01:30:00.000Z"),
      log: (l) => lines.push(l),
    });
    log.append(entry());
    expect(lines).toEqual(["log write failed: disk full"]);
  });

  test("起動時は、当日（JST）の行の末尾から表示用の履歴を読む", () => {
    const store = new MemoryLogStore();
    const log = new ConversationLog({ store, clock: at("2026-11-14T01:30:00.000Z") });
    log.append(entry({ at: "2026-11-13T23:59:59.000+09:00", input: "yesterday" }));
    for (let i = 1; i <= 5; i++) log.append(entry({ input: `${i}` }));
    const turns = log.loadRecent(3);
    expect(turns.map((t) => t.text)).toEqual(["3", "4", "5"]);
    expect(turns[0]).toEqual({
      id: expect.any(String),
      at: "2026-11-14T10:02:11.000+09:00",
      source: "tablet",
      via: "text",
      text: "3",
      reply: { say: "やあ。", emotion: "happy", gesture: "none", thinkingMs: 1200 },
    });
    expect(new Set(turns.map((t) => t.id)).size).toBe(3);
  });

  test("UTCでは前日の時刻（JSTの朝）でも、JSTの当日の行を読む", () => {
    const store = new MemoryLogStore();
    const log = new ConversationLog({ store, clock: at("2026-11-13T23:30:00.000Z") });
    log.append(entry({ at: "2026-11-14T08:00:00.000+09:00" }));
    expect(log.loadRecent(50)).toHaveLength(1);
  });

  test("当日の行がなければ空。前日の行は読まない", () => {
    const store = new MemoryLogStore();
    const log = new ConversationLog({ store, clock: at("2026-11-15T01:00:00.000Z") });
    log.append(entry());
    expect(log.loadRecent(50)).toEqual([]);
  });

  test("崩れた行・空行は飛ばす。件数が0なら読まない", () => {
    const store = rawStore([
      JSON.stringify(entry({ input: "a" })),
      "{broken",
      "",
      JSON.stringify({ at: 1 }),
      JSON.stringify(entry({ input: "b" })),
    ]);
    const log = new ConversationLog({ store, clock: at("2026-11-14T01:30:00.000Z") });
    expect(log.loadRecent(50).map((t) => t.text)).toEqual(["a", "b"]);
    expect(log.loadRecent(0)).toEqual([]);
  });

  test("読めなければ空にして、ターミナルに出す", () => {
    const lines: string[] = [];
    const store: LogStore = {
      ...rawStore([]),
      export: () => {
        throw new Error("EACCES");
      },
    };
    const log = new ConversationLog({
      store,
      clock: at("2026-11-14T01:30:00.000Z"),
      log: (l) => lines.push(l),
    });
    expect(log.loadRecent(50)).toEqual([]);
    expect(lines).toEqual(["log read failed: EACCES"]);
  });

  test("v5の行と機体のマイクの行を読む。STTが失敗した行と、発言でない行は戻さない", () => {
    const { kind: _k, source: _s, via: _v, stt: _t, ...rest } = entry({ input: "v5" });
    const v5 = { ...rest, device: "phone" };
    const store = rawStore([
      JSON.stringify(v5),
      JSON.stringify(entry({ source: "robot", via: "mic", stt: { ms: 640 }, input: "mic" })),
      JSON.stringify(
        entry({
          source: "robot",
          via: "mic",
          input: "",
          thinkingMs: null,
          raw: null,
          say: null,
          emotion: null,
          error: "stt_unavailable",
        }),
      ),
      JSON.stringify({
        kind: "history_cleared",
        at: "2026-11-14T10:05:00.000+09:00",
        reason: "idle",
      }),
    ]);
    const log = new ConversationLog({ store, clock: at("2026-11-14T01:30:00.000Z") });
    expect(log.loadRecent(50).map((t) => [t.source, t.via, t.text])).toEqual([
      ["phone", "text", "v5"],
      ["robot", "mic", "mic"],
    ]);
  });
});

describe("parseLogLine・entryToTurn", () => {
  test("正しい行は読み、項目の型が違えばnull", () => {
    expect(parseLogLine(JSON.stringify(entry()))).toEqual(entry());
    expect(parseLogLine(JSON.stringify(entry({ emotion: "angry" as never })))).toBeNull();
    expect(parseLogLine(JSON.stringify(entry({ filtered: "x" as never })))).toBeNull();
    expect(parseLogLine(JSON.stringify(entry({ via: "voice" as never })))).toBeNull();
    expect(parseLogLine(JSON.stringify(entry({ stt: { ms: "1" } as never })))).toBeNull();
    expect(parseLogLine(JSON.stringify(entry({ error: "x" as never })))).toBeNull();
    expect(parseLogLine(JSON.stringify({ ...entry(), kind: "history_cleared" }))).toBeNull();
    expect(parseLogLine("[]")).toBeNull();
  });

  test("v7までの行（rawFirst・search・model・antiLoopがない）は、null・falseとして読む", () => {
    const { rawFirst: _r, search: _s, model: _m, antiLoop: _a, ...v7 } = entry();
    expect(parseLogLine(JSON.stringify(v7))).toEqual(entry({ model: null }));
  });

  test("検索の項目の形が違えばnull", () => {
    const bad = (search: unknown) => parseLogLine(JSON.stringify({ ...entry(), search }));
    expect(bad({ query: "q", ms: 1, urls: ["u"], ok: true })).not.toBeNull();
    expect(bad({ query: "q", ms: null, urls: [], ok: false })).not.toBeNull();
    expect(bad({ query: "q", ms: 1, urls: [1], ok: true })).toBeNull();
    expect(bad({ query: "q", ms: 1, urls: [] })).toBeNull();
    expect(bad("q")).toBeNull();
    expect(parseLogLine(JSON.stringify({ ...entry(), model: "third" }))).toBeNull();
    expect(parseLogLine(JSON.stringify({ ...entry(), antiLoop: "yes" }))).toBeNull();
  });

  test("検索した行は、検索の情報と、1回目の生の出力から読んだ前置きを戻す", () => {
    const searched = entry({
      rawFirst: '{"say":"ちょっと調べてみるね。","emotion":"curious","search":"q"}',
      search: { query: "長岡 花火", ms: 1204, urls: ["https://a.example"], ok: true },
      thinkingMs: 3960,
    });
    expect(entryToTurn(searched, "x").search).toEqual({
      query: "長岡 花火",
      preSay: "ちょっと調べてみるね。",
      searchMs: 1204,
      ok: true,
      citations: [{ title: "", url: "https://a.example" }],
    });
    expect(entryToTurn(entry(), "x").search).toBeUndefined();
  });

  test("v5の行は、kindをturn、deviceをsource、viaをtext、sttをnullとして読む", () => {
    const { kind: _k, source: _s, via: _v, stt: _t, ...rest } = entry();
    expect(parseLogLine(JSON.stringify({ ...rest, device: "phone" }))).toEqual(
      entry({ source: "phone" }),
    );
  });

  test("LLMが失敗した行は、返事のない発言にする", () => {
    const failed = entry({
      thinkingMs: null,
      raw: null,
      say: null,
      emotion: null,
      error: "llm_unavailable",
    });
    expect(entryToTurn(failed, "x")).toEqual({
      id: "x",
      at: failed.at,
      source: "tablet",
      via: "text",
      text: "こんにちは",
    });
  });

  test("LLMに渡さなかった（禁止語の入力）行は、考えた時間を0として返事を出す", () => {
    const filtered = entry({ thinkingMs: null, raw: null, filtered: "input" });
    expect(entryToTurn(filtered, "x").reply).toEqual({
      say: "やあ。",
      emotion: "happy",
      gesture: "none",
      thinkingMs: 0,
    });
  });
});

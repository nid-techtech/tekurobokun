import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { bunSql } from "./bun_sql.ts";
import { type ClearEntry, ConversationLog, type LogEntry } from "./core/conversation_log.ts";
import type { DeviceRecord } from "./core/device_auth.ts";
import { MemoryDeviceStore, MemoryLogStore, MemoryUsageStore } from "./core/memory.ts";
import type { DeviceStore, LogStore, UsageStore } from "./core/runtime.ts";
import { FileDeviceStore, FileLogStore, FileUsageStore, logFileName } from "./file_store.ts";
import {
  migrate,
  SqlDeviceStore,
  type SqlExec,
  SqlLogStore,
  SqlStateStore,
  SqlUsageStore,
} from "./worker/sql_store.ts";

// 保存の実装（メモリ・ファイル・SQLite）が、core/runtime.tsのインターフェースのとおりに振る舞うか。
// SQLiteは、Durable ObjectのSQL APIと同じ形をbun:sqliteで作って確かめる（bun_sql.ts）。
// 後半は、ファイルの実装だけの振る舞い（v8のファイルの形）と、SQLiteの実装だけの振る舞い。

const dirs: string[] = [];
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});
function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "tekurobo-store-"));
  dirs.push(dir);
  return dir;
}

const record = (over: Partial<DeviceRecord> = {}): DeviceRecord => ({
  id: "d1",
  role: "robot",
  name: "robot",
  tokenHash: "ab",
  registeredAt: "2026-11-20T10:00:00.000+09:00",
  revokedAt: null,
  ...over,
});

const entry = (at: string, input = "x"): LogEntry => ({
  kind: "turn",
  at,
  source: "tablet",
  via: "text",
  input,
  stt: null,
  thinkingMs: 1200,
  raw: '{"say":"hi","emotion":"happy"}',
  rawFirst: null,
  search: null,
  model: "main",
  antiLoop: false,
  say: "hi",
  emotion: "happy",
  filtered: "none",
  error: null,
});
const clear = (at: string): ClearEntry => ({ kind: "history_cleared", at, reason: "idle" });

/** 表を作ったSQLite（メモリ） */
function sqlite(): SqlExec {
  const sql = bunSql();
  migrate(sql);
  return sql;
}

const deviceStores: [string, () => DeviceStore][] = [
  ["MemoryDeviceStore", () => new MemoryDeviceStore()],
  ["FileDeviceStore", () => new FileDeviceStore(join(tempDir(), "data", "devices.json"))],
  ["SqlDeviceStore", () => new SqlDeviceStore(sqlite())],
];
for (const [name, make] of deviceStores) {
  describe(`${name}（DeviceStore）`, () => {
    test("足した順に返す。同じidの行は置き換える", () => {
      const store = make();
      expect(store.list()).toEqual([]);
      store.put(record());
      store.put(record({ id: "d2", role: "console", name: "phone" }));
      store.put(record({ tokenHash: "cd" }));
      expect(store.list()).toEqual([
        record({ tokenHash: "cd" }),
        record({ id: "d2", role: "console", name: "phone" }),
      ]);
    });

    test("無効化した日時を入れ、行は残す。2回目・知らないidは何もしない", () => {
      const store = make();
      store.put(record());
      store.revoke("d1", "2026-11-21T10:00:00.000+09:00");
      store.revoke("d1", "2026-11-22T10:00:00.000+09:00");
      store.revoke("unknown", "2026-11-22T10:00:00.000+09:00");
      expect(store.list()).toEqual([record({ revokedAt: "2026-11-21T10:00:00.000+09:00" })]);
    });

    test("返した値・渡した値をあとで書き換えても、保存した値は変わらない", () => {
      const store = make();
      const put = record();
      store.put(put);
      put.name = "changed";
      const listed = store.list()[0];
      if (listed) listed.name = "changed";
      expect(store.list()[0]?.name).toBe("robot");
    });
  });
}

const usageStores: [string, () => UsageStore][] = [
  ["MemoryUsageStore", () => new MemoryUsageStore()],
  ["FileUsageStore", () => new FileUsageStore(join(tempDir(), "data", "usage.json"))],
  ["SqlUsageStore", () => new SqlUsageStore(sqlite())],
];
for (const [name, make] of usageStores) {
  describe(`${name}（UsageStore）`, () => {
    test("ない月は0。足した項目だけ増え、月が変われば0から", () => {
      const store = make();
      expect(store.get("2026-11")).toEqual({ searchCount: 0, inputTokens: 0, outputTokens: 0 });
      store.add("2026-11", { searchCount: 1 });
      store.add("2026-11", { inputTokens: 120, outputTokens: 30 });
      store.add("2026-11", { searchCount: 1, inputTokens: 5 });
      expect(store.get("2026-11")).toEqual({ searchCount: 2, inputTokens: 125, outputTokens: 30 });
      store.add("2026-12", { searchCount: 1 });
      expect(store.get("2026-12")).toEqual({ searchCount: 1, inputTokens: 0, outputTokens: 0 });
    });
  });
}

const logStores: [string, () => LogStore][] = [
  ["MemoryLogStore", () => new MemoryLogStore()],
  ["FileLogStore", () => new FileLogStore(join(tempDir(), "logs"))],
  ["SqlLogStore", () => new SqlLogStore(sqlite())],
];
for (const [name, make] of logStores) {
  describe(`${name}（LogStore）`, () => {
    test("何もなければ0行で、書き出しは空", () => {
      const store = make();
      expect(store.count()).toBe(0);
      expect([...store.export()]).toEqual([]);
      expect(store.deleteBefore("2026-11-14T00:00:00.000+09:00")).toBe(0);
    });

    test("足した行を数え、atの昇順にJSONで書き出す（同じ日の書いた順が前後しても）", () => {
      const store = make();
      const a = entry("2026-11-14T10:00:00.000+09:00", "a");
      const late = clear("2026-11-14T10:05:00.000+09:00");
      const b = entry("2026-11-14T10:01:00.000+09:00", "b");
      const c = entry("2026-11-15T00:00:01.000+09:00", "c");
      for (const line of [a, late, b, c]) store.append(line);
      expect(store.count()).toBe(4);
      expect([...store.export()]).toEqual([a, b, late, c].map((l) => JSON.stringify(l)));
    });

    test("書き出しの範囲は、JSTの日付で両端を含む", () => {
      const store = make();
      const days = ["2026-11-13", "2026-11-14", "2026-11-15", "2026-11-16"];
      for (const d of days) store.append(entry(`${d}T23:59:59.999+09:00`, d));
      const inputs = (from?: string, to?: string) =>
        [...store.export(from, to)].map((l) => (JSON.parse(l) as LogEntry).input);
      expect(inputs("2026-11-14", "2026-11-15")).toEqual(["2026-11-14", "2026-11-15"]);
      expect(inputs("2026-11-15")).toEqual(["2026-11-15", "2026-11-16"]);
      expect(inputs(undefined, "2026-11-13")).toEqual(["2026-11-13"]);
      expect(inputs("2026-11-14", "2026-11-14")).toEqual(["2026-11-14"]);
    });

    test("指定した日時より前の行を消し、消した数を返す", () => {
      const store = make();
      store.append(entry("2026-08-15T09:00:00.000+09:00", "old"));
      store.append(entry("2026-11-14T09:59:59.999+09:00", "before"));
      store.append(entry("2026-11-14T10:00:00.000+09:00", "same"));
      store.append(entry("2026-11-15T08:00:00.000+09:00", "after"));
      expect(store.deleteBefore("2026-11-14T10:00:00.000+09:00")).toBe(2);
      expect(store.count()).toBe(2);
      expect([...store.export()].map((l) => (JSON.parse(l) as LogEntry).input)).toEqual([
        "same",
        "after",
      ]);
    });
  });
}

describe("FileDeviceStore（ファイル）", () => {
  test("data/devices.jsonに書き、作り直しても読み戻せる", () => {
    const path = join(tempDir(), "data", "devices.json");
    const store = new FileDeviceStore(path);
    store.put(record());
    store.put(record({ id: "d2" }));
    expect(JSON.parse(readFileSync(path, "utf8"))).toHaveLength(2);
    expect(new FileDeviceStore(path).list().map((r) => r.id)).toEqual(["d1", "d2"]);
  });

  test("崩れたファイルは、作るときに失敗する", () => {
    const path = join(tempDir(), "devices.json");
    writeFileSync(path, JSON.stringify([{ id: 1 }]));
    expect(() => new FileDeviceStore(path)).toThrow("item 0");
    writeFileSync(path, "{}");
    expect(() => new FileDeviceStore(path)).toThrow("must be an array");
  });

  test("書けなければ例外を投げ、前の値のまま", () => {
    const dir = tempDir();
    const store = new FileDeviceStore(join(dir, "data", "devices.json"));
    // 作ったあとで、保存先のフォルダの場所にファイルを置く
    writeFileSync(join(dir, "data"), "");
    expect(() => store.put(record())).toThrow();
    expect(store.list()).toEqual([]);
  });
});

describe("FileUsageStore（ファイル）", () => {
  test("最後に数えた月をdata/usage.jsonに書き、作り直しても読み戻せる", () => {
    const path = join(tempDir(), "data", "usage.json");
    const store = new FileUsageStore(path);
    store.add("2026-11", { searchCount: 2 });
    expect(JSON.parse(readFileSync(path, "utf8"))).toEqual({
      month: "2026-11",
      searchCount: 2,
      inputTokens: 0,
      outputTokens: 0,
    });
    expect(new FileUsageStore(path).get("2026-11").searchCount).toBe(2);

    // 月が変わったら、前の月は持たない（v8と同じ）
    store.add("2026-12", { searchCount: 1 });
    expect(new FileUsageStore(path).get("2026-11").searchCount).toBe(0);
    expect(new FileUsageStore(path).get("2026-12").searchCount).toBe(1);
  });

  test("v8のファイル（トークン数なし）は、トークン数を0として読む", () => {
    const path = join(tempDir(), "usage.json");
    writeFileSync(path, JSON.stringify({ month: "2026-11", searchCount: 7 }));
    expect(new FileUsageStore(path).get("2026-11")).toEqual({
      searchCount: 7,
      inputTokens: 0,
      outputTokens: 0,
    });
  });

  test("崩れたファイルは0から数え、知らせる。読めないファイルは黙って0から", () => {
    const path = join(tempDir(), "usage.json");
    const lines: string[] = [];
    writeFileSync(path, JSON.stringify({ month: "2026-11", searchCount: -1 }));
    expect(new FileUsageStore(path, { log: (l) => lines.push(l) }).get("2026-11").searchCount).toBe(
      0,
    );
    expect(lines).toEqual([`warning: ${path} is malformed; counting from 0`]);
    writeFileSync(path, "{broken");
    expect(new FileUsageStore(path, { log: (l) => lines.push(l) }).get("2026-11").searchCount).toBe(
      0,
    );
    expect(lines).toHaveLength(1);
  });

  test("書けなければ例外を投げる（数えた値はメモリに残す）", () => {
    const dir = tempDir();
    writeFileSync(join(dir, "not-a-dir"), "");
    const store = new FileUsageStore(join(dir, "not-a-dir", "usage.json"));
    expect(() => store.add("2026-11", { searchCount: 1 })).toThrow();
    expect(store.get("2026-11").searchCount).toBe(1);
  });
});

describe("FileLogStore（ファイル）", () => {
  test("logFileName：JSTの日付のファイル名にする（UTCで前日の時刻でも、JSTの日付）", () => {
    expect(logFileName("2026-11-14T08:59:59.000+09:00")).toBe("2026-11-14.jsonl");
  });

  test("日ごとのファイルに、1行1件のJSONを書いた順に追記する", () => {
    const dir = join(tempDir(), "logs");
    const store = new FileLogStore(dir);
    const a = entry("2026-11-14T10:00:00.000+09:00", "1");
    const b = clear("2026-11-14T10:05:00.000+09:00");
    const c = entry("2026-11-15T00:00:01.000+09:00", "3");
    for (const line of [a, b, c]) store.append(line);
    expect(readFileSync(join(dir, "2026-11-14.jsonl"), "utf8")).toBe(
      `${JSON.stringify(a)}\n${JSON.stringify(b)}\n`,
    );
    expect(readFileSync(join(dir, "2026-11-15.jsonl"), "utf8")).toBe(`${JSON.stringify(c)}\n`);
  });

  test("書いた行の項目はimple 7節のとおり", () => {
    const dir = tempDir();
    new FileLogStore(dir).append(entry("2026-11-14T10:00:00.000+09:00"));
    const line = readFileSync(join(dir, "2026-11-14.jsonl"), "utf8").trim();
    expect(Object.keys(JSON.parse(line))).toEqual([
      "kind",
      "at",
      "source",
      "via",
      "input",
      "stt",
      "thinkingMs",
      "raw",
      "rawFirst",
      "search",
      "model",
      "antiLoop",
      "say",
      "emotion",
      "filtered",
      "error",
    ]);
  });

  test("書けなければ例外を投げる", () => {
    const dir = tempDir();
    writeFileSync(join(dir, "not-a-dir"), "");
    const store = new FileLogStore(join(dir, "not-a-dir"));
    expect(() => store.append(entry("2026-11-14T10:00:00.000+09:00"))).toThrow();
  });

  test("空行・崩れた行・日時のない行・ログでないファイルは、数えず書き出さない", () => {
    const dir = tempDir();
    const a = JSON.stringify(entry("2026-11-14T10:00:00.000+09:00", "a"));
    const b = JSON.stringify(entry("2026-11-14T10:01:00.000+09:00", "b"));
    writeFileSync(
      join(dir, "2026-11-14.jsonl"),
      `${a}\r\n{broken\n\n${JSON.stringify({ at: 1 })}\n${b}`,
    );
    writeFileSync(join(dir, "notes.txt"), a);
    const store = new FileLogStore(dir);
    expect(store.count()).toBe(2);
    expect([...store.export()]).toEqual([a, b]);
  });

  test("消すとき、古い日のファイルは消し、境目の日のファイルは残る行だけで書き直す", () => {
    const dir = tempDir();
    const store = new FileLogStore(dir);
    store.append(entry("2026-11-13T10:00:00.000+09:00"));
    store.append(entry("2026-11-14T09:00:00.000+09:00", "before"));
    store.append(entry("2026-11-14T11:00:00.000+09:00", "after"));
    store.append(entry("2026-11-15T09:00:00.000+09:00"));
    expect(store.deleteBefore("2026-11-14T10:00:00.000+09:00")).toBe(2);
    expect(readdirSync(dir).sort()).toEqual(["2026-11-14.jsonl", "2026-11-15.jsonl"]);
    expect(readFileSync(join(dir, "2026-11-14.jsonl"), "utf8")).toBe(
      `${JSON.stringify(entry("2026-11-14T11:00:00.000+09:00", "after"))}\n`,
    );
  });

  test("ConversationLogと合わせて：当日（JST）のファイルだけから表示用の履歴を読む（v8と同じ）", () => {
    const dir = tempDir();
    mkdirSync(join(dir, "none"));
    const clock = { now: () => Date.parse("2026-11-13T23:30:00.000Z") };
    const log = new ConversationLog({ store: new FileLogStore(dir), clock });
    log.append(entry("2026-11-13T23:00:00.000+09:00", "yesterday"));
    log.append(entry("2026-11-14T08:00:00.000+09:00", "today"));
    expect(log.loadRecent(50).map((t) => t.text)).toEqual(["today"]);
    expect(
      new ConversationLog({ store: new FileLogStore(join(dir, "none")), clock }).loadRecent(50),
    ).toEqual([]);
    expect(
      new ConversationLog({ store: new FileLogStore(join(dir, "missing")), clock }).loadRecent(50),
    ).toEqual([]);
  });
});

describe("SQLiteの保存（SQLiteだけ）", () => {
  test("表を作り直しても（2回目のmigrate）、保存した行は残る", () => {
    const sql = sqlite();
    new SqlDeviceStore(sql).put(record());
    new SqlLogStore(sql).append(entry("2026-11-14T10:00:00.000+09:00"));
    migrate(sql);
    expect(new SqlDeviceStore(sql).list()).toEqual([record()]);
    expect(new SqlLogStore(sql).count()).toBe(1);
  });

  test("会話ログの行は、書いたままのJSONで書き出す（ConversationLogで読み戻せる）", () => {
    const store = new SqlLogStore(sqlite());
    const log = new ConversationLog({
      store,
      clock: { now: () => Date.parse("2026-11-14T12:00:00.000+09:00") },
    });
    log.append(entry("2026-11-14T10:00:00.000+09:00", "こんにちは"));
    expect(log.loadRecent(5).map((t) => t.text)).toEqual(["こんにちは"]);
  });

  test("状態はJSONで保存し、同じキーは置き換える。ないキーはundefined", () => {
    const state = new SqlStateStore(sqlite());
    expect(state.get("sources")).toBeUndefined();
    state.put("sources", { active: "robot", micPaused: false });
    state.put("sources", { active: "tablet", micPaused: true });
    expect(state.get("sources")).toEqual({ active: "tablet", micPaused: true });
  });
});

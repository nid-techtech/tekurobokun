// 実行環境に依存する処理のインターフェース（imple 3節・4節）。
// coreのモジュールは、時刻・乱数・タイマー・保存（端末・使用量・会話ログ）・fetchをこの形で受け取り、
// 実行環境（Bun・Workers）のAPIを直接呼ばない。coreは`tsconfig.core.json`（Bunの型なし）でも型検査を通す。
//
// 実装：Web標準の関数で書けるもの（時計・乱数・タイマー）はこのファイル。保存は、メモリ（memory.ts。テスト）、
// Bunのファイル（../file_store.ts。T13-6でなくす）、Durable ObjectのSQLite（../worker/sql_store.ts）。

import type { Usage } from "@tekurobokun/protocol";
import type { LogLine } from "./conversation_log.ts";
import type { DeviceRecord } from "./device_auth.ts";

/** 現在時刻（エポックからのms）。 */
export interface Clock {
  now(): number;
}

/** 暗号論的な乱数。 */
export interface Random {
  bytes(n: number): Uint8Array;
}

/** タイマー（テストでは手で進める。Durable Objectではalarmにまとめる）。 */
export type Timers = {
  set(fn: () => void, ms: number): unknown;
  clear(handle: unknown): void;
};

/** 外部サービスへのHTTP（Workersでは、コンテナへの要求もこの形で渡す）。 */
export type Fetch = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

/** 端末の保存。無効化した行も残す（imple 7節の`devices`）。 */
export interface DeviceStore {
  /** 保存した順（無効化した行を含む） */
  list(): DeviceRecord[];
  /** 足す（同じidの行があれば置き換える） */
  put(record: DeviceRecord): void;
  /** 無効化した日時を入れる。なければ・すでに無効なら何もしない */
  revoke(id: string, at: string): void;
}

/** 月ごとの使用量（`month`を除く）。 */
export type UsageCounts = Omit<Usage, "month">;

/** 使用量の保存。月はJSTの`YYYY-MM`（imple 7節の`usage`）。 */
export interface UsageStore {
  /** その月の使用量（なければ0） */
  get(month: string): UsageCounts;
  /** その月の使用量に足す */
  add(month: string, delta: Partial<UsageCounts>): void;
}

/** 会話ログの保存。書いた行は書き換えない（imple 7節の`logs`）。 */
export interface LogStore {
  append(line: LogLine): void;
  /** 保存している行の数 */
  count(): number;
  /** JSONの1行ずつ（`at`の昇順）。from・toはJSTの`YYYY-MM-DD`で、両端を含む */
  export(from?: string, to?: string): Iterable<string>;
  /** `at`がこの日時（ISO 8601、+09:00）より前の行を消し、消した数を返す */
  deleteBefore(at: string): number;
}

/** 使用量の0。 */
export const ZERO_USAGE: Readonly<UsageCounts> = {
  searchCount: 0,
  inputTokens: 0,
  outputTokens: 0,
};

/** 使用量に足す。 */
export function addUsage(base: UsageCounts, delta: Partial<UsageCounts>): UsageCounts {
  return {
    searchCount: base.searchCount + (delta.searchCount ?? 0),
    inputTokens: base.inputTokens + (delta.inputTokens ?? 0),
    outputTokens: base.outputTokens + (delta.outputTokens ?? 0),
  };
}

/** 会話ログの行の日付（JSTの`YYYY-MM-DD`）が範囲にあるか。from・toは両端を含む。 */
export function inLogRange(at: string, from?: string, to?: string): boolean {
  const date = at.slice(0, 10);
  return (from === undefined || date >= from) && (to === undefined || date <= to);
}

// Web標準の関数による実装（Bun・Workersのどちらでも動く）。

export const systemClock: Clock = { now: () => Date.now() };

export const cryptoRandom: Random = { bytes: (n) => crypto.getRandomValues(new Uint8Array(n)) };

export const systemTimers: Timers = {
  set: (fn, ms) => setTimeout(fn, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

// 保存のSQLiteの実装（imple 7節の表）。RobotHub（Durable Object）のSQLiteストレージの上で動く。
// Durable ObjectのSQL APIは同期のため、core/runtime.tsの同期の保存のインターフェースをそのまま満たす。
// SQLの呼び出しはSqlExecの形だけに依存し、テストではbun:sqliteで同じ形を作って確かめる（../stores.test.ts）。
//
// 表：devices（端末）・usage（月ごとの使用量）・logs（会話ログ）・state（休止から戻すための状態）。
// presay_audio（前置きの声）はPhase 14で足す。

import type { LogLine } from "../core/conversation_log.ts";
import type { DeviceRecord } from "../core/device_auth.ts";
import {
  addUsage,
  type DeviceStore,
  type LogStore,
  type UsageCounts,
  type UsageStore,
  ZERO_USAGE,
} from "../core/runtime.ts";

export type SqlValue = ArrayBuffer | string | number | null;

/** Durable Objectの`ctx.storage.sql`のうち、使う部分。 */
export interface SqlExec {
  exec<T extends Record<string, SqlValue>>(
    query: string,
    ...bindings: unknown[]
  ): Iterable<T> & { toArray(): T[] };
}

/** 表を作る（なければ）。文は1つずつ実行する。 */
export function migrate(sql: SqlExec): void {
  const statements = [
    `CREATE TABLE IF NOT EXISTS devices (
      id TEXT PRIMARY KEY,
      role TEXT NOT NULL,
      name TEXT NOT NULL,
      token_hash TEXT NOT NULL,
      registered_at TEXT NOT NULL,
      revoked_at TEXT
    )`,
    `CREATE TABLE IF NOT EXISTS usage (
      month TEXT PRIMARY KEY,
      search_count INTEGER NOT NULL DEFAULT 0,
      input_tokens INTEGER NOT NULL DEFAULT 0,
      output_tokens INTEGER NOT NULL DEFAULT 0
    )`,
    `CREATE TABLE IF NOT EXISTS logs (
      seq INTEGER PRIMARY KEY AUTOINCREMENT,
      at TEXT NOT NULL,
      kind TEXT NOT NULL,
      body TEXT NOT NULL
    )`,
    "CREATE INDEX IF NOT EXISTS logs_at ON logs (at)",
    `CREATE TABLE IF NOT EXISTS state (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    )`,
  ];
  for (const s of statements) sql.exec(s);
}

type DeviceRow = {
  id: string;
  role: string;
  name: string;
  token_hash: string;
  registered_at: string;
  revoked_at: string | null;
};

export class SqlDeviceStore implements DeviceStore {
  constructor(private readonly sql: SqlExec) {}

  list(): DeviceRecord[] {
    // 保存した順（置き換えてもrowidは変わらない）
    return this.sql
      .exec<DeviceRow>(
        "SELECT id, role, name, token_hash, registered_at, revoked_at FROM devices ORDER BY rowid",
      )
      .toArray()
      .map((r) => ({
        id: r.id,
        role: r.role === "robot" ? "robot" : "console",
        name: r.name,
        tokenHash: r.token_hash,
        registeredAt: r.registered_at,
        revokedAt: r.revoked_at,
      }));
  }

  put(record: DeviceRecord): void {
    this.sql.exec(
      `INSERT INTO devices (id, role, name, token_hash, registered_at, revoked_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET role = excluded.role, name = excluded.name,
         token_hash = excluded.token_hash, registered_at = excluded.registered_at,
         revoked_at = excluded.revoked_at`,
      record.id,
      record.role,
      record.name,
      record.tokenHash,
      record.registeredAt,
      record.revokedAt,
    );
  }

  revoke(id: string, at: string): void {
    this.sql.exec("UPDATE devices SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL", at, id);
  }
}

type UsageRow = { search_count: number; input_tokens: number; output_tokens: number };

export class SqlUsageStore implements UsageStore {
  constructor(private readonly sql: SqlExec) {}

  get(month: string): UsageCounts {
    const row = this.sql
      .exec<UsageRow>(
        "SELECT search_count, input_tokens, output_tokens FROM usage WHERE month = ?",
        month,
      )
      .toArray()[0];
    if (!row) return { ...ZERO_USAGE };
    return {
      searchCount: row.search_count,
      inputTokens: row.input_tokens,
      outputTokens: row.output_tokens,
    };
  }

  add(month: string, delta: Partial<UsageCounts>): void {
    const d = addUsage(ZERO_USAGE, delta);
    this.sql.exec(
      `INSERT INTO usage (month, search_count, input_tokens, output_tokens) VALUES (?, ?, ?, ?)
       ON CONFLICT (month) DO UPDATE SET
         search_count = search_count + excluded.search_count,
         input_tokens = input_tokens + excluded.input_tokens,
         output_tokens = output_tokens + excluded.output_tokens`,
      month,
      d.searchCount,
      d.inputTokens,
      d.outputTokens,
    );
  }
}

export class SqlLogStore implements LogStore {
  constructor(private readonly sql: SqlExec) {}

  append(line: LogLine): void {
    this.sql.exec(
      "INSERT INTO logs (at, kind, body) VALUES (?, ?, ?)",
      line.at,
      line.kind,
      JSON.stringify(line),
    );
  }

  count(): number {
    const row = this.sql.exec<{ n: number }>("SELECT count(*) AS n FROM logs").toArray()[0];
    return row?.n ?? 0;
  }

  *export(from?: string, to?: string): Iterable<string> {
    // `at`はJSTのISO 8601（+09:00）で長さがそろうため、文字列の比較で日付の範囲を絞れる。
    // 同じ日時の行は書いた順（seq）。
    const rows = this.sql.exec<{ body: string }>(
      `SELECT body FROM logs
       WHERE (?1 IS NULL OR substr(at, 1, 10) >= ?1) AND (?2 IS NULL OR substr(at, 1, 10) <= ?2)
       ORDER BY at, seq`,
      from ?? null,
      to ?? null,
    );
    for (const row of rows) yield row.body;
  }

  deleteBefore(at: string): number {
    const row = this.sql
      .exec<{ n: number }>("SELECT count(*) AS n FROM logs WHERE at < ?", at)
      .toArray()[0];
    const n = row?.n ?? 0;
    if (n > 0) this.sql.exec("DELETE FROM logs WHERE at < ?", at);
    return n;
  }
}

/** 休止から戻すための状態（入力元・マイク・履歴・登録コードなど）。値はJSON。 */
export class SqlStateStore {
  constructor(private readonly sql: SqlExec) {}

  get(key: string): unknown {
    const row = this.sql
      .exec<{ value: string }>("SELECT value FROM state WHERE key = ?", key)
      .toArray()[0];
    if (!row) return undefined;
    try {
      return JSON.parse(row.value) as unknown;
    } catch {
      return undefined;
    }
  }

  put(key: string, value: unknown): void {
    this.sql.exec(
      "INSERT INTO state (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value",
      key,
      JSON.stringify(value),
    );
  }
}

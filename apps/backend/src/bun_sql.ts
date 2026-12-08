// テスト用：bun:sqliteのメモリのDBで、Durable Objectの`ctx.storage.sql`と同じ形（SqlExec）を作る。
// 1回のexecで1つの文だけを受け付ける（worker/sql_store.tsは文を1つずつ実行する）。

import { Database } from "bun:sqlite";
import type { SqlExec, SqlValue } from "./worker/sql_store.ts";

type Binding = string | number | null;

export function bunSql(db = new Database(":memory:")): SqlExec & { db: Database } {
  return {
    db,
    exec<T extends Record<string, SqlValue>>(query: string, ...bindings: unknown[]) {
      const rows = db.query(query).all(...(bindings as Binding[])) as T[];
      return Object.assign([...rows], { toArray: () => [...rows] });
    },
  };
}

// 保存のファイルの実装（Bunのbackend。v8のファイルの形のまま。T13-6でなくす）。
// - FileDeviceStore：data/devices.json（端末の配列）
// - FileUsageStore：data/usage.json（最後に数えた月の使用量。月が変われば0から）
// - FileLogStore：logs/YYYY-MM-DD.jsonl（日付はJST。1行1件のJSON）
// coreの保存のインターフェース（core/runtime.ts）は同期のため、読み書きも同期で行う。
// ファイルに書くときは、一時ファイルに書いてから置き換える（会話ログは追記）。

import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { isDeviceRole } from "@tekurobokun/protocol";
import type { LogLine } from "./core/conversation_log.ts";
import type { DeviceRecord } from "./core/device_auth.ts";
import {
  addUsage,
  type DeviceStore,
  inLogRange,
  type LogStore,
  type UsageCounts,
  type UsageStore,
  ZERO_USAGE,
} from "./core/runtime.ts";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const isCount = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0;

/** 一時ファイルに書いてから置き換える。 */
function writeFileAtomic(path: string, text: string): void {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.tmp`;
  writeFileSync(tmp, text, "utf8");
  renameSync(tmp, path);
}

/** ファイルを読む。なければnull。 */
function readIfExists(path: string): string | null {
  try {
    return readFileSync(path, "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw e;
  }
}

function toRecord(v: unknown): DeviceRecord | null {
  if (!isObj(v)) return null;
  const { id, role, name, tokenHash, registeredAt, revokedAt } = v;
  if (typeof id !== "string" || !isDeviceRole(role) || typeof name !== "string") return null;
  if (typeof tokenHash !== "string" || typeof registeredAt !== "string") return null;
  if (!(revokedAt === null || typeof revokedAt === "string")) return null;
  return { id, role, name, tokenHash, registeredAt, revokedAt };
}

/** 端末をJSONファイルに保存する。作るときに読み込み、崩れていれば例外を投げる。 */
export class FileDeviceStore implements DeviceStore {
  private records: DeviceRecord[];

  constructor(private readonly path: string) {
    const text = readIfExists(path);
    if (text === null) {
      this.records = [];
      return;
    }
    const raw: unknown = JSON.parse(text);
    if (!Array.isArray(raw)) throw new Error(`${path}: must be an array`);
    this.records = raw.map((item, i) => {
      const record = toRecord(item);
      if (!record) throw new Error(`${path}: item ${i} is malformed`);
      return record;
    });
  }

  list(): DeviceRecord[] {
    return structuredClone(this.records);
  }

  put(record: DeviceRecord): void {
    const next = this.records.filter((r) => r.id !== record.id);
    const i = this.records.findIndex((r) => r.id === record.id);
    next.splice(i >= 0 ? i : next.length, 0, structuredClone(record));
    this.save(next);
  }

  revoke(id: string, at: string): void {
    if (!this.records.some((r) => r.id === id && r.revokedAt === null)) return;
    this.save(this.records.map((r) => (r.id === id ? { ...r, revokedAt: at } : r)));
  }

  /** 書けたら、持っている値を置き換える（書けなければ例外を投げ、前の値のまま）。 */
  private save(records: DeviceRecord[]): void {
    writeFileAtomic(this.path, `${JSON.stringify(records, null, 2)}\n`);
    this.records = records;
  }
}

const MONTH_PATTERN = /^\d{4}-\d{2}$/;

export type FileUsageStoreOptions = {
  /** 崩れたファイルを0から数え直すことを知らせる */
  log?: (line: string) => void;
};

/**
 * 最後に数えた月の使用量を、JSONファイル（`{month, searchCount, inputTokens, outputTokens}`）に保存する。
 * 作るときに読み込み、ない・崩れていれば0から数える。トークン数のないv8のファイルは、0として読む。
 * 足したあとに書けなければ例外を投げる（数えた値はメモリには残す）。
 */
export class FileUsageStore implements UsageStore {
  private month: string | null = null;
  private counts: UsageCounts = { ...ZERO_USAGE };

  constructor(
    private readonly path: string,
    options: FileUsageStoreOptions = {},
  ) {
    let raw: unknown;
    try {
      raw = JSON.parse(readFileSync(path, "utf8"));
    } catch {
      return; // まだない（初回）か、読めない
    }
    const v = isObj(raw) ? raw : {};
    const tokens = (x: unknown) => (x === undefined ? 0 : x);
    const inputTokens = tokens(v.inputTokens);
    const outputTokens = tokens(v.outputTokens);
    if (
      typeof v.month === "string" &&
      MONTH_PATTERN.test(v.month) &&
      isCount(v.searchCount) &&
      isCount(inputTokens) &&
      isCount(outputTokens)
    ) {
      this.month = v.month;
      this.counts = { searchCount: v.searchCount, inputTokens, outputTokens };
    } else {
      options.log?.(`warning: ${path} is malformed; counting from 0`);
    }
  }

  get(month: string): UsageCounts {
    return month === this.month ? { ...this.counts } : { ...ZERO_USAGE };
  }

  add(month: string, delta: Partial<UsageCounts>): void {
    this.counts = addUsage(this.get(month), delta);
    this.month = month;
    writeFileAtomic(this.path, `${JSON.stringify({ month, ...this.counts }, null, 2)}\n`);
  }
}

/** 日時（+09:00のISO 8601）から、その日のファイル名（YYYY-MM-DD.jsonl）。 */
export function logFileName(at: string): string {
  return `${at.slice(0, 10)}.jsonl`;
}

const LOG_FILE = /^(\d{4}-\d{2}-\d{2})\.jsonl$/;

/** 行の日時。読めない行（崩れた行・書きかけの行）はnull。 */
function lineAt(line: string): string | null {
  try {
    const v: unknown = JSON.parse(line);
    return isObj(v) && typeof v.at === "string" ? v.at : null;
  } catch {
    return null;
  }
}

/** 会話ログを日ごとのファイル（JSON Lines）に追記する。 */
export class FileLogStore implements LogStore {
  constructor(private readonly dir: string) {}

  append(line: LogLine): void {
    mkdirSync(this.dir, { recursive: true });
    appendFileSync(join(this.dir, logFileName(line.at)), `${JSON.stringify(line)}\n`, "utf8");
  }

  count(): number {
    let n = 0;
    for (const { date } of this.files()) n += this.readLines(date).length;
    return n;
  }

  *export(from?: string, to?: string): Iterable<string> {
    for (const { date } of this.files()) {
      if (!inLogRange(date, from, to)) continue;
      // 同じ日のファイルの中は書いた順。日時の昇順にそろえる（sortは安定）。
      const lines = this.readLines(date)
        .filter((l) => inLogRange(l.at, from, to))
        .sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
      for (const l of lines) yield l.text;
    }
  }

  deleteBefore(at: string): number {
    let deleted = 0;
    for (const { date, path } of this.files()) {
      if (date > at.slice(0, 10)) continue;
      const lines = this.readLines(date);
      const kept = lines.filter((l) => l.at >= at);
      if (kept.length === lines.length) continue;
      deleted += lines.length - kept.length;
      if (kept.length === 0) unlinkSync(path);
      else writeFileAtomic(path, kept.map((l) => `${l.text}\n`).join(""));
    }
    return deleted;
  }

  /** ログのファイル（日付の昇順）。ディレクトリがなければ空。 */
  private files(): { date: string; path: string }[] {
    if (!existsSync(this.dir)) return [];
    return readdirSync(this.dir)
      .flatMap((name) => {
        const m = LOG_FILE.exec(name);
        return m?.[1] ? [{ date: m[1], path: join(this.dir, name) }] : [];
      })
      .sort((a, b) => (a.date < b.date ? -1 : 1));
  }

  /** その日のファイルの、日時の読める行（空行・崩れた行は飛ばす）。 */
  private readLines(date: string): { at: string; text: string }[] {
    const text = readIfExists(join(this.dir, `${date}.jsonl`)) ?? "";
    return text.split(/\r?\n/).flatMap((line) => {
      const at = line.trim() === "" ? null : lineAt(line);
      return at === null ? [] : [{ at, text: line }];
    });
  }
}

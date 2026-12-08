// 保存のメモリの実装（テスト・開発用）。runtime.tsのインターフェースのとおりに振る舞う。

import type { LogLine } from "./conversation_log.ts";
import type { DeviceRecord } from "./device_auth.ts";
import {
  addUsage,
  type DeviceStore,
  inLogRange,
  type LogStore,
  type UsageCounts,
  type UsageStore,
  ZERO_USAGE,
} from "./runtime.ts";

export class MemoryDeviceStore implements DeviceStore {
  /** 保存した行（テストで中を見る） */
  records: DeviceRecord[] = [];

  list(): DeviceRecord[] {
    return structuredClone(this.records);
  }

  put(record: DeviceRecord): void {
    const copy = structuredClone(record);
    const i = this.records.findIndex((r) => r.id === record.id);
    if (i >= 0) this.records[i] = copy;
    else this.records.push(copy);
  }

  revoke(id: string, at: string): void {
    const record = this.records.find((r) => r.id === id);
    if (record && record.revokedAt === null) record.revokedAt = at;
  }
}

export class MemoryUsageStore implements UsageStore {
  private readonly months = new Map<string, UsageCounts>();

  get(month: string): UsageCounts {
    return { ...(this.months.get(month) ?? ZERO_USAGE) };
  }

  add(month: string, delta: Partial<UsageCounts>): void {
    this.months.set(month, addUsage(this.get(month), delta));
  }
}

export class MemoryLogStore implements LogStore {
  /** 書いた順の行（テストで中を見る） */
  lines: LogLine[] = [];

  append(line: LogLine): void {
    this.lines.push(structuredClone(line));
  }

  count(): number {
    return this.lines.length;
  }

  *export(from?: string, to?: string): Iterable<string> {
    // 同じ日時の行は書いた順（sortは安定）。
    const sorted = this.lines
      .filter((l) => inLogRange(l.at, from, to))
      .sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
    for (const line of sorted) yield JSON.stringify(line);
  }

  deleteBefore(at: string): number {
    const before = this.lines.length;
    this.lines = this.lines.filter((l) => l.at >= at);
    return before - this.lines.length;
  }
}

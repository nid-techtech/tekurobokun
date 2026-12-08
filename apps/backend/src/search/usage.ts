// SearchUsage：今月の検索回数（imple 7節の`usage`）。v8の検索（Tavily・スタブ）が数える。
// 回数はUsageStore（core/runtime.ts）に月ごと（JST）に保存する。月が変われば0から数える。
// 保存に失敗しても検索は止めず、ターミナルに出す。

import type { Clock, UsageStore } from "../core/runtime.ts";
import { jstMonth } from "../core/time.ts";
import type { MonthCount } from "./engine.ts";

export type SearchUsageOptions = {
  store: UsageStore;
  clock: Clock;
  log?: (line: string) => void;
};

export class SearchUsage {
  private readonly log: (line: string) => void;

  constructor(private readonly options: SearchUsageOptions) {
    this.log = options.log ?? (() => {});
  }

  /** 今月の回数。 */
  current(): MonthCount {
    const month = jstMonth(this.options.clock.now());
    return { month, count: this.options.store.get(month).searchCount };
  }

  /** 1回数えて保存する。 */
  increment(): void {
    try {
      this.options.store.add(jstMonth(this.options.clock.now()), { searchCount: 1 });
    } catch (e) {
      this.log(`usage write failed: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
}

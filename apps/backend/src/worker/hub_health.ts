// HubHealth：RobotHubが持つサービスの状態と機体の接続（Phase 13の仮の形）。
// v8のHealthMonitorは定期的に問い合わせるが、Durable Objectでは定期的なタイマーがあると休止できない。
// ここでは問い合わせをせず、会話の途中の失敗（mark*Down）で落とし、retryMsののちに戻す
// （v8の問い合わせの間隔で戻るのと同じ考え方。スタブは落とした状態を再現する切り替えを持たない）。
// Phase 14のServiceHealth（呼んだ結果で決め、次の呼び出しの成功で戻す）で置き換える。

import type { Health } from "@tekurobokun/protocol";
import type { Timers } from "../core/runtime.ts";
import type { HealthSource } from "../core/session.ts";

type Service = "stt" | "llm" | "tts";

export class HubHealth implements HealthSource {
  private readonly down: Record<Service, boolean> = { stt: false, llm: false, tts: false };
  private robot = false;
  private readonly listeners = new Set<(health: Health) => void>();

  constructor(private readonly options: { retryMs: number; timers: Timers }) {}

  snapshot(): Health {
    return {
      stt: !this.down.stt,
      llm: !this.down.llm,
      search: true,
      tts: this.down.tts ? "down" : "running",
      robot: this.robot,
    };
  }

  /** 値が変わったときに呼ばれる処理を登録する。戻り値で登録を外す。 */
  onChange(listener: (health: Health) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  setRobot(connected: boolean): void {
    if (this.robot === connected) return;
    this.robot = connected;
    this.notify();
  }

  markLlmDown(): void {
    this.markDown("llm");
  }

  markTtsDown(): void {
    this.markDown("tts");
  }

  markSttDown(): void {
    this.markDown("stt");
  }

  private markDown(service: Service): void {
    if (this.down[service]) return;
    this.down[service] = true;
    this.notify();
    this.options.timers.set(() => {
      this.down[service] = false;
      this.notify();
    }, this.options.retryMs);
  }

  private notify(): void {
    const health = this.snapshot();
    for (const listener of this.listeners) listener(health);
  }
}

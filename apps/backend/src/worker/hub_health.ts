// HubHealth：RobotHubが持つサービスの状態と機体の接続（Phase 13の仮の形）。
// v8のHealthMonitorは定期的に問い合わせるが、Durable Objectでは定期的なタイマーがあると休止できない。
// ここでは問い合わせをせず、会話の途中の失敗（mark*Down）で落とし、retryMsののちに戻す
// （v8の問い合わせの間隔で戻るのと同じ考え方。スタブは落とした状態を再現する切り替えを持たない）。
// 声は、起こしている間（starting）を持つ（管理用APIの「ttsを起こす」。setTts）。
// Phase 14のServiceHealth（呼んだ結果で決め、次の呼び出しの成功で戻す）で置き換える。

import type { Health, TtsState } from "@tekurobokun/protocol";
import type { Timers } from "../core/runtime.ts";
import type { HealthSource } from "../core/session.ts";

type Service = "stt" | "llm";

export class HubHealth implements HealthSource {
  private readonly down: Record<Service, boolean> = { stt: false, llm: false };
  private tts: TtsState = "running";
  private robot = false;
  private readonly listeners = new Set<(health: Health) => void>();

  constructor(private readonly options: { retryMs: number; timers: Timers }) {}

  snapshot(): Health {
    return {
      stt: !this.down.stt,
      llm: !this.down.llm,
      search: true,
      tts: this.tts,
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

  /** 声の状態を変える（起こし始めた・起きた）。 */
  setTts(state: TtsState): void {
    if (this.tts === state) return;
    this.tts = state;
    this.notify();
  }

  markLlmDown(): void {
    this.markDown("llm");
  }

  markSttDown(): void {
    this.markDown("stt");
  }

  markTtsDown(): void {
    if (this.tts === "down") return;
    this.setTts("down");
    this.options.timers.set(() => {
      if (this.tts === "down") this.setTts("running");
    }, this.options.retryMs);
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

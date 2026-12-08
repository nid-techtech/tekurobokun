// 日時の表し方。会話の日時はJST（+09:00）のISO 8601で持つ（imple 7節）。

const JST_OFFSET_MS = 9 * 60 * 60 * 1000;

/** 例：2026-11-14T10:02:11.123+09:00。dateは日時かエポックからのms。 */
export function toJstIso(date: Date | number): string {
  const ms = typeof date === "number" ? date : date.getTime();
  return `${new Date(ms + JST_OFFSET_MS).toISOString().slice(0, -1)}+09:00`;
}

/** 日時（JST）の日付（YYYY-MM-DD）。 */
export const jstDate = (date: Date | number) => toJstIso(date).slice(0, 10);

/** 日時（JST）の月（YYYY-MM）。 */
export const jstMonth = (date: Date | number) => toJstIso(date).slice(0, 7);

export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

import { describe, expect, test } from "bun:test";
import { jstDate, jstMonth, toJstIso } from "./time.ts";

describe("toJstIso・jstDate・jstMonth", () => {
  test("JST（+09:00）で表す。日時とエポックからのmsのどちらでも", () => {
    const ms = Date.parse("2026-12-31T15:00:00.123Z");
    expect(toJstIso(ms)).toBe("2027-01-01T00:00:00.123+09:00");
    expect(toJstIso(new Date(ms))).toBe("2027-01-01T00:00:00.123+09:00");
    expect(jstDate(ms)).toBe("2027-01-01");
    expect(jstMonth(new Date(ms))).toBe("2027-01");
    expect(jstMonth(Date.parse("2026-12-31T14:59:59.999Z"))).toBe("2026-12");
  });
});

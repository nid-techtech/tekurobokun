import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { fromBase64, randomUuid, sha256Hex, toBase64, toBase64Url, toHex } from "./bytes.ts";
import { cryptoRandom } from "./runtime.ts";

/** 0〜255を繰り返すn バイト */
const ramp = (n: number) => Uint8Array.from({ length: n }, (_, i) => (i * 37 + 11) % 256);

describe("sha256Hex", () => {
  test("既知の値（FIPS 180-4の例）", () => {
    expect(sha256Hex("")).toBe("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
    expect(sha256Hex("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
    expect(sha256Hex("abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq")).toBe(
      "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1",
    );
  });

  test("ブロックの境目の前後の長さと、UTF-8の文字で、node:cryptoと同じ", () => {
    const multibyte = String.fromCharCode(0x30c6, 0x30af, 0x30ed, 0x1f916);
    for (let n = 0; n <= 200; n++) {
      const text = `${"x".repeat(n)}${n % 7 === 0 ? multibyte : ""}`;
      expect(sha256Hex(text)).toBe(createHash("sha256").update(text).digest("hex"));
    }
    const long = "token-".repeat(5000);
    expect(sha256Hex(long)).toBe(createHash("sha256").update(long).digest("hex"));
  });
});

describe("toHex・toBase64・toBase64Url・fromBase64", () => {
  test("Bufferと同じ（大きなWAVの長さを含む）", () => {
    for (const n of [0, 1, 2, 3, 31, 32, 33, 0x2000, 0x2001, 200_000]) {
      const bytes = ramp(n);
      const buf = Buffer.from(bytes);
      expect(toHex(bytes)).toBe(buf.toString("hex"));
      expect(toBase64(bytes)).toBe(buf.toString("base64"));
      expect(toBase64Url(bytes)).toBe(buf.toString("base64url"));
      expect(fromBase64(buf.toString("base64"))).toEqual(bytes);
    }
  });
});

describe("randomUuid", () => {
  test("v4の形", () => {
    const pattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
    expect(randomUuid({ bytes: (n) => new Uint8Array(n).fill(0xff) })).toMatch(pattern);
    expect(randomUuid({ bytes: (n) => new Uint8Array(n) })).toMatch(pattern);
    for (let i = 0; i < 50; i++) expect(randomUuid(cryptoRandom)).toMatch(pattern);
  });
});

describe("fromBase64", () => {
  test("base64でなければ例外", () => {
    expect(() => fromBase64("!!")).toThrow();
  });
});

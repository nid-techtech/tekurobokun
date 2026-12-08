import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  CONFIG_DIR,
  hasBody,
  loadBenchServices,
  loadPersona,
  mergeConfig,
  parseBenchServices,
} from "./config.ts";
import { parseFilterConfig } from "./core/content_filter.ts";

describe("mergeConfig", () => {
  test("オブジェクトは項目ごと、配列と値はまるごと上書きする", () => {
    expect(
      mergeConfig({ a: 1, b: { c: 2, d: 3 }, list: [1, 2] }, { b: { d: 4 }, list: [9], e: "x" }),
    ).toEqual({ a: 1, b: { c: 2, d: 4 }, list: [9], e: "x" });
  });
});

const benchDefault = async () =>
  (await Bun.file(`${CONFIG_DIR}bench.default.json`).json()) as Record<string, unknown>;

describe("loadBenchServices", () => {
  test("リポジトリのbench.default.jsonのservicesが読める", async () => {
    const config = parseBenchServices(await benchDefault());
    // いまの別名のモデルの値で解決する
    expect(config.llm.activeAlias).toBe("main");
    expect(config.llm.model).toBe(config.llm.models.main.model);
    expect(config.stt.whisper.url).toBe("http://127.0.0.1:8081");
    expect(config.stt.whisper.language).toBe("ja");
    expect(config.stt.whisper.hallucinations.length).toBeGreaterThan(0);
    expect(config.stt.bench.models.map((m) => m.name)).toContain("large-v3-turbo-q5_0");
    expect(config.search.maxResults).toBe(3);
    expect(config.dialogue.questionLoopThreshold).toBe(2);
  });

  test("bench.local.jsonで項目ごとに上書きする", async () => {
    const dir = `${mkdtempSync(join(tmpdir(), "tekurobo-config-"))}/`;
    try {
      writeFileSync(
        `${dir}bench.default.json`,
        await Bun.file(`${CONFIG_DIR}bench.default.json`).text(),
      );
      writeFileSync(
        `${dir}bench.local.json`,
        JSON.stringify({
          services: { llm: { baseUrl: "http://192.168.0.10:8080/", activeAlias: "sub" } },
        }),
      );
      const config = await loadBenchServices(dir);
      expect(config.llm.baseUrl).toBe("http://192.168.0.10:8080");
      expect(config.llm.model).toBe("qwen3-4b");
      expect(config.llm.contextTurns).toBe(4);
      expect(config.llm.activeAlias).toBe("sub");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("parseBenchServices", () => {
  test("形の崩れは、項目の場所を示して例外", async () => {
    const raw = await benchDefault();
    const services = raw.services as Record<string, unknown>;
    const withServices = (s: Record<string, unknown>) => ({
      ...raw,
      services: { ...services, ...s },
    });
    expect(() => parseBenchServices({ ...raw, services: undefined })).toThrow("services.llm");
    expect(() =>
      parseBenchServices(
        withServices({ llm: { ...(services.llm as object), baseUrl: "localhost" } }),
      ),
    ).toThrow("services.llm.baseUrl");
    expect(() =>
      parseBenchServices(
        withServices({ llm: { ...(services.llm as object), activeAlias: "third" } }),
      ),
    ).toThrow("services.llm.activeAlias");
    const stt = services.stt as Record<string, unknown>;
    const whisper = stt.whisper as Record<string, unknown>;
    const withWhisper = (w: Record<string, unknown>) =>
      withServices({ stt: { ...stt, whisper: { ...whisper, ...w } } });
    expect(() => parseBenchServices(withWhisper({ url: "127.0.0.1:8081" }))).toThrow(
      "services.stt.whisper.url",
    );
    expect(() => parseBenchServices(withWhisper({ language: "" }))).toThrow(
      "services.stt.whisper.language",
    );
    expect(() => parseBenchServices(withWhisper({ hallucinations: ["a", ""] }))).toThrow(
      "services.stt.whisper.hallucinations",
    );
    expect(() => parseBenchServices(withWhisper({ logprobThreshold: 0.1 }))).toThrow(
      "services.stt.whisper.logprobThreshold",
    );
    expect(() => parseBenchServices(withWhisper({ logprobThreshold: "-0.3" }))).toThrow(
      "services.stt.whisper.logprobThreshold",
    );
    expect(
      parseBenchServices(withWhisper({ logprobThreshold: -1 })).stt.whisper.logprobThreshold,
    ).toBe(-1);
    const bench = stt.bench as Record<string, unknown>;
    const withBench = (b: Record<string, unknown>) =>
      withServices({ stt: { ...stt, bench: { ...bench, ...b } } });
    expect(() => parseBenchServices(withBench({ executable: 1 }))).toThrow(
      "services.stt.bench.executable",
    );
    expect(() => parseBenchServices(withBench({ extraArgs: [1] }))).toThrow(
      "services.stt.bench.extraArgs",
    );
    expect(() => parseBenchServices(withBench({ vadModel: null }))).toThrow(
      "services.stt.bench.vadModel",
    );
    expect(() => parseBenchServices(withBench({ models: [{ name: "a", file: "" }] }))).toThrow(
      "services.stt.bench.models",
    );
    expect(() =>
      parseBenchServices(
        withBench({
          models: [
            { name: "a", file: "x.bin" },
            { name: "a", file: "y.bin" },
          ],
        }),
      ),
    ).toThrow("services.stt.bench.models");
  });
});

describe("loadPersona", () => {
  test("persona_self.md→persona.mdの順につなぎ、見出しだけ・ないファイルは飛ばす", async () => {
    const dir = mkdtempSync(join(tmpdir(), "tekurobokun-persona-"));
    try {
      const d = `${dir}/`;
      expect(await loadPersona(d)).toEqual({
        text: null,
        missing: ["persona_self.md", "persona.md"],
      });
      writeFileSync(join(dir, "persona_self.md"), "# 名前\n\n## 体\n", "utf8");
      writeFileSync(join(dir, "persona.md"), "  人格\n", "utf8");
      expect(await loadPersona(d)).toEqual({ text: "人格", missing: ["persona_self.md"] });
      writeFileSync(join(dir, "persona_self.md"), "# 名前\nテクロボくん\n", "utf8");
      expect(await loadPersona(d)).toEqual({ text: "# 名前\nテクロボくん\n\n人格", missing: [] });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("hasBody", () => {
    expect(hasBody("# a\n\n## b")).toBe(false);
    expect(hasBody("# a\nb")).toBe(true);
  });
});

describe("filter.default.json", () => {
  test("リポジトリの禁止語の設定は正しい形", async () => {
    const config = parseFilterConfig(await Bun.file(`${CONFIG_DIR}filter.default.json`).json());
    expect(config.replies.length).toBeGreaterThan(0);
  });
});

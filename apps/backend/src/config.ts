// 比較スクリプト（scripts/bench_*.ts）の設定の読み込みと、v8の外部サービスの実装が使う設定の型。
// config/{name}.default.json をGitで管理し、同名の {name}.local.json があれば項目ごとに上書きする。
// 上書きはオブジェクトを再帰的に合わせ、配列と値はまるごと置き換える。
// backendの設定は wrangler.jsonc の vars に移した（imple 6節、T13-6）。ここに残るのは、
// v8の外部サービス（llama-server・whisper-server・Tavily）を比較スクリプトで使うための設定で、
// config/bench.default.json の services に置く。Phase 14で置き換えるときに消す。

import { fileURLToPath } from "node:url";
import { LLM_ALIASES, type LlmAlias } from "./llm_alias.ts";

/** リポジトリのルート（apps/backend/src から3つ上）。 */
export const REPO_ROOT = fileURLToPath(new URL("../../../", import.meta.url));
export const CONFIG_DIR = `${REPO_ROOT}config/`;

/** モデルの別名（main・sub）ごとの、モデル名と生成のパラメータ */
export type LlmModelConfig = {
  model: string;
  maxTokens: number;
  temperature: number;
};

/** LLMへの問い合わせの設定（いまの別名のモデルの値で解決したもの） */
export type LlmConfig = LlmModelConfig & {
  /** OpenAI互換APIの接続先（末尾の / なし）。`/v1/chat/completions`と`/health`を呼ぶ */
  baseUrl: string;
  /** LLMに渡す直近の往復数 */
  contextTurns: number;
  /** JSONスキーマ制約（response_format）を使うか */
  jsonSchema: boolean;
  timeoutMs: number;
};

export type SttConfig = {
  timeoutMs: number;
  whisper: {
    /** whisper-serverの接続先（末尾の / なし）。`/inference`と`/health`を呼ぶ */
    url: string;
    /** 話す言語（whisperの言語コード。翻訳はしない） */
    language: string;
    /** 結果の全体がこのどれかと一致したら捨てる決まり文句 */
    hallucinations: string[];
    /** すべての区切りで`avg_logprob`がこれを下回ったら捨てる（0以下） */
    logprobThreshold: number;
  };
  /** 音声認識の比較（scripts/bench_stt.ts）の設定。モデルのファイルは、マシンごとに`bench.local.json`で書く */
  bench: {
    /** whisper-serverの実行ファイルのパス（空なら、比較スクリプトに--exeで渡す） */
    executable: string;
    /** モデルのファイルを探すフォルダ（空なら、`file`をそのまま使う） */
    modelsDir: string;
    /** whisper-serverの起動に足す引数（-m・--host・--port・-lは比較スクリプトが付ける） */
    extraArgs: string[];
    /** 比較するモデル。fileはmodelsDirからの相対（絶対でもよい） */
    models: { name: string; file: string }[];
    /** VADのモデル（modelsDirからの相対か絶対）。指定があれば`--vad -vm`を付けて起動する。空ならVADなし */
    vadModel: string;
  };
};

export type SearchConfig = {
  apiKey: string;
  maxResults: number;
  timeoutMs: number;
};

export type TtsConfig = { baseUrl: string; speaker: number };

/** 比較スクリプトが使う、v8の外部サービスの設定（config/bench.default.json の services） */
export type BenchServicesConfig = {
  llm: LlmConfig & { models: Record<LlmAlias, LlmModelConfig>; activeAlias: LlmAlias };
  stt: SttConfig;
  search: SearchConfig;
  dialogue: { questionLoopThreshold: number };
};

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

/** baseに、overrideの項目を再帰的に上書きした新しい値を返す。 */
export function mergeConfig(base: unknown, override: unknown): unknown {
  if (!isObj(base) || !isObj(override)) return override === undefined ? base : override;
  const out: Obj = { ...base };
  for (const [key, value] of Object.entries(override)) out[key] = mergeConfig(base[key], value);
  return out;
}

/** default.jsonとlocal.json（あれば）を読み、合わせた値を返す。 */
export async function loadJsonConfig(name: string, dir = CONFIG_DIR): Promise<unknown> {
  const base: unknown = await Bun.file(`${dir}${name}.default.json`).json();
  const local = Bun.file(`${dir}${name}.local.json`);
  return (await local.exists()) ? mergeConfig(base, await local.json()) : base;
}

class ConfigError extends Error {}

function pick(v: Obj, path: string, check: (x: unknown) => boolean, expected: string): unknown {
  let cur: unknown = v;
  for (const key of path.split(".")) cur = isObj(cur) ? cur[key] : undefined;
  if (!check(cur)) throw new ConfigError(`config: ${path} must be ${expected}`);
  return cur;
}

const isStr = (x: unknown) => typeof x === "string";
const isNonNeg = (x: unknown) => typeof x === "number" && Number.isFinite(x) && x >= 0;
const isCount = (x: unknown) => Number.isInteger(x) && (x as number) >= 0;
const isUrl = (x: unknown) => isStr(x) && /^https?:\/\/[^/]+/.test(x as string);
const isBoolean = (x: unknown) => typeof x === "boolean";
const isNonEmpty = (x: unknown) => isStr(x) && (x as string) !== "";
const oneOf = (list: readonly string[]) => (x: unknown) => list.includes(x as string);

/** 比較の設定（bench.default.json＋bench.local.json）の services の形を確かめる。崩れていれば、どの項目かを示す例外を投げる。 */
export function parseBenchServices(raw: unknown): BenchServicesConfig {
  if (!isObj(raw)) throw new ConfigError("config: bench config must be an object");
  const s = (path: string) => pick(raw, `services.${path}`, isStr, "a string") as string;
  const n = (path: string) =>
    pick(raw, `services.${path}`, isNonNeg, "a non-negative number") as number;
  const c = (path: string) =>
    pick(raw, `services.${path}`, isCount, "a non-negative integer") as number;
  const b = (path: string) => pick(raw, `services.${path}`, isBoolean, "a boolean") as boolean;
  const url = (path: string) =>
    (pick(raw, `services.${path}`, isUrl, "an http(s) URL") as string).replace(/\/+$/, "");
  const any = (path: string, check: (x: unknown) => boolean, expected: string) =>
    pick(raw, `services.${path}`, check, expected);

  const model = (alias: LlmAlias): LlmModelConfig => ({
    model: s(`llm.models.${alias}.model`),
    maxTokens: c(`llm.models.${alias}.maxTokens`),
    temperature: n(`llm.models.${alias}.temperature`),
  });
  const models = { main: model("main"), sub: model("sub") };
  const activeAlias = any(
    "llm.activeAlias",
    oneOf(LLM_ALIASES),
    `one of ${LLM_ALIASES.join(", ")}`,
  ) as LlmAlias;

  return {
    llm: {
      baseUrl: url("llm.baseUrl"),
      ...models[activeAlias],
      contextTurns: c("llm.contextTurns"),
      jsonSchema: b("llm.jsonSchema"),
      timeoutMs: n("llm.timeoutMs"),
      models,
      activeAlias,
    },
    stt: {
      timeoutMs: n("stt.timeoutMs"),
      whisper: {
        url: url("stt.whisper.url"),
        language: any("stt.whisper.language", isNonEmpty, "a non-empty string") as string,
        hallucinations: any(
          "stt.whisper.hallucinations",
          (x) => Array.isArray(x) && x.every(isNonEmpty),
          "an array of non-empty strings",
        ) as string[],
        logprobThreshold: any(
          "stt.whisper.logprobThreshold",
          (x) => typeof x === "number" && Number.isFinite(x) && x <= 0,
          "a number of 0 or less",
        ) as number,
      },
      bench: {
        executable: s("stt.bench.executable"),
        modelsDir: s("stt.bench.modelsDir"),
        extraArgs: any(
          "stt.bench.extraArgs",
          (x) => Array.isArray(x) && x.every(isStr),
          "an array of strings",
        ) as string[],
        models: any(
          "stt.bench.models",
          (x) =>
            Array.isArray(x) &&
            x.every((m) => isObj(m) && isNonEmpty(m.name) && isNonEmpty(m.file)) &&
            new Set(x.map((m: Obj) => m.name)).size === x.length,
          "an array of {name, file} with unique non-empty names",
        ) as { name: string; file: string }[],
        vadModel: s("stt.bench.vadModel"),
      },
    },
    search: {
      apiKey: s("search.apiKey"),
      maxResults: c("search.maxResults"),
      timeoutMs: n("search.timeoutMs"),
    },
    dialogue: { questionLoopThreshold: c("dialogue.questionLoopThreshold") },
  };
}

export async function loadBenchServices(dir = CONFIG_DIR): Promise<BenchServicesConfig> {
  return parseBenchServices(await loadJsonConfig("bench", dir));
}

/** 人格プロンプトのファイル。自己認識の事実（persona_self.md）を先に置く（imple 4節）。 */
export const PERSONA_FILES = ["persona_self.md", "persona.md"] as const;

/** 見出しと空行のほかに中身があるか（見出しだけの雛形は、ないものとして扱う）。 */
export function hasBody(text: string): boolean {
  return text.split(/\r?\n/).some((line) => line.trim() !== "" && !/^\s*#/.test(line));
}

export type Persona = {
  /** 中身のあるファイルを順につないだもの。どれもなければnull */
  text: string | null;
  /** ないか、見出しだけのファイル（読み込むときに知らせる） */
  missing: string[];
};

/** 人格プロンプト（config/persona_self.md→config/persona.md）を読み、つなぐ。 */
export async function loadPersona(dir = CONFIG_DIR): Promise<Persona> {
  const parts: string[] = [];
  const missing: string[] = [];
  for (const name of PERSONA_FILES) {
    const file = Bun.file(`${dir}${name}`);
    const text = (await file.exists()) ? (await file.text()).trim() : "";
    if (hasBody(text)) parts.push(text);
    else missing.push(name);
  }
  return { text: parts.length > 0 ? parts.join("\n\n") : null, missing };
}

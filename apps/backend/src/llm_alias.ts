// llama-serverのモデルの別名（main・sub）。v8の外部サービスの実装の中だけで使う。
// v9でprotocolから外した（管理用APIから正副の切り替えをなくしたため）。Phase 14でllama-serverとともになくす。

export const LLM_ALIASES = ["main", "sub"] as const;
export type LlmAlias = (typeof LLM_ALIASES)[number];

export const isLlmAlias = (v: unknown): v is LlmAlias =>
  (LLM_ALIASES as readonly unknown[]).includes(v);

// システムプロンプトの文面（このフォルダの*.md）を読む（Bunのbackendと比較スクリプト）。
// engine.tsから分けたのは、coreが参照するengine.tsを実行環境に依存させないため。

import { EMOTIONS } from "@tekurobokun/protocol";
import type { PromptSet } from "./engine.ts";

async function readPromptFile(name: string): Promise<string> {
  const text = await Bun.file(new URL(`./${name}`, import.meta.url)).text();
  return text.replaceAll("{emotions}", EMOTIONS.join(", ")).trim();
}

/** 人格プロンプトと、このフォルダの文面を読む。 */
export async function loadPromptSet(persona: string | null): Promise<PromptSet> {
  return {
    persona: persona?.trim() || null,
    firstFormat: await readPromptFile("reply_format.md"),
    finalFormat: await readPromptFile("reply_format_final.md"),
    antiLoop: await readPromptFile("anti_loop.md"),
    results: await readPromptFile("search_results.md"),
    searchFailed: await readPromptFile("search_failed.md"),
  };
}

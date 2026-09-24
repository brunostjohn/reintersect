import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import * as clientUtils from "@reintersect/effect/clientUtils";
import { describe, expect, it } from "vitest";
import { loadQuestionGate, looksLikeQuestion, questionGateReady } from "./questionGate.svelte";

const HERE = dirname(fileURLToPath(import.meta.url));

const EFFECT_SRC = resolve(HERE, "../../../../../packages/effect/src");

const GATE_SOURCE = readFileSync(resolve(HERE, "questionGate.svelte.ts"), "utf8");

const IMPORT_SPECIFIER = /^(?:import|export)[^"']*["']([^"']+)["']/gmu;

const clientUtilsGraph = (entry: string, seen = new Set<string>()): Array<string> => {
  if (seen.has(entry)) return [];

  seen.add(entry);

  const source = readFileSync(entry, "utf8");
  const specifiers = [...source.matchAll(IMPORT_SPECIFIER)].map(([, specifier]) => specifier);

  return specifiers.flatMap((specifier) => {
    if (specifier.startsWith("#")) {
      return clientUtilsGraph(resolve(EFFECT_SRC, `${specifier.slice(1)}.ts`), seen);
    }

    if (specifier.startsWith(".")) {
      return clientUtilsGraph(resolve(dirname(entry), `${specifier}.ts`), seen);
    }

    return [specifier];
  });
};

describe("questionGate", () => {
  it("answers with the opener rule until the grammar lands, then with the grammar", async () => {
    expect(questionGateReady()).toBe(false);
    expect(looksLikeQuestion("what a mess")).toBe(true);
    expect(looksLikeQuestion("what's the deploy command")).toBe(false);

    await loadQuestionGate();

    expect(questionGateReady()).toBe(true);
    expect(looksLikeQuestion("what a mess")).toBe(false);
    expect(looksLikeQuestion("what's the deploy command")).toBe(true);
  });

  it("loads the grammar once", async () => {
    const first = loadQuestionGate();

    expect(loadQuestionGate()).toBe(first);

    await first;
  });
});

describe("compromise stays out of the first paint", () => {
  it("keeps the grammar behind a dynamic import", () => {
    expect(GATE_SOURCE).toContain('import("@reintersect/effect/questionGrammar")');
    expect(GATE_SOURCE.match(/questionGrammar/gu)).toHaveLength(1);
    expect(GATE_SOURCE).not.toMatch(/^import[^(]*questionGrammar/mu);
  });

  it("keeps compromise out of the clientUtils module graph", () => {
    const packages = clientUtilsGraph(resolve(EFFECT_SRC, "clientUtils/index.ts"));

    expect(packages).not.toContain("compromise");
    expect(packages).toContain("effect");
    expect(Object.keys(clientUtils)).not.toContain("looksLikeQuestionGrammar");
  });
});

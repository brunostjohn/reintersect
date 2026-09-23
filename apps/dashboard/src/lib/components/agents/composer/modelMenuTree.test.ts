import type { ModelDetails } from "@reintersect/effect/schema";
import type { ModelMenuNode } from "$lib/components/agents/composer/types";
import { describe, expect, it } from "vitest";
import {
  modelMenuTree,
  resolveSelectedModel,
  selectedBranchKeys,
  surfaceHasLeaves,
} from "$lib/components/agents/composer/modelMenuTree";

const model = (
  id: string,
  displayName: string,
  provider: ModelDetails["provider"],
  createdAt?: string,
): ModelDetails => ({ id, displayName, provider, createdAt });

const fable = model("claude-fable-5-1", "Claude Fable 5.1", "AnthropicClaudeCode");
const opus55 = model("claude-opus-5-5", "Claude Opus 5.5", "AnthropicClaudeCode");
const opus45 = model("claude-opus-4-5", "Claude Opus 4.5", "AnthropicClaudeCode");
const oldSonnet = model("claude-3-7-sonnet-20250219", "Claude Sonnet 3.7", "AnthropicClaudeCode");
const sol = model("gpt-5.6-sol", "GPT-5.6-Sol", "OpenAICodex");
const terra = model("gpt-5.6-terra", "GPT-5.6-Terra", "OpenAICodex");
const gpt54 = model("gpt-5.4", "GPT-5.4", "OpenAICodex");
const codexMini = model("codex-mini-latest", "codex-mini-latest", "OpenAICodex");
const echo = model("fixture:echo", "Fixture: Echo", "AnthropicClaudeCode");
const claudeThinking = model(
  "fixture:claude-thinking",
  "Fixture: Claude thinking",
  "AnthropicClaudeCode",
);

const labels = (nodes: readonly ModelMenuNode[]) => nodes.map((node) => node.label);

const children = (nodes: readonly ModelMenuNode[], label: string) => {
  const node = nodes.find((candidate) => candidate.label === label);
  if (!node || node.kind === "model") throw new Error(`No branch labelled ${label}`);

  return node.children;
};

const twoProviders = [
  fable,
  opus55,
  opus45,
  oldSonnet,
  sol,
  terra,
  gpt54,
  codexMini,
  echo,
  claudeThinking,
];

describe("modelMenuTree", () => {
  it("nests provider, family and model when two providers are connected", () => {
    const tree = modelMenuTree(twoProviders);

    expect(labels(tree)).toEqual(["Claude", "GPT", "Fixtures"]);
    expect(tree.map((node) => node.kind)).toEqual(["provider", "provider", "fixtures"]);
    expect(tree[0]).toMatchObject({ provider: "AnthropicClaudeCode" });
    expect(tree[1]).toMatchObject({ provider: "OpenAICodex" });
    expect(children(tree, "Claude")[0]).toMatchObject({ provider: "AnthropicClaudeCode" });
    expect(labels(children(tree, "Claude"))).toEqual(["Fable", "Opus", "Sonnet"]);
    expect(labels(children(children(tree, "Claude"), "Opus"))).toEqual(["Opus 5.5", "Opus 4.5"]);
    expect(labels(children(tree, "GPT"))).toEqual(["GPT-5.6", "GPT-5.4", "Codex"]);
    expect(labels(children(children(tree, "GPT"), "GPT-5.6"))).toEqual([
      "GPT-5.6-Sol",
      "GPT-5.6-Terra",
    ]);
    expect(labels(children(tree, "Fixtures"))).toEqual(["Echo", "Claude thinking"]);
  });

  it("keys leaves by model id and keeps the full model on the leaf", () => {
    const tree = modelMenuTree(twoProviders);
    const [first] = children(children(tree, "Claude"), "Fable");

    expect(first).toMatchObject({ kind: "model", key: "claude-fable-5-1", model: fable });
  });

  it("skips the provider level when only one provider is connected", () => {
    const tree = modelMenuTree([fable, opus55, echo]);

    expect(labels(tree)).toEqual(["Fable", "Opus", "Fixtures"]);
    expect(tree.map((node) => node.kind)).toEqual(["family", "family", "fixtures"]);
  });

  it("hoists a lone branch so fixtures alone render flat", () => {
    const tree = modelMenuTree([echo, claudeThinking]);

    expect(tree.map((node) => node.kind)).toEqual(["model", "model"]);
    expect(labels(tree)).toEqual(["Echo", "Claude thinking"]);
    expect(tree.map((node) => node.key)).toEqual(["fixture:echo", "fixture:claude-thinking"]);
  });

  it("hoists a lone family down to its models", () => {
    const tree = modelMenuTree([opus55, opus45]);

    expect(labels(tree)).toEqual(["Opus 5.5", "Opus 4.5"]);
  });

  it("falls back to the id token and then to Claude for unfamiliar Claude names", () => {
    const tree = modelMenuTree([
      model("claude-haiku-4-5", "Fast model", "AnthropicClaudeCode"),
      model("claude-nova-6", "Nova 6", "AnthropicClaudeCode"),
      sol,
    ]);

    expect(labels(children(tree, "Claude"))).toEqual(["Haiku", "Claude"]);
  });

  it("orders Claude families by capability and GPT families by generation", () => {
    const haiku = model("claude-haiku-4-5", "Claude Haiku 4.5", "AnthropicClaudeCode");
    const gpt6 = model("gpt-6", "GPT-6", "OpenAICodex");
    const tree = modelMenuTree([haiku, oldSonnet, gpt54, opus55, sol, fable, gpt6, codexMini]);

    expect(labels(tree)).toEqual(["Claude", "GPT"]);
    expect(labels(children(tree, "Claude"))).toEqual(["Fable", "Opus", "Sonnet", "Haiku"]);
    expect(labels(children(tree, "GPT"))).toEqual(["GPT-6", "GPT-5.6", "GPT-5.4", "Codex"]);
  });

  it("places unrecognised families after the known ones in input order", () => {
    const nova = model("claude-nova-6", "Claude Nova 6", "AnthropicClaudeCode");
    const zephyr = model("claude-zephyr-1", "Claude Zephyr 1", "AnthropicClaudeCode");
    const tree = modelMenuTree([zephyr, opus55, nova, fable, sol]);

    expect(labels(children(tree, "Claude"))).toEqual(["Fable", "Opus", "Zephyr", "Nova"]);
  });

  it("orders models inside a family newest first, undated ones last", () => {
    const tree = modelMenuTree([
      model("claude-opus-4-5", "Claude Opus 4.5", "AnthropicClaudeCode", "2025-11-01T00:00:00Z"),
      model("claude-opus-4-7", "Claude Opus 4.7", "AnthropicClaudeCode"),
      model("claude-opus-5-5", "Claude Opus 5.5", "AnthropicClaudeCode", "2026-09-22T00:00:00Z"),
      model("claude-opus-5", "Claude Opus 5", "AnthropicClaudeCode", "2026-04-10T00:00:00Z"),
      sol,
    ]);

    expect(labels(children(children(tree, "Claude"), "Opus"))).toEqual([
      "Opus 5.5",
      "Opus 5",
      "Opus 4.5",
      "Opus 4.7",
    ]);
  });

  it("keeps the catalog order for models without release dates", () => {
    const tree = modelMenuTree([terra, sol, opus45, fable]);

    expect(labels(children(children(tree, "GPT"), "GPT-5.6"))).toEqual([
      "GPT-5.6-Terra",
      "GPT-5.6-Sol",
    ]);
  });

  it("returns no nodes for no models", () => {
    expect(modelMenuTree([])).toEqual([]);
  });
});

describe("selectedBranchKeys", () => {
  it("lists every branch on the path to the selected model", () => {
    const tree = modelMenuTree(twoProviders);

    expect(selectedBranchKeys(tree, "claude-opus-4-5")).toEqual([
      "provider:AnthropicClaudeCode",
      "family:AnthropicClaudeCode:Opus",
    ]);
    expect(selectedBranchKeys(tree, "fixture:echo")).toEqual(["fixtures"]);
  });

  it("is empty without a selection or for an unknown model", () => {
    const tree = modelMenuTree(twoProviders);

    expect(selectedBranchKeys(tree, undefined)).toEqual([]);
    expect(selectedBranchKeys(tree, "claude-opus-3")).toEqual([]);
  });
});

describe("surfaceHasLeaves", () => {
  it("sees leaves only where the surface will render radio items", () => {
    const tree = modelMenuTree(twoProviders);
    const singleProvider = modelMenuTree([fable, opus55, echo]);

    expect(surfaceHasLeaves(tree, false)).toBe(false);
    expect(surfaceHasLeaves(tree, true)).toBe(false);
    expect(surfaceHasLeaves(singleProvider, false)).toBe(false);
    expect(surfaceHasLeaves(singleProvider, true)).toBe(true);
    expect(surfaceHasLeaves(children(tree, "Fixtures"), false)).toBe(true);
  });
});

describe("resolveSelectedModel", () => {
  const datedOpus = model("claude-opus-4-5-20251101", "Claude Opus 4.5", "AnthropicClaudeCode");
  const catalog = [fable, datedOpus, sol];

  it("prefers the exact id", () => {
    expect(resolveSelectedModel(catalog, "claude-fable-5-1")).toBe(fable);
  });

  it("resolves an alias to its dated listing", () => {
    expect(resolveSelectedModel(catalog, "claude-opus-4-5")).toBe(datedOpus);
  });

  it("does not treat a longer id as an alias of a shorter one", () => {
    expect(resolveSelectedModel(catalog, "claude-opus-4-5-20251101-preview")).toBeUndefined();
    expect(resolveSelectedModel(catalog, "gpt-5")).toBeUndefined();
  });

  it("is undefined without a selection", () => {
    expect(resolveSelectedModel(catalog, undefined)).toBeUndefined();
  });
});

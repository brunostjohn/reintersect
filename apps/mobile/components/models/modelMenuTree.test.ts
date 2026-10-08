/// <reference types="jest" />

import type { ModelDetails } from "@reintersect/effect/schema";
import { modelMenuItems, reverseForBottomAnchor } from "./modelMenuItems";
import { modelMenuTree, resolveSelectedModel } from "./modelMenuTree";

jest.mock("@/components/agents/agentConversationMeta", () => ({
  reasoningEffortLabel: (effort: string) => effort,
}));

const claude = (id: string, displayName: string, createdAt: string): ModelDetails => ({
  id,
  displayName,
  createdAt,
  provider: "AnthropicClaudeCode",
});

const MODELS: ModelDetails[] = [
  claude("claude-sonnet-5-5", "Claude Sonnet 5.5", "2026-08-01"),
  claude("claude-opus-5", "Claude Opus 5", "2026-05-01"),
  claude("claude-opus-5-5", "Claude Opus 5.5", "2026-09-01"),
  claude("claude-fable-5-1", "Claude Fable 5.1", "2026-07-01"),
  { id: "gpt-5.5-codex", displayName: "GPT-5.5 Codex", provider: "OpenAICodex" },
  { id: "fixture:echo", displayName: "Fixture: Echo", provider: "AnthropicClaudeCode" },
];

it("groups models by provider, then family, newest first, with fixtures last", () => {
  const tree = modelMenuTree(MODELS);
  const labels = tree.map((node) => node.label);
  expect(labels).toEqual(["Claude", "GPT", "Fixtures"]);

  const [claudeBranch] = tree;
  expect(claudeBranch?.kind).toBe("provider");
  const families = claudeBranch && claudeBranch.kind !== "model" ? claudeBranch.children : [];
  expect(families.map((node) => node.label)).toEqual(["Fable", "Opus", "Sonnet"]);
  const [, opus] = families;
  expect(opus && opus.kind !== "model" ? opus.children.map((node) => node.label) : []).toEqual([
    "Opus 5.5",
    "Opus 5",
  ]);
});

it("keeps a provider level even when only one provider is connected", () => {
  const tree = modelMenuTree(MODELS.filter((model) => model.provider === "AnthropicClaudeCode"));
  expect(tree.map((node) => node.label)).toEqual(["Claude", "Fixtures"]);
});

it("nests families as submenus and names the selected model on the branches holding it", () => {
  const onSelectModel = jest.fn();
  const items = modelMenuItems({ models: MODELS, selected: MODELS[2], onSelectModel });
  const [claudeItem, gptItem, fixturesItem] = items;
  expect(claudeItem).toMatchObject({ icon: "brand-claude", subtitle: "Opus 5.5" });
  expect(gptItem).toMatchObject({ icon: "brand-openai", subtitle: undefined });
  expect(fixturesItem).toMatchObject({ icon: "flask-conical", subtitle: undefined });
  const opusSection = claudeItem?.submenu?.[1];
  expect(opusSection).toMatchObject({ label: "Opus", icon: undefined, subtitle: "Opus 5.5" });
  expect(opusSection?.inline).toBeUndefined();
  expect(claudeItem?.submenu?.[0]?.subtitle).toBeUndefined();
  expect(opusSection?.submenu?.[0]).toMatchObject({
    label: "Opus 5.5",
    icon: "brand-claude",
    checked: true,
  });
  opusSection?.submenu?.[1]?.onPress?.();
  expect(onSelectModel).toHaveBeenCalledWith(MODELS[1]);
});

it("reverses every level for menus that open upward from the composer", () => {
  const items = reverseForBottomAnchor([
    { label: "A", submenu: [{ label: "A1" }, { label: "A2" }] },
    { label: "B" },
  ]);
  expect(items.map((item) => item.label)).toEqual(["B", "A"]);
  expect(items[1]?.submenu?.map((item) => item.label)).toEqual(["A2", "A1"]);
});

it("resolves a stored model id to its dated catalogue entry", () => {
  const dated = claude("claude-opus-4-5-20251101", "Claude Opus 4.5", "2025-11-01");
  expect(resolveSelectedModel([...MODELS, dated], "claude-opus-4-5")).toBe(dated);
  expect(resolveSelectedModel(MODELS, "claude-opus-5")).toBe(MODELS[1]);
  expect(resolveSelectedModel(MODELS, undefined)).toBeUndefined();
});

import type { ModelDetails } from "@reintersect/effect/schema";
import { describe, expect, it } from "vitest";
import {
  DEV_MODEL_GROUP_KEY,
  DEV_MODEL_GROUP_LABEL,
  modelMenuGroups,
} from "$lib/components/agents/composer/modelMenuGroups";

const FIXTURE_IDS = [
  "fixture:echo",
  "fixture:kitchen-sink",
  "fixture:slow",
  "fixture:flaky",
  "fixture:error",
  "fixture:question",
  "fixture:execute-run",
];

const model = (id: string, provider: ModelDetails["provider"]): ModelDetails => ({
  id,
  provider,
  displayName: id,
});

const fixtureModels = FIXTURE_IDS.map((id) => model(id, "AnthropicClaudeCode"));
const claudeModel = model("claude-opus-4", "AnthropicClaudeCode");
const codexModel = model("gpt-5-codex", "OpenAICodex");

describe("modelMenuGroups", () => {
  it("collects every fixture into one Dev group in input order", () => {
    const groups = modelMenuGroups(fixtureModels);

    expect(groups).toHaveLength(1);
    expect(groups[0]?.key).toBe(DEV_MODEL_GROUP_KEY);
    expect(groups[0]?.label).toBe(DEV_MODEL_GROUP_LABEL);
    expect(groups[0]?.models.map((entry) => entry.id)).toEqual(FIXTURE_IDS);
  });

  it("labels each real provider group with its display name", () => {
    const groups = modelMenuGroups([claudeModel, codexModel]);

    expect(groups.map((group) => group.label)).toEqual(["Claude Code", "OpenAI Codex"]);
    expect(groups.map((group) => group.key)).toEqual(["AnthropicClaudeCode", "OpenAICodex"]);
    expect(groups.map((group) => group.models.map((entry) => entry.id))).toEqual([
      ["claude-opus-4"],
      ["gpt-5-codex"],
    ]);
  });

  it("appends the Dev group after the provider groups", () => {
    const groups = modelMenuGroups([claudeModel, ...fixtureModels, codexModel]);

    expect(groups.map((group) => group.label)).toEqual(["Claude Code", "OpenAI Codex", "Dev"]);
  });

  it("returns one group when every real model shares a provider and no fixtures exist", () => {
    const groups = modelMenuGroups([claudeModel, model("claude-sonnet-4", "AnthropicClaudeCode")]);

    expect(groups.map((group) => group.label)).toEqual(["Claude Code"]);
    expect(groups[0]?.models).toHaveLength(2);
  });

  it("returns no groups for no models", () => {
    expect(modelMenuGroups([])).toEqual([]);
  });
});

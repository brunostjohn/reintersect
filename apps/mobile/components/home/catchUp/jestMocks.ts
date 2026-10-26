/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

const ROOT = "../../../../..";

export const homeEffectSchemaMock = () => ({
  ...jest.requireActual("@/components/chat/model/jestMocks").effectSchemaMock(),
  ...jest.requireActual(`${ROOT}/packages/effect/src/schema/activity`),
  ...jest.requireActual(`${ROOT}/packages/effect/src/schema/activityBrief`),
  ...jest.requireActual(`${ROOT}/packages/effect/src/schema/activityLinkPath`),
  HARNESS_MODEL_PROVIDER: { claudeCode: "AnthropicClaudeCode", codex: "OpenAICodex" },
});

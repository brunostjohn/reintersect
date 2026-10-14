import type { ModelDetails } from "#schema/modelDetails";
import { Array, Config, Effect } from "effect";

export const FIXTURE_MODEL_PREFIX = "fixture:";

export const isFixtureModelId = (modelId: string) => modelId.startsWith(FIXTURE_MODEL_PREFIX);

const FIXTURE_FLAG = Config.boolean("AGENT_FIXTURE_MODELS").pipe(Config.withDefault(false));
const APP_STAGE = Config.string("APP_STAGE").pipe(Config.withDefault(""));
const IN_PLAYWRIGHT = Config.boolean("IN_PLAYWRIGHT").pipe(Config.withDefault(false));

export const agentFixtureModelsEnabled = Effect.gen(function* () {
  const enabled = yield* FIXTURE_FLAG;

  if (!enabled) return false;

  const stage = yield* APP_STAGE;
  const inPlaywright = yield* IN_PLAYWRIGHT;

  return stage === "local-dev" || inPlaywright;
}).pipe(Effect.orDie);

const FIXTURE_EFFORTS = ["low", "medium", "high"] as const;

export const FIXTURE_MODEL_DETAILS: readonly ModelDetails[] = [
  {
    provider: "AnthropicClaudeCode",
    id: "fixture:echo",
    displayName: "Fixture: Echo",
    description: "Streams reasoning, then echoes your prompt through the real pipeline.",
    reasoningEfforts: FIXTURE_EFFORTS,
  },
  {
    provider: "AnthropicClaudeCode",
    id: "fixture:kitchen-sink",
    displayName: "Fixture: Kitchen sink",
    description: "Streams reasoning and a long markdown answer.",
    reasoningEfforts: FIXTURE_EFFORTS,
  },
  {
    provider: "AnthropicClaudeCode",
    id: "fixture:slow",
    displayName: "Fixture: Slow stream",
    description: "Streams slowly for a long time, for stop and resume testing.",
    reasoningEfforts: FIXTURE_EFFORTS,
  },
  {
    provider: "AnthropicClaudeCode",
    id: "fixture:claude-thinking",
    displayName: "Fixture: Claude thinking",
    description:
      "Streams four long prose thinking blocks the way summarized Claude thinking arrives.",
    reasoningEfforts: FIXTURE_EFFORTS,
  },
  {
    provider: "AnthropicClaudeCode",
    id: "fixture:codex-summary",
    displayName: "Fixture: Codex summary",
    description: "Waits, then streams headed summary parts the way Codex reasoning arrives.",
    reasoningEfforts: FIXTURE_EFFORTS,
  },
  {
    provider: "AnthropicClaudeCode",
    id: "fixture:flaky",
    displayName: "Fixture: Flaky",
    description: "Alternates between an overload failure and a recovery, so retry flows land.",
    reasoningEfforts: FIXTURE_EFFORTS,
  },
  {
    provider: "AnthropicClaudeCode",
    id: "fixture:error",
    displayName: "Fixture: Always fails",
    description: "Every generation fails with an overload and ends in a failed error card.",
    reasoningEfforts: FIXTURE_EFFORTS,
  },
  {
    provider: "AnthropicClaudeCode",
    id: "fixture:question",
    displayName: "Fixture: Question",
    description: "Asks one multi-choice question, then pauses until you answer.",
    reasoningEfforts: FIXTURE_EFFORTS,
  },
  {
    provider: "OpenAICodex",
    id: "fixture:codex",
    displayName: "Fixture: Codex agent",
    description: "Runs scripted Codex turns, chosen by keywords in your message.",
    reasoningEfforts: FIXTURE_EFFORTS,
  },
  {
    provider: "AnthropicClaudeCode",
    id: "fixture:execute-run",
    displayName: "Fixture: Execute run",
    description:
      "Reports progress, then replies. Closes with TaskComplete when the run offers that tool.",
    reasoningEfforts: FIXTURE_EFFORTS,
  },
  {
    provider: "AnthropicClaudeCode",
    id: "fixture:circle-reply",
    displayName: "Fixture: Circle reply",
    description:
      "Calls one read tool, then answers with Reply and quotes the request. For @Reintersect in a circle or a direct conversation.",
    reasoningEfforts: FIXTURE_EFFORTS,
  },
  {
    provider: "AnthropicClaudeCode",
    id: "fixture:long-coding-turn",
    displayName: "Fixture: Long coding turn",
    description:
      "Streams forty headed thinking steps, each ending in a real tool call, then a long markdown answer.",
    reasoningEfforts: FIXTURE_EFFORTS,
  },
];

export const isListedFixtureModel = (modelId: string) =>
  Array.some(FIXTURE_MODEL_DETAILS, (model) => model.id === modelId);

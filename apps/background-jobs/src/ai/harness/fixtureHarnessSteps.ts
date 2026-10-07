import type { HarnessV1RequestTransformation, HarnessV1StreamPart } from "@ai-sdk/harness";
import type { ToolSet } from "ai";
import { Array, Data, Duration, type Option } from "effect";

export type FixtureStep = Data.TaggedEnum<{
  Emit: { readonly part: HarnessV1StreamPart };
  Text: { readonly id: string; readonly text: string };
  Pause: { readonly duration: Duration.Duration };
  AwaitSteer: { readonly timeout: Duration.Duration };
  AwaitAnswer: { readonly toolCallId: string; readonly toolName: string };
  Fail: { readonly error: string };
}>;

export const FixtureStep = Data.taggedEnum<FixtureStep>();

export type FixtureScenario =
  | "echo"
  | "tools"
  | "webSearch"
  | "plan"
  | "question"
  | "subagent"
  | "monitor"
  | "background"
  | "compaction"
  | "failure"
  | "long";

export interface FixtureScriptContext {
  readonly turn: number;
  readonly nativeSessionId: string;
  readonly model: string | undefined;
  readonly promptText: string;
}

export type FixtureScript = (context: FixtureScriptContext) => ReadonlyArray<FixtureStep>;

export type FixtureScripts = { readonly echo: FixtureScript } & Partial<
  Readonly<Record<FixtureScenario, FixtureScript>>
>;

export interface FixtureCredentialRuleOptions {
  readonly accessToken: string;
  readonly headers: Readonly<Record<string, string>>;
}

export interface FixtureProfile {
  readonly harnessId: string;
  readonly builtinTools: ToolSet;
  readonly supportsBuiltinToolApprovals: boolean;
  readonly scripts: FixtureScripts;
  readonly credentialRule: (
    options: FixtureCredentialRuleOptions,
  ) => HarnessV1RequestTransformation;
  readonly resumeData: (nativeSessionId: string) => Readonly<Record<string, string>>;
  readonly compaction: Option.Option<HarnessV1StreamPart>;
}

export type FixtureToolResult = Extract<HarnessV1StreamPart, { type: "tool-result" }>["result"];

type Usage = Extract<HarnessV1StreamPart, { type: "finish-step" }>["usage"];

export const FIXTURE_PART_DELAY = Duration.millis(20);

export const FIXTURE_ACTIVITY_PAUSE = Duration.seconds(5);

export const FIXTURE_LONG_STEP = Duration.minutes(3);

export const FIXTURE_CREDENTIAL_PLACEHOLDER = "aisdkh_fixture_placeholder";

export const FIXTURE_ANSWER_RECEIVED = "The member answered.";

export const bearerPlaceholderMatch = [
  {
    key: { exact: "Authorization" },
    value: { exact: `Bearer ${FIXTURE_CREDENTIAL_PLACEHOLDER}` },
  },
];

export const fixtureUsage = (input: number, output: number) =>
  ({
    inputTokens: { total: input, noCache: 2, cacheRead: input - 2, cacheWrite: 0 },
    outputTokens: { total: output, text: output, reasoning: undefined },
  }) satisfies Usage;

export const words = (text: string) => text.split(/(?<= )/);

export const chunks = (text: string, size: number) =>
  Array.makeBy(Math.max(1, Math.ceil(text.length / size)), (index) =>
    text.slice(index * size, (index + 1) * size),
  );

export const emit = (part: HarnessV1StreamPart) => FixtureStep.Emit({ part });

export const reasoning = (id: string, text: string) => [
  emit({ type: "reasoning-start", id }),
  ...Array.map(words(text), (delta) => emit({ type: "reasoning-delta", id, delta })),
  emit({ type: "reasoning-end", id }),
];

export const textParts = (id: string, text: string) =>
  [
    { type: "text-start", id },
    ...Array.map(words(text), (delta) => ({ type: "text-delta" as const, id, delta })),
    { type: "text-end", id },
  ] satisfies ReadonlyArray<HarnessV1StreamPart>;

export const streamStart = ({ model }: FixtureScriptContext) =>
  emit({ type: "stream-start", modelId: model });

export const echoReply = (promptText: string) =>
  `You said:\n\n> ${promptText.trim().split("\n").join("\n> ")}`;

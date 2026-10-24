import type { ModelMessage, PrepareStepFunction, StopCondition, ToolSet } from "ai";
import type { GenerationObservability } from "#ai/generationObservability";
import type {
  CircleAgentLoopLabel,
  CircleAgentLoopProgress,
  RunCircleAgentLoopOptions,
} from "./loopTypes";
import { ModelProvider } from "@reintersect/database";
import { honoursRequiredToolChoice, streamText } from "@reintersect/effect/ai";
import { UserModelCredentials } from "@reintersect/effect/services";
import { isStepCount } from "ai";
import { Array, Effect, HashSet, Match, Option, Ref, Schema, Stream } from "effect";
import { routeAgentInstructions } from "#ai/agentInstructions";
import { failOnProviderErrorParts } from "#ai/agentStream";
import { agentTelemetryIntegrations } from "#ai/agentTelemetry";
import { createFixtureAdapter } from "#ai/fixtureModel";
import { subscriptionAdapter } from "#ai/subscription/adapter";
import { CIRCLE_AGENT_ANSWER_FROM_STEP, CIRCLE_AGENT_MAX_STEPS } from "./bounds";
import { routeAcceptsImages } from "./model";
import { CIRCLE_AGENT_PROMPT_VERSION } from "./prompt";

const CIRCLE_AGENT_LOOP_LABEL = {
  spanName: "circle_agent_turn",
  feature: "circle-agent",
  prompt: { name: "circle-agent", version: CIRCLE_AGENT_PROMPT_VERSION },
} satisfies CircleAgentLoopLabel;

const loopObservability = ({ spanName, feature, prompt }: CircleAgentLoopLabel) =>
  ({
    spanName,
    prompt,
    properties: { feature, max_steps: CIRCLE_AGENT_MAX_STEPS },
  }) satisfies GenerationObservability;

const CODEX_LOOP_PROVIDER_OPTIONS = { openai: { strictJsonSchema: false, store: false } };

const NUDGE_LEAD = "Finish by calling one of your tools now.";

const NUDGE_HINTS = [
  ["Reply", "If you meant to answer, call Reply with that answer."],
  ["StayQuiet", "If this isn't for you, call StayQuiet."],
] as const;

const isRecordedOutcome = Schema.is(Schema.Struct({ recorded: Schema.Literal(true) }));

interface ToolResultLike {
  readonly toolName: string;
  readonly output: unknown;
}

const recordsOutcome =
  (stopTools: HashSet.HashSet<string>) =>
  ({ toolName, output }: ToolResultLike) =>
    HashSet.has(stopTools, toolName) && isRecordedOutcome(output);

const outcomeRecorded =
  (stopTools: HashSet.HashSet<string>): StopCondition<ToolSet> =>
  ({ steps }) =>
    Array.some(steps, ({ toolResults }) => Array.some(toolResults, recordsOutcome(stopTools)));

const userContent = ({ route, message, images }: RunCircleAgentLoopOptions) => [
  { type: "text" as const, text: message },
  ...(routeAcceptsImages(route)
    ? Array.map(images, ({ image, mediaType }) => ({
        type: "file" as const,
        data: image,
        mediaType,
      }))
    : []),
];

const nudgeMessage = (stopToolNames: ReadonlyArray<string>) =>
  ({
    role: "user",
    content: Array.join(
      [
        NUDGE_LEAD,
        ...Array.filterMap(NUDGE_HINTS, ([name, hint]) =>
          Option.liftPredicate(hint, () => Array.contains(stopToolNames, name)),
        ),
      ],
      " ",
    ),
  }) satisfies ModelMessage;

export const endedWithoutTool = ({ stopCalled, stepToolCalls }: CircleAgentLoopProgress) =>
  !stopCalled && stepToolCalls === 0;

const needsNudge = (progress: CircleAgentLoopProgress) =>
  endedWithoutTool(progress) && progress.steps < CIRCLE_AGENT_MAX_STEPS;

interface LoopPass {
  readonly messages: ReadonlyArray<ModelMessage>;
  readonly maxSteps: number;
  readonly activeTools?: ReadonlyArray<string>;
  readonly prepareStep?: PrepareStepFunction<ToolSet>;
}

interface StreamCircleAgentLoopOptions extends RunCircleAgentLoopOptions {
  readonly progress: Ref.Ref<CircleAgentLoopProgress>;
}

export const streamCircleAgentLoop = Effect.fn("circleAgent.loop.stream")(function* (
  options: StreamCircleAgentLoopOptions,
) {
  const { route, instructions, tools, stopToolNames, progress } = options;
  const routed = routeAgentInstructions(route.modelProvider, instructions);
  const stopTools = HashSet.fromIterable(stopToolNames);
  const observability = loopObservability(options.label ?? CIRCLE_AGENT_LOOP_LABEL);
  const opening = { role: "user", content: userContent(options) } satisfies ModelMessage;
  const requiredHonoured = honoursRequiredToolChoice({
    modelProvider: route.modelProvider,
    modelId: route.model.id,
  });

  const fixtureModels = yield* UserModelCredentials.agentFixtureModelsEnabled;

  const settings = yield* Effect.if(
    fixtureModels && UserModelCredentials.isFixtureModelId(route.model.id),
    {
      onTrue: () =>
        Effect.succeed({
          model: createFixtureAdapter()(route.model.id),
          providerOptions: undefined,
        }),
      onFalse: () =>
        subscriptionAdapter({
          instructions: routed.codexAdapter,
          model: route.model,
          modelProvider: route.modelProvider,
          reasoningEffort: route.reasoningEffort,
          owner: route.owner,
          accountId: route.accountId,
        }),
    },
  );
  const integrations = yield* agentTelemetryIntegrations({
    ...observability,
    modelProvider: route.modelProvider,
    modelParameters: { reasoning_effort: route.reasoningEffort },
  });

  const pass = Effect.fn("circleAgent.loop.pass")(function* ({
    messages,
    maxSteps,
    activeTools,
    prepareStep,
  }: LoopPass) {
    const { fullStream, responseMessages } = yield* streamText({
      ...settings,
      instructions: routed.stream,
      messages: [...messages],
      maxRetries: 0,
      providerOptions:
        route.modelProvider === ModelProvider.OpenAICodex
          ? { ...settings.providerOptions, ...CODEX_LOOP_PROVIDER_OPTIONS }
          : settings.providerOptions,
      tools,
      toolChoice: requiredHonoured ? "required" : "auto",
      toolOrder: [],
      activeTools,
      prepareStep,
      stopWhen: [outcomeRecorded(stopTools), isStepCount(maxSteps)],
      telemetry: {
        isEnabled: true,
        functionId: observability.spanName,
        recordInputs: false,
        recordOutputs: false,
        integrations,
      },
    });

    yield* Stream.runForEach(failOnProviderErrorParts(fullStream), (part) =>
      Match.value(part).pipe(
        Match.when({ type: "start-step" }, () =>
          Ref.update(progress, (current) => ({ ...current, stepToolCalls: 0 })),
        ),
        Match.when({ type: "finish-step" }, () =>
          Ref.update(progress, (current) => ({ ...current, steps: current.steps + 1 })),
        ),
        Match.when({ type: "tool-call" }, () =>
          Ref.update(progress, (current) => ({
            ...current,
            toolCalls: current.toolCalls + 1,
            stepToolCalls: current.stepToolCalls + 1,
          })),
        ),
        Match.when({ type: "tool-result" }, (result) =>
          Ref.update(progress, (current) => ({
            ...current,
            stopCalled: current.stopCalled || recordsOutcome(stopTools)(result),
          })),
        ),
        Match.orElse(() => Effect.void),
      ),
    );

    return yield* responseMessages;
  });

  const responses = yield* pass({
    messages: [opening],
    maxSteps: CIRCLE_AGENT_MAX_STEPS,
    prepareStep: ({ stepNumber }) =>
      stepNumber >= CIRCLE_AGENT_ANSWER_FROM_STEP ? { activeTools: [...stopToolNames] } : {},
  });
  const first = yield* Ref.get(progress);

  const nudge = Effect.gen(function* () {
    yield* Ref.update(progress, (current) => ({ ...current, nudged: true }));

    yield* pass({
      messages: [opening, ...responses, nudgeMessage(stopToolNames)],
      maxSteps: CIRCLE_AGENT_MAX_STEPS - first.steps,
      activeTools: stopToolNames,
    });
  });

  yield* Effect.when(nudge, () => needsNudge(first));
});

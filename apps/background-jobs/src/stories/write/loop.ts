import type { ToolSet } from "ai";
import type { StoryWriteRefreshCause } from "#stories/jobs/types";
import type {
  StoryEvidenceRegistry,
  StoryPassBuilt,
  StoryWriterLoop,
  StoryWriterRun,
} from "#stories/write/loopTypes";
import type { StoryWriterPromptOptions } from "#stories/write/prompt";
import type { StoryPass } from "#stories/write/types";
import { Array, Duration, Effect, Either, Option, Record, Ref } from "effect";
import { withAiPrivacyWhen } from "#ai/discordPrivacy";
import { resolveSensitiveValues } from "#ai/sensitiveValues";
import { addCostUsd } from "#stories/model/cost";
import { loadStoryTaskRoute, storyRouteModel } from "#stories/model/routes";
import { failedOutcome } from "#stories/task/judge";
import { refreshCauseApplies } from "#stories/voice/relabelPrompt";
import { buildPassContext } from "#stories/write/context";
import { evidenceContent, hasDiscordContent } from "#stories/write/discordContent";
import { nothingNew, passFreshness, skippedPassResult } from "#stories/write/idle";
import { runCost, runRoutes, runSteps } from "#stories/write/loopRoute";
import { StoryWriterOutcome } from "#stories/write/loopTypes";
import { prefetchStoryMemories } from "#stories/write/memory";
import { STORY_WRITER_PROMPT_VERSION, storyWriterPrompt } from "#stories/write/prompt";
import { makeStoryEvidenceRegistry } from "#stories/write/registry";
import { buildStoryReadTools } from "#stories/write/toolkit";
import { evidenceNeedsPrivacy, loadStoryWriterAccess } from "#stories/write/writerAccess";

export interface RunWriterLoopOptions {
  readonly organizationId: string;
  readonly built: StoryPassBuilt;
  readonly registry: StoryEvidenceRegistry;
  readonly readTools: ToolSet;
  readonly privacy: boolean;
  readonly privateReads: Ref.Ref<boolean>;
  readonly refreshCause?: StoryWriteRefreshCause;
}

export const runWriterLoop = Effect.fn("stories.write.loop")(function* ({
  organizationId,
  built,
  registry,
  readTools,
  privacy,
  privateReads,
  refreshCause,
}: RunWriterLoopOptions) {
  const route = yield* loadStoryTaskRoute("write");

  const ctx = { ...built.ctx, evidence: yield* registry.evidence };
  const promptOptions: StoryWriterPromptOptions = {
    ...built,
    ctx,
    tools: Record.size(readTools) > 0,
    refreshCause,
  };
  const loop: StoryWriterLoop = {
    organizationId,
    ctx,
    registry,
    readTools,
    privacy,
    privateReads,
    prompt: storyWriterPrompt(promptOptions),
  };

  yield* Effect.annotateCurrentSpan({
    "story.id": ctx.storyId,
    "stories.write.pass": ctx.pass._tag,
    "stories.write.read_tools": promptOptions.tools,
    "stories.write.privacy": privacy,
  });

  const [elapsed, { primary, fallback }] = yield* Effect.timed(
    runRoutes({ route, loop }).pipe(withAiPrivacyWhen(privacy)),
  );

  const runs = [primary, ...Option.toArray(fallback)];
  const last = Option.getOrElse(fallback, () => primary);
  const steps = Array.flatMap(runs, runSteps);

  return {
    outcome: Either.match(last.attempt, {
      onLeft: (error) => StoryWriterOutcome.Failed({ reason: failedOutcome(error) }),
      onRight: ({ outcome }) =>
        Option.getOrElse(outcome, () => StoryWriterOutcome.Failed({ reason: "noOutcome" })),
    }),
    ctx: { ...ctx, evidence: yield* registry.evidence },
    costUsd: Option.getOrNull(
      Array.reduce(runs, Option.none<number>(), (total, run) => addCostUsd(total, runCost(run))),
    ),
    latencyMs: Duration.toMillis(elapsed),
    steps: steps.length,
    toolCalls: Array.reduce(steps, 0, (total, { toolCalls }) => total + toolCalls.length),
    repaired: Either.match(last.attempt, {
      onLeft: () => false,
      onRight: ({ repaired }) => repaired,
    }),
    model: storyRouteModel(last.route),
    promptVersion: STORY_WRITER_PROMPT_VERSION,
    taskLogId: Option.some(last.taskLogId),
  } satisfies StoryWriterRun;
});

export interface RunWriterPassOptions {
  readonly organizationId: string;
  readonly storyId: string;
  readonly pass: StoryPass;
  readonly refreshCause: Option.Option<StoryWriteRefreshCause>;
}

export const runWriterPass = Effect.fn("stories.write.runPass")(function* ({
  organizationId,
  storyId,
  pass,
  refreshCause,
}: RunWriterPassOptions) {
  const built = yield* buildPassContext({ organizationId, storyId, pass });
  const cause = Option.filter(refreshCause, (each) => refreshCauseApplies(each, built.ctx));
  const idle = Option.filter(
    yield* passFreshness(built),
    (freshness) => Option.isNone(cause) && nothingNew(freshness),
  );

  if (Option.isSome(idle)) {
    yield* Effect.logDebug("Skipped a story writer pass with nothing new", {
      storyId,
      pass: pass._tag,
      ...idle.value,
    });

    return skippedPassResult(built.ctx);
  }

  const access = yield* loadStoryWriterAccess({ organizationId, storyId, pass });
  const registry = yield* makeStoryEvidenceRegistry(built.ctx.evidence);
  const privateReads = yield* Ref.make(false);

  const readRegistry: StoryEvidenceRegistry = {
    register: (draft) =>
      Effect.zipLeft(
        registry.register(draft),
        Effect.when(Ref.set(privateReads, true), () => evidenceNeedsPrivacy([draft])),
      ),
    evidence: registry.evidence,
  };
  const readTools = yield* Option.match(
    Option.all({ reader: access.reader, scopes: access.memoryScopes }),
    {
      onNone: () => Effect.succeed<ToolSet>({}),
      onSome: ({ reader, scopes }) =>
        Effect.gen(function* () {
          const sensitiveValues = yield* resolveSensitiveValues({
            personalAvailable: false,
            user: reader,
          });

          const memories = yield* prefetchStoryMemories({
            ctx: built.ctx,
            reader,
            scopes,
            sensitiveValues,
          });

          yield* Effect.forEach(memories, registry.register, { discard: true });

          return yield* buildStoryReadTools({
            organizationId,
            storyId,
            reader,
            memoryScopes: [...scopes.own, ...scopes.public],
            sensitiveValues,
            scope: { covered: built.ctx.covered, registry: readRegistry },
            privateReads,
          });
        }),
    },
  );

  const evidence = yield* registry.evidence;
  const privacy = yield* Effect.if(access.privacy || evidenceNeedsPrivacy(evidence.values()), {
    onTrue: () => Effect.succeed(true),
    onFalse: () => hasDiscordContent(evidenceContent(evidence.values())),
  });

  return yield* runWriterLoop({
    organizationId,
    built,
    registry,
    readTools,
    privacy,
    privateReads,
    refreshCause: Option.getOrUndefined(cause),
  });
});

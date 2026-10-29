import type { ToolSet } from "ai";
import type { StoryEvidenceRegistry } from "#stories/write/loopTypes";
import type { StoryPass, StoryPassContext } from "#stories/write/types";
import { Context, Duration, Effect, Layer, Option, Record, type Ref } from "effect";
import { resolveSensitiveValues } from "#ai/sensitiveValues";
import { prefetchStoryMemories } from "#stories/write/memory";
import { buildStoryReadTools } from "#stories/write/toolkit";
import { loadStoryWriterAccess } from "#stories/write/writerAccess";

export const STORY_INTERACTIVE_MEMORY_BUDGET = Duration.millis(1500);

export interface PrepareReadsOptions {
  readonly organizationId: string;
  readonly storyId: string;
  readonly pass: StoryPass;
  readonly ctx: StoryPassContext;
  readonly instruction: string;
  readonly registry: StoryEvidenceRegistry;
  readonly privateReads: Ref.Ref<boolean>;
}

const prepareReads = Effect.fn("stories.interactive.prepareReads")(function* ({
  organizationId,
  storyId,
  pass,
  ctx,
  instruction,
  registry,
  privateReads,
}: PrepareReadsOptions) {
  const access = yield* loadStoryWriterAccess({ organizationId, storyId, pass });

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
            ctx: { ...ctx, title: { ...ctx.title, title: `${ctx.title.title} ${instruction}` } },
            reader,
            scopes,
            sensitiveValues,
          }).pipe(
            Effect.timeoutOption(STORY_INTERACTIVE_MEMORY_BUDGET),
            Effect.map(Option.getOrElse(() => [])),
          );

          yield* Effect.forEach(memories, registry.register, { discard: true });

          return yield* buildStoryReadTools({
            organizationId,
            storyId,
            reader,
            memoryScopes: [...scopes.own, ...scopes.public],
            sensitiveValues,
            scope: { covered: ctx.covered, registry },
            privateReads,
          });
        }),
    },
  );

  yield* Effect.annotateCurrentSpan({
    "stories.interactive.read_tools": Record.size(readTools),
    "stories.interactive.privacy": access.privacy,
  });

  return { readTools, privacy: access.privacy };
});

type PreparedReads = Effect.Effect.Success<ReturnType<typeof prepareReads>>;

type PrepareReadsError = Effect.Effect.Error<ReturnType<typeof prepareReads>>;

type PrepareReadsServices = Effect.Effect.Context<ReturnType<typeof prepareReads>>;

export class StoryInteractiveReads extends Context.Tag(
  "@reintersect/background-jobs/stories/StoryInteractiveReads",
)<
  StoryInteractiveReads,
  {
    readonly prepare: (
      options: PrepareReadsOptions,
    ) => Effect.Effect<PreparedReads, PrepareReadsError>;
  }
>() {}

export const StoryInteractiveReadsLive = Layer.effect(
  StoryInteractiveReads,
  Effect.map(Effect.context<PrepareReadsServices>(), (services) => ({
    prepare: (options: PrepareReadsOptions) => prepareReads(options).pipe(Effect.provide(services)),
  })),
);

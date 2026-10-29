import type { StoryOp } from "#stories/write/contract";
import type { StoryPassContext } from "#stories/write/types";
import type { DistillStory, HistoryEra } from "./types.ts";
import { Array, Effect, Option } from "effect";
import { runStoryTask } from "#stories/task/run";
import { evidenceContent, hasDiscordContent } from "#stories/write/discordContent";
import { STORY_WRITER_SKIPPED_MODEL } from "#stories/write/idle";
import { evidenceNeedsPrivacy, storyWriterAccess } from "#stories/write/writerAccess";
import { eraProblems } from "./eraChecks.ts";
import { eraFoldOps } from "./eras.ts";
import { STORY_DISTILL_PROMPT_VERSION, STORY_HISTORY_ERAS_INSTRUCTIONS } from "./prompt.ts";
import { erasUser } from "./render.ts";
import { StoryHistoryErasSchema } from "./schema.ts";

export interface EraWrite {
  readonly ops: ReadonlyArray<StoryOp>;
  readonly costUsd: number | null;
  readonly latencyMs: number;
  readonly repaired: boolean;
  readonly model: string;
}

const NO_ERAS: EraWrite = {
  ops: [],
  costUsd: null,
  latencyMs: 0,
  repaired: false,
  model: STORY_WRITER_SKIPPED_MODEL,
};

export interface WriteErasOptions {
  readonly story: DistillStory;
  readonly ctx: StoryPassContext;
  readonly eras: ReadonlyArray<HistoryEra>;
}

const erasPrivacy = ({ story, ctx, eras }: WriteErasOptions) => {
  const { privacy } = storyWriterAccess({
    organizationId: story.organizationId,
    audience: story.audience,
    pass: ctx.pass,
    circleSealed: false,
  });
  const cited = Array.filterMap(Array.dedupe(Array.flatMap(eras, ({ cites }) => cites)), (key) =>
    Option.fromNullable(ctx.evidence.get(key)),
  );

  return Effect.if(privacy || evidenceNeedsPrivacy(cited), {
    onTrue: () => Effect.succeed(true),
    onFalse: () => hasDiscordContent(evidenceContent(cited)),
  });
};

export const writeEras = Effect.fn("stories.distill.eras")(function* (options: WriteErasOptions) {
  const { story, eras } = options;

  if (!Array.isNonEmptyReadonlyArray(eras)) return NO_ERAS;

  const privacy = yield* erasPrivacy(options);

  return yield* runStoryTask({
    task: "distill",
    organizationId: story.organizationId,
    storyId: story.storyId,
    schema: StoryHistoryErasSchema,
    prompt: {
      instructions: STORY_HISTORY_ERAS_INSTRUCTIONS,
      user: erasUser({ title: story.title, eras }),
    },
    problems: eraProblems(eras),
    promptVersion: STORY_DISTILL_PROMPT_VERSION,
    privacy,
  }).pipe(
    Effect.map(
      ({ value, costUsd, latencyMs, repaired, model }): EraWrite => ({
        ops: eraFoldOps(eras, value),
        costUsd,
        latencyMs,
        repaired,
        model,
      }),
    ),
    Effect.catchTag("StoryTaskFailedError", (error) =>
      error.reason === "unavailable"
        ? Effect.fail(error)
        : Effect.as(
            Effect.logWarning("Kept a story's History as it is because the era entries failed", {
              storyId: story.storyId,
              pass: options.ctx.pass._tag,
              reason: error.reason,
            }),
            { ...NO_ERAS, costUsd: error.costUsd, model: error.model },
          ),
    ),
  );
});

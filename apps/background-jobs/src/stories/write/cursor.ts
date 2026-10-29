import type { StoryWriterPassResult } from "#stories/write/loopTypes";
import type { StoryPassContext } from "#stories/write/types";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { STORY_UNGATED_KEY } from "@reintersect/effect/schema";
import { Array, DateTime, Duration, Effect } from "effect";
import { storyPassGates } from "#stories/write/simulate";
import { StoryPass } from "#stories/write/types";

export const STORY_PASS_CURSOR_LAG = Duration.seconds(30);

export const passCursorAt = ({ now }: Pick<StoryPassContext, "now">) =>
  DateTime.subtractDuration(now, STORY_PASS_CURSOR_LAG);

export interface AdvancePassCursorOptions {
  readonly storyId: string;
  readonly pass: StoryPass;
  readonly throughAt: DateTime.Utc;
}

export const passCursorKeys = (pass: StoryPass) =>
  StoryPass.$is("Audience")(pass) ? [STORY_UNGATED_KEY] : [...storyPassGates(pass)];

export const passGateKey = (pass: StoryPass) => Array.join(passCursorKeys(pass), "+");

export const advancePassCursor = Effect.fn("stories.write.advanceCursor")(function* ({
  storyId,
  pass,
  throughAt,
}: AdvancePassCursorOptions) {
  const db = yield* PrismaService;

  yield* db.$executeRaw(Prisma.sql`
    INSERT INTO "StoryPassCursor" ("storyId", "gateKey", "throughAt", "updatedAt")
    SELECT
      ${storyId},
      "cursorKeys"."gateKey",
      to_timestamp(${DateTime.toEpochMillis(throughAt)}::double precision / 1000.0) AT TIME ZONE 'UTC',
      (now() AT TIME ZONE 'UTC')
    FROM unnest(${passCursorKeys(pass)}::text[]) AS "cursorKeys"("gateKey")
    ON CONFLICT ("storyId", "gateKey") DO UPDATE SET
      "throughAt" = GREATEST("StoryPassCursor"."throughAt", EXCLUDED."throughAt"),
      "updatedAt" = EXCLUDED."updatedAt"
  `);
});

export interface SettlePassCursorOptions {
  readonly result: Pick<StoryWriterPassResult, "outcome" | "ctx">;
  readonly retrying: boolean;
}

export const settlePassCursor = ({ result: { outcome, ctx }, retrying }: SettlePassCursorOptions) =>
  advancePassCursor({ storyId: ctx.storyId, pass: ctx.pass, throughAt: passCursorAt(ctx) }).pipe(
    Effect.unless(() => retrying || outcome._tag === "Failed"),
  );

import type { StoryLabels } from "#mutations/server/stories/types";
import { createId } from "@paralleldrive/cuid2";
import { STORY_UNGATED_KEY } from "@reintersect/effect/schema";
import { ServerDbTransaction } from "@reintersect/zero/server";
import { Effect, Option } from "effect";

const INSERT_STORY_STEER_SQL = `
  INSERT INTO "StorySteer" (
    "id", "organizationId", "storyId", "kind", "memberId", "gateKey", "blockId", "anchor",
    "instruction", "beforeText", "afterText", "runId", "relatedStoryId", "sourceRef", "outcome",
    "guidanceIds", "createdAt"
  )
  VALUES (
    $1, $2, $3, $4::"StorySteerKind", $5, $6, $7, $8::jsonb, $9, $10, $11, $12, $13, $14, $15,
    ARRAY(SELECT jsonb_array_elements_text($16::jsonb)), (now() AT TIME ZONE 'UTC')
  )
`;

const INSERT_STORY_CORRECTION_SQL = `
  INSERT INTO "StoryCorrection" ("id", "organizationId", "storyId", "kind", "memberId", "payload", "createdAt")
  VALUES ($1, $2, $3, $4::"StoryCorrectionKind", $5, $6::jsonb, (now() AT TIME ZONE 'UTC'))
`;

export const recordStoryLabels = Effect.fn("stories.labels.record")(function* ({
  ctx,
  storyId,
  steer,
  correction,
}: StoryLabels) {
  const db = yield* ServerDbTransaction;

  yield* Effect.transposeMapOption(Option.fromNullable(correction), ({ kind, payload }) =>
    db.query(INSERT_STORY_CORRECTION_SQL, [
      createId(),
      ctx.orgId,
      storyId,
      kind,
      ctx.memberId,
      JSON.stringify(payload),
    ]),
  );
  yield* db.query(INSERT_STORY_STEER_SQL, [
    createId(),
    ctx.orgId,
    storyId,
    steer.kind,
    ctx.memberId,
    steer.gateKey ?? STORY_UNGATED_KEY,
    steer.blockId ?? null,
    Option.getOrNull(
      Option.map(Option.fromNullable(steer.anchor), (anchor) => JSON.stringify(anchor)),
    ),
    steer.instruction ?? null,
    steer.beforeText ?? null,
    steer.afterText ?? null,
    steer.runId ?? null,
    steer.relatedStoryId ?? null,
    steer.sourceRef ?? null,
    steer.outcome ?? null,
    JSON.stringify(steer.guidanceIds ?? []),
  ]);
});

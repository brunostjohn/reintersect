import type { Prisma } from "@reintersect/database";
import type { StoryGate } from "@reintersect/effect/schema";
import type { StoryAgentOp, StoryWriteRequest } from "@reintersect/story-doc";
import { audienceOf, personMergeGate } from "@reintersect/background-jobs/stories/access";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, HashMap, Option, Schema } from "effect";
import { StoryOwnerUnavailableError } from "#collab/types";

const STORY_AUDIENCE_SELECT = {
  id: true,
  organizationId: true,
  audienceKind: true,
  audienceTeamId: true,
  audiencePairAId: true,
  audiencePairBId: true,
  audienceAgentConversationId: true,
  audienceMemberId: true,
} satisfies Prisma.StorySelect;

type AbsorbStoryOp = Extract<StoryAgentOp, { readonly _tag: "absorbStory" }>;

type StoryAudienceRow = Prisma.StoryGetPayload<{ select: typeof STORY_AUDIENCE_SELECT }>;

export class StoryInternalWriteRefusedError extends Schema.TaggedError<StoryInternalWriteRefusedError>()(
  "StoryInternalWriteRefusedError",
  { storyId: Schema.String, reason: Schema.Literal("ungateContent", "absorbGate") },
) {}

export interface InternalWriteOptions {
  readonly storyId: string;
  readonly request: StoryWriteRequest;
}

interface AbsorbGateOptions {
  readonly source: StoryAudienceRow;
  readonly target: StoryAudienceRow;
  readonly gate: StoryGate | null;
}

const isAbsorbStory = (op: StoryAgentOp): op is AbsorbStoryOp => op._tag === "absorbStory";

const absorbGateAllowed = ({ source, target, gate }: AbsorbGateOptions) =>
  source.organizationId === target.organizationId &&
  Option.exists(Option.all([audienceOf(source), audienceOf(target)]), ([from, into]) =>
    Option.contains(personMergeGate({ source: from, target: into }), gate),
  );

export const refuseInternalOnlyOps = Effect.fn("collab.internal.refuseInternalOnlyOps")(function* ({
  storyId,
  request,
}: InternalWriteOptions) {
  const db = yield* PrismaService;

  const absorbs = Array.filter(request.ops, isAbsorbStory);

  if (Array.some(request.ops, ({ _tag }) => _tag === "ungateContent")) {
    return yield* new StoryInternalWriteRefusedError({ storyId, reason: "ungateContent" });
  }
  if (!Array.isNonEmptyReadonlyArray(absorbs)) return;

  const rows = yield* db.story
    .findMany({
      where: { id: { in: Array.dedupe([storyId, ...Array.map(absorbs, (op) => op.fromStoryId)]) } },
      select: STORY_AUDIENCE_SELECT,
    })
    .pipe(
      Effect.catchTag("PrismaConnectionError", () =>
        Effect.fail(new StoryOwnerUnavailableError({ storyId, reason: "unreachable" })),
      ),
    );
  const byId = HashMap.fromIterable(Array.map(rows, (row) => [row.id, row] as const));
  const refused = Array.some(absorbs, ({ fromStoryId, gate }) =>
    Option.exists(
      Option.all({ source: HashMap.get(byId, fromStoryId), target: HashMap.get(byId, storyId) }),
      ({ source, target }) => !absorbGateAllowed({ source, target, gate }),
    ),
  );

  yield* Effect.annotateCurrentSpan({ storyId, absorbs: absorbs.length, refused });

  if (refused) return yield* new StoryInternalWriteRefusedError({ storyId, reason: "absorbGate" });
});

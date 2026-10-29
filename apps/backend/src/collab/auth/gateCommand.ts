import type { Prisma } from "@reintersect/database";
import type { StoryGate } from "@reintersect/effect/schema";
import type { StoryReaderSignature } from "#collab/auth/access";
import type { StoryGateTarget } from "#collab/auth/gateTarget";
import type { StoryGateCommand } from "#collab/auth/rpc";
import type { OrgAndMember } from "#middleware/org/definition";
import { BackgroundJobs, refreshStoryPublicLinks } from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import { ParsedStoryGate, parseStoryGate } from "@reintersect/effect/schema";
import { AnalyticsService } from "@reintersect/effect/services";
import { Array, Effect, Either, Match } from "effect";
import { StoryAccess } from "#collab/auth/access";
import { storyGateTarget } from "#collab/auth/gateTarget";
import { narrowAnchoredRows } from "#collab/auth/narrowAnchors";
import { StoryGateRefusedError } from "#collab/auth/rpc";
import { StoryCollabSchema } from "#collab/owner/schema";
import { StoryOwnerRouter } from "#collab/ownership/router";
import { StoryOwnerUnavailableError } from "#collab/types";
import { DbError } from "#errors/index";

export const STORY_GATE_WRITE_PREFIX = "gate:";

export interface ChangeStoryGateOptions {
  readonly storyId: string;
  readonly current: OrgAndMember;
  readonly signature: StoryReaderSignature;
  readonly command: StoryGateCommand;
}

interface GateSteersOptions {
  readonly storyId: string;
  readonly current: OrgAndMember;
  readonly command: StoryGateCommand;
  readonly target: StoryGateTarget;
}

const gateKindOf = (gate: StoryGate) =>
  ParsedStoryGate.$match(parseStoryGate(gate), {
    Circle: () => "circle" as const,
    Pair: () => "pair" as const,
    AgentChat: () => "agentChat" as const,
    Member: () => "member" as const,
  });

const gateOp = (command: StoryGateCommand, target: StoryGateTarget) => {
  const content = { blockIds: target.blockIds, ranges: target.ranges, gate: command.gate };

  return Match.valueTags(command, {
    narrow: () => ({ _tag: "gateContent", ...content }) as const,
    widen: () => ({ _tag: "ungateContent", ...content }) as const,
  });
};

const recordGateSteers = Effect.fn("collab.auth.recordGateSteers")(function* ({
  storyId,
  current,
  command,
  target,
}: GateSteersOptions) {
  const db = yield* PrismaService;

  const steer = {
    organizationId: current.org.id,
    storyId,
    memberId: current.member.id,
    gateKey: command.gate,
    kind: "gateChanged",
  } satisfies Prisma.StorySteerCreateManyInput;
  const unrecorded = ({ _tag }: { readonly _tag: string }) =>
    Effect.logWarning("Couldn't record a story visibility change", { storyId, cause: _tag });

  yield* db.storySteer
    .createMany({
      data: [
        ...Array.map(target.blockIds, (blockId) => ({ ...steer, blockId })),
        ...Array.map(target.ranges, (range) => ({
          ...steer,
          blockId: range.blockId,
          anchor: { ...range },
        })),
      ],
    })
    .pipe(
      Effect.catchTags({
        PrismaConnectionError: unrecorded,
        PrismaTransactionConflictError: unrecorded,
        PrismaForeignKeyConstraintError: unrecorded,
        PrismaRelatedRecordNotFoundError: unrecorded,
        PrismaUniqueConstraintError: unrecorded,
        PrismaDbConstraintError: unrecorded,
        PrismaValueTooLongError: unrecorded,
        PrismaValueOutOfRangeError: unrecorded,
        PrismaMissingRequiredValueError: unrecorded,
        PrismaInputValidationError: unrecorded,
      }),
    );
});

export const changeStoryGate = Effect.fn("collab.auth.changeGate")(function* ({
  storyId,
  current,
  signature,
  command,
}: ChangeStoryGateOptions) {
  const access = yield* StoryAccess;
  const router = yield* StoryOwnerRouter;
  const analytics = yield* AnalyticsService;
  const schedule = yield* BackgroundJobs;
  const { schema } = yield* StoryCollabSchema;

  const session = { memberId: current.member.id, orgId: current.org.id, userId: current.user.id };
  const unavailable = () =>
    Effect.fail(new StoryOwnerUnavailableError({ storyId, reason: "unreachable" }));
  const passes = yield* Match.valueTags(command, {
    narrow: ({ gate }) => access.passesGate({ session, gate }),
    widen: ({ gate }) => Effect.succeed(Array.contains(signature.gates, gate)),
  });

  if (!passes) return yield* new StoryGateRefusedError({ storyId, reason: "gateNotPassed" });
  if (command._tag === "widen" && !command.confirmed) {
    return yield* new StoryGateRefusedError({ storyId, reason: "unconfirmed" });
  }

  const view = yield* router
    .readStory(storyId, { _tag: "ReadStory", request: { gates: signature.gates } })
    .pipe(
      Effect.catchTags({ StoryViewStaleError: unavailable, StoryLeakRefusedError: unavailable }),
    );
  const target = yield* Either.mapLeft(
    storyGateTarget({ view: schema.nodeFromJSON(view.doc), command }),
    (reason) => new StoryGateRefusedError({ storyId, reason }),
  );
  const writeId = `${STORY_GATE_WRITE_PREFIX}${current.member.id}:${command.writeId}`;

  const { results } = yield* router
    .submitWrite(storyId, {
      _tag: "SubmitWrite",
      request: {
        origin: {
          kind: "agent",
          writeId,
          passGate: null,
          revisionId: null,
          steerId: null,
          requestedByMemberId: current.member.id,
        },
        ops: [gateOp(command, target)],
        durability: "persisted",
      },
    })
    .pipe(
      Effect.catchTags({ StoryViewStaleError: unavailable, StoryLeakRefusedError: unavailable }),
    );
  const violated = Array.some(
    results,
    (result) => result._tag === "rejected" && result.reason === "gateViolation",
  );
  const applied = Array.every(results, (result) => result._tag === "applied");

  yield* Effect.annotateCurrentSpan({ storyId, change: command._tag, applied, violated });

  if (violated) return yield* new StoryGateRefusedError({ storyId, reason: "gateViolation" });
  if (!applied) return { applied };

  yield* narrowAnchoredRows({
    organizationId: current.org.id,
    storyId,
    blockIds: target.touchedBlockIds,
    gate: command.gate,
  }).pipe(Effect.when(() => command._tag === "narrow"));
  yield* refreshStoryPublicLinks({
    organizationId: current.org.id,
    storyId,
    readUngated: router.readStory(storyId, { _tag: "ReadStory", request: { gates: [] } }),
  }).pipe(
    Effect.when(() => command._tag === "narrow"),
    Effect.catchTag("StoryPublicLinksRefreshError", () =>
      Effect.logError("Couldn't narrow or stop a shared story's public link", { storyId }),
    ),
  );
  yield* recordGateSteers({ storyId, current, command, target });
  yield* schedule("narrow-story-blocks", {
    payload: {
      organizationId: current.org.id,
      storyId,
      blockIds: target.touchedBlockIds,
      gate: command.gate,
    },
    idempotencyKey: writeId,
    attempts: 5,
    backoff: { type: "exponential", delay: 5000, jitter: 0.2 },
  }).pipe(
    Effect.mapError(() => new DbError({ message: "Failed to queue narrowing of story copies" })),
    Effect.when(
      () => command._tag === "narrow" && Array.isNonEmptyReadonlyArray(target.touchedBlockIds),
    ),
  );

  const outcome = analytics.sessionFromAuth(current);
  const properties = {
    story_id: storyId,
    gate_kind: gateKindOf(command.gate),
    block_count: target.blockIds.length,
    range_count: target.ranges.length,
    $insert_id: writeId,
  };

  yield* Match.valueTags(command, {
    narrow: () => outcome.capture("story_content_narrowed", properties),
    widen: () => outcome.capture("story_content_widened", properties),
  }).pipe(Effect.ignore);

  return { applied };
});

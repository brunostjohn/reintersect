import { BackgroundJobs } from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import { GenericError } from "@reintersect/effect/errors";
import { Array, Effect, Option, pipe } from "effect";
import { ensureMemberActor } from "#auth/memberActor";
import { DbError } from "#errors/index";
import { SLACK_IMPORT_JOB_ATTEMPTS, SLACK_IMPORT_JOB_BACKOFF } from "./jobOptions";

export const SLACK_CLAIM_INDEX_CHUNK_SIZE = 25;

export interface ClaimSlackImportPersonOptions {
  readonly memberId: string;
  readonly userId: string;
  readonly email: string;
}

export const claimSlackImportPerson = Effect.fn("slackImport.claimPerson")(function* ({
  memberId,
  userId,
  email,
}: ClaimSlackImportPersonOptions) {
  const db = yield* PrismaService;
  const schedule = yield* BackgroundJobs;

  const normalizedEmail = email.trim().toLowerCase();

  yield* Effect.annotateCurrentSpan({ "member.id": memberId });

  if (normalizedEmail.length === 0) return;

  const member = yield* db.member
    .findUnique({
      where: { id: memberId },
      select: { id: true, organizationId: true, createdAt: true },
    })
    .pipe(
      Effect.mapError(() => new DbError({ message: "Failed to load the joining member" })),
      Effect.map(Option.fromNullable),
    );

  if (Option.isNone(member)) return;

  const people = yield* db.slackImportPerson
    .findMany({
      where: {
        matchedMemberId: null,
        contact: { email: normalizedEmail },
        import: { organizationId: member.value.organizationId },
      },
      select: { id: true, actorId: true, importId: true, slackUserId: true },
    })
    .pipe(Effect.mapError(() => new DbError({ message: "Failed to find Slack people to claim" })));

  if (people.length === 0) return;

  const actorIds = Array.filterMap(people, ({ actorId }) => Option.fromNullable(actorId));

  const postIds = yield* db
    .$transaction(
      Effect.gen(function* () {
        yield* db.slackImportPerson.updateMany({
          where: { id: { in: Array.map(people, ({ id }) => id) }, matchedMemberId: null },
          data: { matchedMemberId: memberId, matchedUserId: userId, inviteStatus: "alreadyMember" },
        });

        if (actorIds.length === 0) return [];

        yield* ensureMemberActor(member.value);

        const posts = yield* db.teamMessageBoardPost.findMany({
          where: { authorId: { in: actorIds } },
          select: { id: true },
        });
        const comments = yield* db.teamMessageBoardPostComment.findMany({
          where: { authorId: { in: actorIds } },
          select: { postId: true },
        });

        yield* db.teamMessageBoardPost.updateMany({
          where: { authorId: { in: actorIds } },
          data: { authorId: memberId },
        });
        yield* db.teamMessageBoardPostComment.updateMany({
          where: { authorId: { in: actorIds } },
          data: { authorId: memberId },
        });

        return pipe(
          Array.map(posts, ({ id }) => id),
          Array.appendAll(Array.map(comments, ({ postId }) => postId)),
          Array.dedupe,
        );
      }),
    )
    .pipe(
      Effect.mapError(() => new DbError({ message: "Failed to claim the Slack import people" })),
    );

  yield* Effect.annotateCurrentSpan({
    "slack_import.claimed_people": people.length,
    "slack_import.claimed_posts": postIds.length,
  });

  yield* Effect.forEach(
    Array.chunksOf(postIds, SLACK_CLAIM_INDEX_CHUNK_SIZE),
    (chunk) =>
      schedule("index-slack-import-conversations", { payload: { postIds: chunk } }).pipe(
        Effect.mapError(
          () => new GenericError({ message: "Failed to schedule claimed conversation indexing" }),
        ),
      ),
    { discard: true },
  );

  const withDirectMessages = yield* Effect.filter(people, ({ importId, slackUserId }) =>
    db.slackImportDirectMessage
      .count({
        where: {
          importId,
          import: { status: { in: ["active", "completed"] } },
          OR: [{ fromSlackUserId: slackUserId }, { toSlackUserId: slackUserId }],
        },
      })
      .pipe(
        Effect.map((staged) => staged > 0),
        Effect.mapError(
          () => new DbError({ message: "Failed to find claimed Slack direct messages" }),
        ),
      ),
  );

  yield* Effect.forEach(
    withDirectMessages,
    ({ importId, slackUserId }) =>
      schedule("slack-import-materialize-dms", {
        payload: { importId, slackUserId },
        idempotencyKey: `${importId}-${slackUserId}-${memberId}`,
        attempts: SLACK_IMPORT_JOB_ATTEMPTS,
        backoff: SLACK_IMPORT_JOB_BACKOFF,
      }).pipe(
        Effect.mapError(
          () => new GenericError({ message: "Failed to schedule claimed direct messages" }),
        ),
      ),
    { discard: true },
  );
});

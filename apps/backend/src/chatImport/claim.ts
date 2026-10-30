import type { Prisma } from "@reintersect/database/generatedClient";
import { BackgroundJobs } from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import { GenericError } from "@reintersect/effect/errors";
import { Array, Clock, Duration, Effect, HashSet, Option, pipe } from "effect";
import { ensureMemberActor } from "#auth/memberActor";
import { addClaimedPeopleToCircles } from "#chatImport/claimCircles";
import { recordClaimedParticipants } from "#chatImport/claimParticipants";
import { DbError } from "#errors/index";
import { invalidateMeilisearchTokens } from "#meilisearchTokens";
import { regateJoinedCircles } from "#workspaceDomains/joinedCircles";
import { CHAT_IMPORT_JOB_ATTEMPTS, CHAT_IMPORT_JOB_BACKOFF } from "./jobOptions";

export const CHAT_IMPORT_CLAIM_INDEX_CHUNK_SIZE = 25;

const CHAT_IMPORT_CLAIM_TRANSACTION_TIMEOUT = Duration.seconds(30);

type ClaimedInviteStatus = "alreadyMember" | "joined";

export interface ClaimChatImportPeopleOptions {
  readonly memberId: string;
  readonly userId: string;
  readonly people: Prisma.ChatImportPersonWhereInput;
  readonly inviteStatus: ClaimedInviteStatus;
}

export const claimChatImportPeople = Effect.fn("chatImport.claimPeople")(function* ({
  memberId,
  userId,
  people: selector,
  inviteStatus,
}: ClaimChatImportPeopleOptions) {
  const db = yield* PrismaService;
  const schedule = yield* BackgroundJobs;

  yield* Effect.annotateCurrentSpan({ "member.id": memberId });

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

  const people = yield* db.chatImportPerson
    .findMany({
      where: {
        ...selector,
        matchedMemberId: null,
        import: { organizationId: member.value.organizationId },
      },
      select: { id: true, actorId: true, importId: true, sourceUserId: true },
    })
    .pipe(
      Effect.mapError(() => new DbError({ message: "Failed to find imported people to claim" })),
    );

  if (people.length === 0) return;

  const actorIds = Array.filterMap(people, ({ actorId }) => Option.fromNullable(actorId));

  const joinedAt = new Date(yield* Clock.currentTimeMillis);
  const { postIds, joinedTeamIds } = yield* db
    .$transaction(
      Effect.gen(function* () {
        const handedOver = yield* Array.match(actorIds, {
          onEmpty: () => Effect.succeed(Array.empty<string>()),
          onNonEmpty: () =>
            Effect.gen(function* () {
              yield* ensureMemberActor(member.value);

              const posts = yield* db.teamMessageBoardPost.updateManyAndReturn({
                where: { authorId: { in: actorIds } },
                data: { authorId: memberId },
                select: { id: true },
              });
              const comments = yield* db.teamMessageBoardPostComment.updateManyAndReturn({
                where: { authorId: { in: actorIds } },
                data: { authorId: memberId },
                select: { postId: true },
              });

              const conversationIds = pipe(
                Array.map(posts, ({ id }) => id),
                Array.appendAll(
                  Array.filterMap(comments, ({ postId }) => Option.fromNullable(postId)),
                ),
                HashSet.fromIterable,
                Array.fromIterable,
              );

              yield* recordClaimedParticipants({ memberId, postIds: conversationIds });

              return conversationIds;
            }),
        });

        yield* db.chatImportPerson.updateMany({
          where: { id: { in: Array.map(people, ({ id }) => id) }, matchedMemberId: null },
          data: { matchedMemberId: memberId, matchedUserId: userId, inviteStatus },
        });

        const joined = yield* addClaimedPeopleToCircles({ memberId, people, joinedAt });

        yield* Effect.forEach(
          Array.dedupe(Array.map(people, ({ importId }) => importId)),
          (importId) =>
            db.chatImportPerson
              .count({ where: { importId, inviteStatus: "joined" } })
              .pipe(
                Effect.flatMap((joinedCount) =>
                  db.chatImport.update({ where: { id: importId }, data: { joinedCount } }),
                ),
              ),
          { discard: true },
        ).pipe(Effect.when(() => inviteStatus === "joined"));

        return { postIds: handedOver, joinedTeamIds: joined };
      }),
      { timeout: Duration.toMillis(CHAT_IMPORT_CLAIM_TRANSACTION_TIMEOUT) },
    )
    .pipe(Effect.mapError(() => new DbError({ message: "Failed to claim the imported people" })));

  yield* Effect.annotateCurrentSpan({
    "slack_import.claimed_people": people.length,
    "slack_import.claimed_posts": postIds.length,
  });
  yield* invalidateMeilisearchTokens([memberId]).pipe(
    Effect.when(() => Array.isNonEmptyReadonlyArray(joinedTeamIds)),
  );
  yield* regateJoinedCircles({
    organizationId: member.value.organizationId,
    memberId,
    teamIds: joinedTeamIds,
  });

  yield* Effect.forEach(
    Array.chunksOf(postIds, CHAT_IMPORT_CLAIM_INDEX_CHUNK_SIZE),
    (chunk) =>
      schedule("index-chat-import-conversations", { payload: { postIds: chunk } }).pipe(
        Effect.mapError(
          () => new GenericError({ message: "Failed to schedule claimed conversation indexing" }),
        ),
      ),
    { discard: true },
  );

  const withDirectMessages = yield* Effect.filter(people, ({ importId, sourceUserId }) =>
    db.chatImportDirectMessage
      .count({
        where: {
          importId,
          import: { status: { in: ["active", "completed"] } },
          OR: [{ fromSourceUserId: sourceUserId }, { toSourceUserId: sourceUserId }],
        },
      })
      .pipe(
        Effect.map((staged) => staged > 0),
        Effect.mapError(
          () => new DbError({ message: "Failed to find claimed imported direct messages" }),
        ),
      ),
  );

  yield* Effect.forEach(
    withDirectMessages,
    ({ importId, sourceUserId }) =>
      schedule("chat-import-materialize-dms", {
        payload: { importId, sourceUserId },
        idempotencyKey: `${importId}-${sourceUserId}-${memberId}`,
        attempts: CHAT_IMPORT_JOB_ATTEMPTS,
        backoff: CHAT_IMPORT_JOB_BACKOFF,
      }).pipe(
        Effect.mapError(
          () => new GenericError({ message: "Failed to schedule claimed direct messages" }),
        ),
      ),
    { discard: true },
  );
});

export interface ClaimChatImportPersonOptions {
  readonly memberId: string;
  readonly userId: string;
  readonly email: string;
}

export const claimChatImportPerson = Effect.fn("chatImport.claimPerson")(function* ({
  memberId,
  userId,
  email,
}: ClaimChatImportPersonOptions) {
  const normalizedEmail = email.trim().toLowerCase();

  if (normalizedEmail.length === 0) return;

  yield* claimChatImportPeople({
    memberId,
    userId,
    people: { contact: { email: normalizedEmail } },
    inviteStatus: "alreadyMember",
  });
});

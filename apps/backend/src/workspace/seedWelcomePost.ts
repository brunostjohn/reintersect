import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { clampSortPath, createUlid, decodeUlidTime } from "@reintersect/database/ulid";
import { slugifyPostTitle } from "@reintersect/tiptap/utils";
import { Clock, Effect, Option } from "effect";
import { schedulePostSync } from "#meilisearchSync";
import { welcomePostContent, welcomePostTitle } from "#workspace/welcomePostTemplate";

interface SeedWelcomePostOptions {
  readonly organizationId: string;
  readonly workspaceName: string;
  readonly ownerUserId: string;
}

export const seedWelcomePost = Effect.fn("workspace.seedWelcomePost")(
  function* ({ organizationId, workspaceName, ownerUserId }: SeedWelcomePostOptions) {
    const db = yield* PrismaService;

    const owner = yield* db.member
      .findFirst({
        where: { organizationId, userId: ownerUserId },
        select: { id: true },
      })
      .pipe(Effect.andThen(Option.fromNullable));

    const general = yield* db.team
      .findFirst({
        where: { orgId: organizationId, slug: "general" },
        select: { id: true, latestActivityId: true },
      })
      .pipe(Effect.andThen(Option.fromNullable));

    const seeded = yield* db.teamMessageBoardPost.findFirst({
      where: { teamId: general.id, seeded: true },
      select: { id: true },
    });

    if (seeded !== null) return;

    const ownerTeamMember = yield* db.teamMember
      .findFirst({
        where: { teamId: general.id, memberId: owner.id },
        select: { id: true },
      })
      .pipe(Effect.andThen(Option.fromNullable));

    const title = welcomePostTitle(workspaceName);
    const content = welcomePostContent(workspaceName);
    const postSlug = yield* slugifyPostTitle(title);
    const postId = `${postSlug}-${createId().slice(0, 8)}`;
    const nowMs = yield* Clock.currentTimeMillis;
    const eventId = clampSortPath({
      candidate: createUlid(nowMs),
      lastSortPath: general.latestActivityId,
      nowMs,
    });
    const createdAt = new Date(decodeUlidTime(eventId));

    yield* db.$transaction(
      Effect.gen(function* () {
        yield* db.teamMessageBoardPost.create({
          data: {
            id: postId,
            title,
            content,
            teamId: general.id,
            authorId: owner.id,
            createdAt,
            updatedAt: createdAt,
            seeded: true,
          },
        });

        yield* db.teamMessageBoardEvent.create({
          data: {
            id: eventId,
            teamId: general.id,
            postId,
            sortPath: eventId,
            activitySortPath: eventId,
          },
        });

        yield* db.teamMessageBoardActivity.create({
          data: {
            id: eventId,
            createdAt,
            teamId: general.id,
            postId,
            actorMemberId: owner.id,
          },
        });

        yield* db.teamMessageBoardPostSubscriber.create({
          data: {
            id: createId(),
            postId,
            teamMemberId: ownerTeamMember.id,
            notificationPreference: "following",
            receiveNotifications: true,
            hasUnreadActivity: false,
          },
        });

        yield* db.team.update({
          where: { id: general.id },
          data: {
            postCount: { increment: 1 },
            eventCount: { increment: 1 },
            latestActivityId: eventId,
          },
        });
      }),
    );

    yield* schedulePostSync(postId);
  },
  (effect, { organizationId }) =>
    effect.pipe(
      Effect.catchTag("NoSuchElementException", () =>
        Effect.logWarning("Skipped the welcome post because the General circle was not ready", {
          organizationId,
        }),
      ),
      Effect.catchAllCause((cause) =>
        Effect.logWarning("Failed to seed the welcome post", { cause, organizationId }),
      ),
    ),
);

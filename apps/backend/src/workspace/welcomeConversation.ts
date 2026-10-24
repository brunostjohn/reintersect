import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { writeConversationSurface } from "@reintersect/database/circleChat/prisma";
import { adjustTeamHeadCounters } from "@reintersect/database/turnState";
import { clampSortPath, createUlid, decodeUlidTime } from "@reintersect/database/ulid";
import { slugifyPostTitle } from "@reintersect/tiptap/utils";
import { surfaceTitle } from "@reintersect/zero/mutations";
import { Clock, Effect, Option } from "effect";
import { schedulePostSync } from "#meilisearchSync";
import { welcomePostContent, welcomePostTitle } from "#workspace/welcomePostTemplate";

interface SeedWelcomeConversationOptions {
  readonly organizationId: string;
  readonly ownerUserId: string;
  readonly general: { readonly id: string; readonly latestActivityId: string | null };
  readonly workspaceName: string;
}

export const seedWelcomeConversation = Effect.fn("workspace.seedWelcomeConversation")(function* ({
  organizationId,
  ownerUserId,
  general,
  workspaceName,
}: SeedWelcomeConversationOptions) {
  const db = yield* PrismaService;

  const owner = yield* db.member
    .findFirst({
      where: { organizationId, userId: ownerUserId },
      select: { id: true },
    })
    .pipe(Effect.andThen(Option.fromNullable));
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
          counts: {
            create: { commentCount: 0, eventCount: 0, appEventCount: 0, updatedAt: createdAt },
          },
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
          actorId: owner.id,
        },
      });

      yield* db.teamMessageBoardPostSubscriber.create({
        data: {
          id: createId(),
          postId,
          teamMemberId: ownerTeamMember.id,
          notificationPreference: "following",
          hasUnreadActivity: false,
        },
      });

      yield* adjustTeamHeadCounters({
        teamId: general.id,
        postDelta: 1,
        eventDelta: 1,
        activityId: eventId,
      });

      yield* writeConversationSurface({
        postId,
        title: surfaceTitle({ title, aiGeneratedTitle: null }),
        feedEventId: Option.some(eventId),
        engaged: true,
      });
    }),
  );

  yield* schedulePostSync(postId);
});

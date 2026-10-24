import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import {
  bumpLatestStreamEntryId,
  writeConversationSurface,
} from "@reintersect/database/circleChat/prisma";
import { advanceTeamHead } from "@reintersect/database/turnState";
import {
  buildSortPath,
  clampSortPath,
  createUlid,
  decodeUlidTime,
} from "@reintersect/database/ulid";
import { CIRCLE_AGENT_ACTOR_ID, CIRCLE_AGENT_DISPLAY_NAME } from "@reintersect/effect/schema";
import { documentNode, paragraphNode } from "@reintersect/tiptap/isomorphic/contentBuilders";
import { slugifyPostTitle } from "@reintersect/tiptap/utils";
import { surfaceTitle } from "@reintersect/zero/mutations";
import { Clock, Effect, Option } from "effect";
import { scheduleCommentSync, schedulePostSync } from "#meilisearchSync";
import {
  welcomeChatMessageContent,
  welcomePostTitle,
  welcomeTitleText,
} from "#workspace/welcomePostTemplate";

interface SeedWelcomeChatMessageOptions {
  readonly general: { readonly id: string; readonly latestStreamEntryId: string | null };
  readonly workspaceName: string;
}

export const seedWelcomeChatMessage = Effect.fn("workspace.seedWelcomeChatMessage")(function* ({
  general,
  workspaceName,
}: SeedWelcomeChatMessageOptions) {
  const db = yield* PrismaService;

  const titleText = welcomeTitleText(workspaceName);
  const machineTitle = documentNode([paragraphNode()]);
  const postSlug = yield* slugifyPostTitle(welcomePostTitle(workspaceName));
  const postId = `${postSlug}-${createId().slice(0, 8)}`;
  const messageId = createId();
  const nowMs = yield* Clock.currentTimeMillis;
  const entryId = clampSortPath({
    candidate: createUlid(nowMs),
    lastSortPath: general.latestStreamEntryId,
    nowMs,
  });
  const createdAt = new Date(decodeUlidTime(entryId));

  yield* db.$transaction(
    Effect.gen(function* () {
      yield* db.actor.upsert({
        where: { id: CIRCLE_AGENT_ACTOR_ID },
        create: {
          id: CIRCLE_AGENT_ACTOR_ID,
          kind: "agent",
          displayName: CIRCLE_AGENT_DISPLAY_NAME,
          avatarUrl: null,
          memberId: null,
          appStreamId: null,
          personaKey: null,
        },
        update: {},
      });

      yield* db.teamMessageBoardPost.create({
        data: {
          id: postId,
          title: machineTitle,
          content: documentNode([paragraphNode()]),
          aiGeneratedTitle: titleText,
          teamId: general.id,
          authorId: CIRCLE_AGENT_ACTOR_ID,
          createdAt,
          updatedAt: createdAt,
          seeded: true,
          fromChat: true,
          counts: {
            create: { commentCount: 1, eventCount: 1, appEventCount: 0, updatedAt: createdAt },
          },
        },
      });
      yield* db.teamMessageBoardPostComment.create({
        data: {
          id: messageId,
          postId,
          teamId: general.id,
          authorId: CIRCLE_AGENT_ACTOR_ID,
          content: welcomeChatMessageContent(workspaceName),
          filing: "explicit",
          internal: false,
          createdAt,
          updatedAt: createdAt,
        },
      });
      yield* db.teamMessageBoardPostEvent.create({
        data: {
          id: entryId,
          kind: "reply",
          rootPostId: postId,
          parentId: null,
          sortPath: buildSortPath(null, entryId),
          replyId: messageId,
        },
      });

      yield* db.teamMessageBoardActivity.create({
        data: {
          id: entryId,
          createdAt,
          teamId: general.id,
          postId,
          replyId: messageId,
          actorId: CIRCLE_AGENT_ACTOR_ID,
        },
      });
      yield* advanceTeamHead({ teamId: general.id, activityId: entryId });

      yield* db.circleStreamEntry.create({
        data: { id: entryId, teamId: general.id, kind: "message", messageId, createdAt },
      });
      yield* bumpLatestStreamEntryId({ teamId: general.id, entryId });

      yield* writeConversationSurface({
        postId,
        title: surfaceTitle({ title: machineTitle, aiGeneratedTitle: titleText }),
        feedEventId: Option.none(),
        engaged: true,
      });
    }),
  );

  yield* schedulePostSync(postId);
  yield* scheduleCommentSync(messageId);
});

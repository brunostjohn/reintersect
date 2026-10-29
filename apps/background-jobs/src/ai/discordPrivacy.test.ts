import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { AiPrivacyMode } from "@reintersect/effect/services";
import {
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  createAllDbsLayer,
  emptyContent,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Effect, FiberRef } from "effect";
import {
  conversationsHaveDiscordContent,
  messagesHaveDiscordContent,
  withDiscordContentPrivacy,
  withUploadDiscordPrivacy,
} from "#ai/discordPrivacy";
import { markDiscordOrigin } from "#testFixtures/discordOrigin";

const PLAIN_POST_ID = "privacy-plain-post";
const MIRRORED_POST_ID = "privacy-mirrored-post";
const REPLIED_POST_ID = "privacy-replied-post";
const IMPORTED_POST_ID = "privacy-imported-post";
const DISCORD_REPLY_ID = "privacy-discord-reply";

const seedPosts = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPost.createMany({
    data: [PLAIN_POST_ID, MIRRORED_POST_ID, REPLIED_POST_ID, IMPORTED_POST_ID].map((id) => ({
      id,
      authorId: BRUNO_MEMBER_ID,
      content: emptyContent,
      teamId: BRUNO_TEAM_ID,
      title: emptyContent,
    })),
  });
  yield* db.teamMessageBoardPostComment.create({
    data: {
      id: DISCORD_REPLY_ID,
      authorId: BRUNO_MEMBER_ID,
      content: emptyContent,
      postId: REPLIED_POST_ID,
    },
  });
  yield* markDiscordOrigin({
    key: "privacy-post",
    teamId: BRUNO_TEAM_ID,
    postId: MIRRORED_POST_ID,
  });
  yield* markDiscordOrigin({
    key: "privacy-reply",
    teamId: BRUNO_TEAM_ID,
    commentId: DISCORD_REPLY_ID,
  });
  yield* db.chatImport.create({
    data: {
      id: "privacy-import",
      organizationId: REINTERSECT_ORG_ID,
      createdByMemberId: BRUNO_MEMBER_ID,
      provider: "discord",
      source: "export",
      status: "completed",
      messagesStatus: "completed",
      filesStatus: "completed",
      memoryStatus: "queued",
    },
  });
  yield* db.chatImportPerson.create({
    data: {
      id: "privacy-person",
      importId: "privacy-import",
      sourceUserId: "1100000000000000001",
      displayName: "grace",
    },
  });
  yield* db.chatArchiveMessage.create({
    data: {
      id: "privacy-archive-message",
      organizationId: REINTERSECT_ORG_ID,
      importId: "privacy-import",
      teamId: BRUNO_TEAM_ID,
      sourceChannelId: "1200000000000000001",
      provider: "discord",
      sourceChannelName: "general",
      sourceMessageId: "1300000000000000001",
      kind: "message",
      authorId: "privacy-person",
      plainText: "hello",
      postId: IMPORTED_POST_ID,
      createdAt: new Date("2026-10-01T10:00:00.000Z"),
    },
  });
});

describe("Discord content AI privacy", () => {
  it.effect("finds Discord content in mirrored posts, mirrored replies and imports", () =>
    Effect.gen(function* () {
      yield* seedPosts;

      expect(yield* conversationsHaveDiscordContent([PLAIN_POST_ID])).toBe(false);
      expect(yield* conversationsHaveDiscordContent([])).toBe(false);
      expect(yield* conversationsHaveDiscordContent([MIRRORED_POST_ID])).toBe(true);
      expect(yield* conversationsHaveDiscordContent([REPLIED_POST_ID])).toBe(true);
      expect(yield* conversationsHaveDiscordContent([IMPORTED_POST_ID])).toBe(true);
      expect(yield* conversationsHaveDiscordContent([PLAIN_POST_ID, MIRRORED_POST_ID])).toBe(true);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("finds Discord content in single mirrored messages, filed or not", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedPosts;
      yield* db.teamMessageBoardPostComment.create({
        data: {
          id: "privacy-plain-message",
          authorId: BRUNO_MEMBER_ID,
          content: emptyContent,
          teamId: BRUNO_TEAM_ID,
        },
      });

      expect(yield* messagesHaveDiscordContent([])).toBe(false);
      expect(yield* messagesHaveDiscordContent(["privacy-plain-message"])).toBe(false);
      expect(yield* messagesHaveDiscordContent([DISCORD_REPLY_ID])).toBe(true);
      expect(yield* messagesHaveDiscordContent(["privacy-plain-message", DISCORD_REPLY_ID])).toBe(
        true,
      );
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("turns AI privacy on only around calls that read Discord content", () =>
    Effect.gen(function* () {
      yield* seedPosts;

      const privacy = FiberRef.get(AiPrivacyMode);

      expect(yield* privacy.pipe(withDiscordContentPrivacy([PLAIN_POST_ID]))).toBe(false);
      expect(yield* privacy.pipe(withDiscordContentPrivacy([REPLIED_POST_ID]))).toBe(true);
      expect(yield* privacy).toBe(false);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("turns AI privacy on for an upload on a Discord message or conversation", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedPosts;
      yield* db.teamMessageBoardPostComment.create({
        data: {
          id: "privacy-plain-reply",
          authorId: BRUNO_MEMBER_ID,
          content: emptyContent,
          postId: REPLIED_POST_ID,
        },
      });

      const privacy = FiberRef.get(AiPrivacyMode);

      expect(
        yield* privacy.pipe(
          withUploadDiscordPrivacy({ uploadLocation: "Comment", locationId: DISCORD_REPLY_ID }),
        ),
      ).toBe(true);
      expect(
        yield* privacy.pipe(
          withUploadDiscordPrivacy({
            uploadLocation: "Comment",
            locationId: "privacy-plain-reply",
          }),
        ),
      ).toBe(false);
      expect(
        yield* privacy.pipe(
          withUploadDiscordPrivacy({ uploadLocation: "Post", locationId: MIRRORED_POST_ID }),
        ),
      ).toBe(true);
      expect(
        yield* privacy.pipe(
          withUploadDiscordPrivacy({ uploadLocation: "Post", locationId: PLAIN_POST_ID }),
        ),
      ).toBe(false);
      expect(
        yield* privacy.pipe(
          withUploadDiscordPrivacy({ uploadLocation: "Message", locationId: DISCORD_REPLY_ID }),
        ),
      ).toBe(false);
      expect(
        yield* privacy.pipe(withUploadDiscordPrivacy({ uploadLocation: null, locationId: null })),
      ).toBe(false);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_LAUNCH_RETRO_POST_ID,
  ALL_HANDS_MEMBER_TEAM_MEMBER_ID,
  ALL_HANDS_TEAM_ID,
  BRUNO_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Effect } from "effect";
import { brunoContext, createAllDbsLayer, fabiaContext, runZQL } from "#__test__/index";
import { chatArchiveQueries, SLACK_THREAD_REPLY_LIMIT } from "#queries/chatArchive";

const FIRST_PAGE = { dir: "backward", limit: 50 } as const;

const minute = (minutes: number) => new Date(Date.UTC(2026, 5, 1, 0, minutes));

const CHANNEL_NAMES: Partial<Record<string, string>> = {
  C1: "general",
  C2: "design",
  C4: "private-ish",
  D1: "lounge",
};

const ID_PREFIXES = { slack: "sam", discord: "dam" } as const;

interface SeedMessageOptions {
  importId: string;
  provider?: keyof typeof ID_PREFIXES;
  teamId?: string;
  sourceChannelId?: string;
  sourceMessageId: string;
  kind: "message" | "threadParent" | "threadReply" | "broadcast";
  sourceThreadId?: string;
  createdAt: Date;
  authorId?: string;
  postId?: string;
}

const seedMessage = ({
  importId,
  provider = "slack",
  teamId = ALL_HANDS_TEAM_ID,
  sourceChannelId = "C1",
  sourceMessageId,
  kind,
  sourceThreadId,
  createdAt,
  authorId,
  postId,
}: SeedMessageOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    return yield* db.chatArchiveMessage.create({
      data: {
        id: `${ID_PREFIXES[provider]}_${sourceChannelId}_${sourceMessageId}`,
        organizationId: REINTERSECT_ORG_ID,
        importId,
        provider,
        teamId,
        sourceChannelId,
        sourceChannelName: CHANNEL_NAMES[sourceChannelId] ?? sourceChannelId,
        sourceMessageId,
        sourceThreadId,
        kind,
        authorId,
        plainText: `Message ${sourceMessageId}`,
        createdAt,
        postId,
      },
    });
  });

const seedArchive = Effect.gen(function* () {
  const db = yield* PrismaService;
  const chatImport = yield* db.chatImport.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      activeOrganizationId: REINTERSECT_ORG_ID,
      provider: "slack",
      source: "export",
    },
  });
  const discordImport = yield* db.chatImport.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      provider: "discord",
      source: "oauth",
      status: "completed",
    },
  });
  const allHandsGroup = yield* db.chatImportGroup.create({
    data: {
      importId: chatImport.id,
      name: "All Hands",
      emoji: "👋",
      position: 0,
      confirmed: true,
      teamId: ALL_HANDS_TEAM_ID,
    },
  });
  const brunoGroup = yield* db.chatImportGroup.create({
    data: {
      importId: chatImport.id,
      name: "Bruno",
      emoji: "🧪",
      position: 1,
      confirmed: true,
      teamId: BRUNO_TEAM_ID,
    },
  });
  yield* db.chatImportChannel.createMany({
    data: [
      {
        importId: chatImport.id,
        sourceChannelId: "C2",
        name: "design",
        groupId: allHandsGroup.id,
        decision: "merge",
        messagesImported: 3,
      },
      {
        importId: chatImport.id,
        sourceChannelId: "C1",
        name: "general",
        groupId: allHandsGroup.id,
        decision: "merge",
        messagesImported: 10,
      },
      {
        importId: chatImport.id,
        sourceChannelId: "C3",
        name: "quiet",
        groupId: allHandsGroup.id,
        messagesImported: 0,
      },
      {
        importId: chatImport.id,
        sourceChannelId: "C4",
        name: "private-ish",
        groupId: brunoGroup.id,
        messagesImported: 4,
      },
    ],
  });
  const discordGroup = yield* db.chatImportGroup.create({
    data: {
      importId: discordImport.id,
      name: "All Hands",
      emoji: "👋",
      position: 0,
      confirmed: true,
      teamId: ALL_HANDS_TEAM_ID,
    },
  });
  yield* db.chatImportChannel.create({
    data: {
      importId: discordImport.id,
      sourceChannelId: "D1",
      name: "lounge",
      groupId: discordGroup.id,
      messagesImported: 2,
    },
  });
  const author = yield* db.chatImportPerson.create({
    data: {
      importId: chatImport.id,
      sourceUserId: "U1",
      displayName: "Ada",
      inviteDecision: "invite",
    },
  });

  return { importId: chatImport.id, discordImportId: discordImport.id, authorId: author.id };
});

const disableFabiaInAllHands = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.teamMember.update({
    where: { id: ALL_HANDS_MEMBER_TEAM_MEMBER_ID },
    data: { disabled: true },
  });
});

describe("chatArchiveQueries.circleChannels", () => {
  it.effect("lists kept channels with imported messages of one provider for circle members", () =>
    Effect.gen(function* () {
      yield* seedArchive;

      const slack = yield* runZQL(
        chatArchiveQueries.circleChannels.fn({
          args: { circleSlug: "all-hands", provider: "slack" },
          ctx: brunoContext,
        }),
      );
      const discord = yield* runZQL(
        chatArchiveQueries.circleChannels.fn({
          args: { circleSlug: "all-hands", provider: "discord" },
          ctx: brunoContext,
        }),
      );
      const hidden = yield* runZQL(
        chatArchiveQueries.circleChannels.fn({
          args: { circleSlug: "bruno-only", provider: "slack" },
          ctx: fabiaContext,
        }),
      );

      expect(slack.map(({ name }) => name)).toEqual(["design", "general"]);
      expect(discord.map(({ name }) => name)).toEqual(["lounge"]);
      expect(hidden).toEqual([]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

describe("chatArchiveQueries.feed", () => {
  it.effect("pages top-level messages of one provider with author and ordered files", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const { importId, discordImportId, authorId } = yield* seedArchive;
      const first = yield* seedMessage({
        importId,
        sourceMessageId: "1.0",
        kind: "message",
        createdAt: minute(1),
        authorId,
      });
      yield* seedMessage({
        importId,
        sourceMessageId: "2.0",
        kind: "threadParent",
        createdAt: minute(2),
      });
      yield* seedMessage({
        importId,
        sourceMessageId: "2.1",
        kind: "threadReply",
        sourceThreadId: "2.0",
        createdAt: minute(3),
      });
      yield* seedMessage({
        importId,
        sourceChannelId: "C2",
        sourceMessageId: "3.0",
        kind: "message",
        createdAt: minute(4),
      });
      yield* seedMessage({
        importId,
        teamId: BRUNO_TEAM_ID,
        sourceChannelId: "C4",
        sourceMessageId: "4.0",
        kind: "message",
        createdAt: minute(5),
      });
      yield* seedMessage({
        importId: discordImportId,
        provider: "discord",
        sourceChannelId: "D1",
        sourceMessageId: "900",
        kind: "message",
        createdAt: minute(6),
      });
      yield* db.chatArchiveMessageFile.createMany({
        data: [
          {
            messageId: first.id,
            importId,
            sourceFileId: "F2",
            position: 1,
            name: "b.png",
            mimetype: "image/png",
            sizeBytes: 10,
            status: "pending",
          },
          {
            messageId: first.id,
            importId,
            sourceFileId: "F1",
            position: 0,
            name: "a.png",
            mimetype: "image/png",
            sizeBytes: 10,
            status: "uploaded",
          },
        ],
      });

      const all = yield* runZQL(
        chatArchiveQueries.feed.fn({
          args: { circleSlug: "all-hands", provider: "slack", ...FIRST_PAGE },
          ctx: brunoContext,
        }),
      );
      const page = yield* runZQL(
        chatArchiveQueries.feed.fn({
          args: { circleSlug: "all-hands", provider: "slack", dir: "backward", limit: 2 },
          ctx: brunoContext,
        }),
      );
      const nextPage = yield* runZQL(
        chatArchiveQueries.feed.fn({
          args: {
            circleSlug: "all-hands",
            provider: "slack",
            dir: "backward",
            limit: 2,
            start: { id: "sam_C1_2.0", createdAt: minute(2).getTime() },
          },
          ctx: brunoContext,
        }),
      );
      const general = yield* runZQL(
        chatArchiveQueries.feed.fn({
          args: {
            circleSlug: "all-hands",
            provider: "slack",
            sourceChannelIds: ["C1"],
            ...FIRST_PAGE,
          },
          ctx: brunoContext,
        }),
      );
      const discord = yield* runZQL(
        chatArchiveQueries.feed.fn({
          args: { circleSlug: "all-hands", provider: "discord", ...FIRST_PAGE },
          ctx: brunoContext,
        }),
      );

      expect(all.map(({ sourceMessageId }) => sourceMessageId)).toEqual(["3.0", "2.0", "1.0"]);
      expect(page.map(({ sourceMessageId }) => sourceMessageId)).toEqual(["3.0", "2.0"]);
      expect(nextPage.map(({ sourceMessageId }) => sourceMessageId)).toEqual(["1.0"]);
      expect(general.map(({ sourceMessageId }) => sourceMessageId)).toEqual(["2.0", "1.0"]);
      expect(discord.map(({ id }) => id)).toEqual(["dam_D1_900"]);

      const withFiles = all.find(({ id }) => id === first.id);

      expect(withFiles?.author?.displayName).toBe("Ada");
      expect(withFiles?.files.map(({ name }) => name)).toEqual(["a.png", "b.png"]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("hides the archive from people outside the circle", () =>
    Effect.gen(function* () {
      const { importId } = yield* seedArchive;
      yield* seedMessage({
        importId,
        sourceMessageId: "1.0",
        kind: "message",
        createdAt: minute(1),
      });
      yield* disableFabiaInAllHands;

      const feed = yield* runZQL(
        chatArchiveQueries.feed.fn({
          args: { circleSlug: "all-hands", provider: "slack", ...FIRST_PAGE },
          ctx: fabiaContext,
        }),
      );
      const message = yield* runZQL(
        chatArchiveQueries.messageById.fn({
          args: { circleSlug: "all-hands", id: "sam_C1_1.0" },
          ctx: fabiaContext,
        }),
      );
      const wrongCircle = yield* runZQL(
        chatArchiveQueries.messageById.fn({
          args: { circleSlug: "bruno-only", id: "sam_C1_1.0" },
          ctx: brunoContext,
        }),
      );

      expect(feed).toEqual([]);
      expect(message).toBeUndefined();
      expect(wrongCircle).toBeUndefined();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

describe("chatArchiveQueries.messageById", () => {
  it.effect("finds a message of either provider by id", () =>
    Effect.gen(function* () {
      const { discordImportId } = yield* seedArchive;
      yield* seedMessage({
        importId: discordImportId,
        provider: "discord",
        sourceChannelId: "D1",
        sourceMessageId: "900",
        kind: "message",
        createdAt: minute(1),
      });

      const message = yield* runZQL(
        chatArchiveQueries.messageById.fn({
          args: { circleSlug: "all-hands", id: "dam_D1_900" },
          ctx: brunoContext,
        }),
      );

      expect(message?.sourceChannelName).toBe("lounge");
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

describe("chatArchiveQueries.thread", () => {
  it.effect("returns replies and broadcasts of one thread of one provider in time order", () =>
    Effect.gen(function* () {
      const { importId, discordImportId } = yield* seedArchive;
      yield* seedMessage({
        importId,
        sourceMessageId: "1.0",
        kind: "threadParent",
        createdAt: minute(1),
      });
      yield* seedMessage({
        importId,
        sourceMessageId: "1.2",
        kind: "broadcast",
        sourceThreadId: "1.0",
        createdAt: minute(3),
      });
      yield* seedMessage({
        importId,
        sourceMessageId: "1.1",
        kind: "threadReply",
        sourceThreadId: "1.0",
        createdAt: minute(2),
      });
      yield* seedMessage({
        importId,
        sourceChannelId: "C2",
        sourceMessageId: "1.1",
        kind: "threadReply",
        sourceThreadId: "1.0",
        createdAt: minute(2),
      });
      yield* seedMessage({
        importId: discordImportId,
        provider: "discord",
        sourceMessageId: "1.3",
        kind: "threadReply",
        sourceThreadId: "1.0",
        createdAt: minute(4),
      });

      const replies = yield* runZQL(
        chatArchiveQueries.thread.fn({
          args: {
            circleSlug: "all-hands",
            provider: "slack",
            sourceChannelId: "C1",
            sourceThreadId: "1.0",
          },
          ctx: brunoContext,
        }),
      );
      const discordReplies = yield* runZQL(
        chatArchiveQueries.thread.fn({
          args: {
            circleSlug: "all-hands",
            provider: "discord",
            sourceChannelId: "C1",
            sourceThreadId: "1.0",
          },
          ctx: brunoContext,
        }),
      );

      expect(SLACK_THREAD_REPLY_LIMIT).toBe(100);
      expect(replies.map(({ id }) => id)).toEqual(["sam_C1_1.1", "sam_C1_1.2"]);
      expect(discordReplies.map(({ id }) => id)).toEqual(["dam_C1_1.3"]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

describe("chatArchiveQueries.firstAtOrAfter", () => {
  it.effect("finds the first top-level message of one provider at or after a time", () =>
    Effect.gen(function* () {
      const { importId, discordImportId } = yield* seedArchive;
      yield* seedMessage({
        importId,
        sourceMessageId: "1.0",
        kind: "message",
        createdAt: minute(1),
      });
      yield* seedMessage({
        importId,
        sourceMessageId: "1.1",
        kind: "threadReply",
        sourceThreadId: "1.0",
        createdAt: minute(5),
      });
      yield* seedMessage({
        importId,
        sourceChannelId: "C2",
        sourceMessageId: "2.0",
        kind: "message",
        createdAt: minute(6),
      });
      yield* seedMessage({
        importId,
        sourceMessageId: "3.0",
        kind: "message",
        createdAt: minute(9),
      });
      yield* seedMessage({
        importId: discordImportId,
        provider: "discord",
        sourceChannelId: "D1",
        sourceMessageId: "900",
        kind: "message",
        createdAt: minute(5),
      });

      const any = yield* runZQL(
        chatArchiveQueries.firstAtOrAfter.fn({
          args: { circleSlug: "all-hands", provider: "slack", createdAt: minute(5).getTime() },
          ctx: brunoContext,
        }),
      );
      const general = yield* runZQL(
        chatArchiveQueries.firstAtOrAfter.fn({
          args: {
            circleSlug: "all-hands",
            provider: "slack",
            createdAt: minute(5).getTime(),
            sourceChannelIds: ["C1"],
          },
          ctx: brunoContext,
        }),
      );
      const discord = yield* runZQL(
        chatArchiveQueries.firstAtOrAfter.fn({
          args: { circleSlug: "all-hands", provider: "discord", createdAt: minute(2).getTime() },
          ctx: brunoContext,
        }),
      );

      expect(any?.id).toBe("sam_C2_2.0");
      expect(general?.id).toBe("sam_C1_3.0");
      expect(discord?.id).toBe("dam_D1_900");
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

describe("chatArchiveQueries.originForPost", () => {
  it.effect("returns the archive origin and provider of a promoted conversation for members", () =>
    Effect.gen(function* () {
      const { importId, discordImportId } = yield* seedArchive;
      yield* seedMessage({
        importId,
        sourceMessageId: "1.0",
        kind: "threadParent",
        createdAt: minute(1),
        postId: ALL_HANDS_DISCUSSION_POST_ID,
      });
      yield* seedMessage({
        importId: discordImportId,
        provider: "discord",
        sourceChannelId: "D1",
        sourceMessageId: "900",
        kind: "threadParent",
        createdAt: minute(2),
        postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
      });

      const origin = yield* runZQL(
        chatArchiveQueries.originForPost.fn({
          args: { postId: ALL_HANDS_DISCUSSION_POST_ID },
          ctx: brunoContext,
        }),
      );
      const discordOrigin = yield* runZQL(
        chatArchiveQueries.originForPost.fn({
          args: { postId: ALL_HANDS_LAUNCH_RETRO_POST_ID },
          ctx: brunoContext,
        }),
      );

      yield* disableFabiaInAllHands;

      const hidden = yield* runZQL(
        chatArchiveQueries.originForPost.fn({
          args: { postId: ALL_HANDS_DISCUSSION_POST_ID },
          ctx: fabiaContext,
        }),
      );

      expect(origin?.id).toBe("sam_C1_1.0");
      expect(origin?.provider).toBe("slack");
      expect(discordOrigin?.id).toBe("dam_D1_900");
      expect(discordOrigin?.provider).toBe("discord");
      expect(hidden).toBeUndefined();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

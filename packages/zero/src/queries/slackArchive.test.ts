import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_MEMBER_TEAM_MEMBER_ID,
  ALL_HANDS_TEAM_ID,
  BRUNO_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Effect } from "effect";
import { brunoContext, createAllDbsLayer, fabiaContext, runZQL } from "#__test__/index";
import { SLACK_THREAD_REPLY_LIMIT, slackArchiveQueries } from "#queries/slackArchive";

const FIRST_PAGE = { dir: "backward", limit: 50 } as const;

const minute = (minutes: number) => new Date(Date.UTC(2026, 5, 1, 0, minutes));

interface SeedMessageOptions {
  importId: string;
  teamId?: string;
  slackChannelId?: string;
  ts: string;
  kind: "message" | "threadParent" | "threadReply" | "broadcast";
  threadTs?: string;
  createdAt: Date;
  authorId?: string;
  postId?: string;
}

const seedMessage = ({
  importId,
  teamId = ALL_HANDS_TEAM_ID,
  slackChannelId = "C1",
  ts,
  kind,
  threadTs,
  createdAt,
  authorId,
  postId,
}: SeedMessageOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    return yield* db.slackArchiveMessage.create({
      data: {
        id: `sam_${slackChannelId}_${ts}`,
        organizationId: REINTERSECT_ORG_ID,
        importId,
        teamId,
        slackChannelId,
        slackChannelName: slackChannelId === "C1" ? "general" : "design",
        ts,
        threadTs,
        kind,
        authorId,
        plainText: `Message ${ts}`,
        createdAt,
        postId,
      },
    });
  });

const seedArchive = Effect.gen(function* () {
  const db = yield* PrismaService;
  const slackImport = yield* db.slackImport.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      activeOrganizationId: REINTERSECT_ORG_ID,
      source: "export",
    },
  });
  const allHandsGroup = yield* db.slackImportGroup.create({
    data: {
      importId: slackImport.id,
      name: "All Hands",
      emoji: "👋",
      position: 0,
      confirmed: true,
      teamId: ALL_HANDS_TEAM_ID,
    },
  });
  const brunoGroup = yield* db.slackImportGroup.create({
    data: {
      importId: slackImport.id,
      name: "Bruno",
      emoji: "🧪",
      position: 1,
      confirmed: true,
      teamId: BRUNO_TEAM_ID,
    },
  });
  yield* db.slackImportChannel.createMany({
    data: [
      {
        importId: slackImport.id,
        slackChannelId: "C2",
        name: "design",
        groupId: allHandsGroup.id,
        decision: "merge",
        messagesImported: 3,
      },
      {
        importId: slackImport.id,
        slackChannelId: "C1",
        name: "general",
        groupId: allHandsGroup.id,
        decision: "merge",
        messagesImported: 10,
      },
      {
        importId: slackImport.id,
        slackChannelId: "C3",
        name: "quiet",
        groupId: allHandsGroup.id,
        messagesImported: 0,
      },
      {
        importId: slackImport.id,
        slackChannelId: "C4",
        name: "private-ish",
        groupId: brunoGroup.id,
        messagesImported: 4,
      },
    ],
  });
  const author = yield* db.slackImportPerson.create({
    data: {
      importId: slackImport.id,
      slackUserId: "U1",
      displayName: "Ada",
      inviteDecision: "invite",
    },
  });

  return { importId: slackImport.id, authorId: author.id };
});

const disableFabiaInAllHands = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.teamMember.update({
    where: { id: ALL_HANDS_MEMBER_TEAM_MEMBER_ID },
    data: { disabled: true },
  });
});

describe("slackArchiveQueries.circleChannels", () => {
  it.effect("lists kept channels with imported messages for circle members", () =>
    Effect.gen(function* () {
      yield* seedArchive;

      const channels = yield* runZQL(
        slackArchiveQueries.circleChannels.fn({
          args: { circleSlug: "all-hands" },
          ctx: brunoContext,
        }),
      );
      const hidden = yield* runZQL(
        slackArchiveQueries.circleChannels.fn({
          args: { circleSlug: "bruno-only" },
          ctx: fabiaContext,
        }),
      );

      expect(channels.map(({ name }) => name)).toEqual(["design", "general"]);
      expect(hidden).toEqual([]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

describe("slackArchiveQueries.feed", () => {
  it.effect("pages top-level messages with author and ordered files", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const { importId, authorId } = yield* seedArchive;
      const first = yield* seedMessage({
        importId,
        ts: "1.0",
        kind: "message",
        createdAt: minute(1),
        authorId,
      });
      yield* seedMessage({ importId, ts: "2.0", kind: "threadParent", createdAt: minute(2) });
      yield* seedMessage({
        importId,
        ts: "2.1",
        kind: "threadReply",
        threadTs: "2.0",
        createdAt: minute(3),
      });
      yield* seedMessage({
        importId,
        slackChannelId: "C2",
        ts: "3.0",
        kind: "message",
        createdAt: minute(4),
      });
      yield* seedMessage({
        importId,
        teamId: BRUNO_TEAM_ID,
        slackChannelId: "C4",
        ts: "4.0",
        kind: "message",
        createdAt: minute(5),
      });
      yield* db.slackArchiveMessageFile.createMany({
        data: [
          {
            messageId: first.id,
            importId,
            slackFileId: "F2",
            position: 1,
            name: "b.png",
            mimetype: "image/png",
            sizeBytes: 10,
            status: "pending",
          },
          {
            messageId: first.id,
            importId,
            slackFileId: "F1",
            position: 0,
            name: "a.png",
            mimetype: "image/png",
            sizeBytes: 10,
            status: "uploaded",
          },
        ],
      });

      const all = yield* runZQL(
        slackArchiveQueries.feed.fn({
          args: { circleSlug: "all-hands", ...FIRST_PAGE },
          ctx: brunoContext,
        }),
      );
      const page = yield* runZQL(
        slackArchiveQueries.feed.fn({
          args: { circleSlug: "all-hands", dir: "backward", limit: 2 },
          ctx: brunoContext,
        }),
      );
      const nextPage = yield* runZQL(
        slackArchiveQueries.feed.fn({
          args: {
            circleSlug: "all-hands",
            dir: "backward",
            limit: 2,
            start: { id: "sam_C1_2.0", createdAt: minute(2).getTime() },
          },
          ctx: brunoContext,
        }),
      );
      const general = yield* runZQL(
        slackArchiveQueries.feed.fn({
          args: { circleSlug: "all-hands", slackChannelIds: ["C1"], ...FIRST_PAGE },
          ctx: brunoContext,
        }),
      );

      expect(all.map(({ ts }) => ts)).toEqual(["3.0", "2.0", "1.0"]);
      expect(page.map(({ ts }) => ts)).toEqual(["3.0", "2.0"]);
      expect(nextPage.map(({ ts }) => ts)).toEqual(["1.0"]);
      expect(general.map(({ ts }) => ts)).toEqual(["2.0", "1.0"]);

      const withFiles = all.find(({ id }) => id === first.id);

      expect(withFiles?.author?.displayName).toBe("Ada");
      expect(withFiles?.files.map(({ name }) => name)).toEqual(["a.png", "b.png"]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("hides the archive from people outside the circle", () =>
    Effect.gen(function* () {
      const { importId } = yield* seedArchive;
      yield* seedMessage({ importId, ts: "1.0", kind: "message", createdAt: minute(1) });
      yield* disableFabiaInAllHands;

      const feed = yield* runZQL(
        slackArchiveQueries.feed.fn({
          args: { circleSlug: "all-hands", ...FIRST_PAGE },
          ctx: fabiaContext,
        }),
      );
      const message = yield* runZQL(
        slackArchiveQueries.messageById.fn({
          args: { circleSlug: "all-hands", id: "sam_C1_1.0" },
          ctx: fabiaContext,
        }),
      );
      const wrongCircle = yield* runZQL(
        slackArchiveQueries.messageById.fn({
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

describe("slackArchiveQueries.thread", () => {
  it.effect("returns replies and broadcasts of one thread in time order", () =>
    Effect.gen(function* () {
      const { importId } = yield* seedArchive;
      yield* seedMessage({ importId, ts: "1.0", kind: "threadParent", createdAt: minute(1) });
      yield* seedMessage({
        importId,
        ts: "1.2",
        kind: "broadcast",
        threadTs: "1.0",
        createdAt: minute(3),
      });
      yield* seedMessage({
        importId,
        ts: "1.1",
        kind: "threadReply",
        threadTs: "1.0",
        createdAt: minute(2),
      });
      yield* seedMessage({
        importId,
        slackChannelId: "C2",
        ts: "1.1",
        kind: "threadReply",
        threadTs: "1.0",
        createdAt: minute(2),
      });

      const replies = yield* runZQL(
        slackArchiveQueries.thread.fn({
          args: { circleSlug: "all-hands", slackChannelId: "C1", threadTs: "1.0" },
          ctx: brunoContext,
        }),
      );

      expect(SLACK_THREAD_REPLY_LIMIT).toBe(100);
      expect(replies.map(({ id }) => id)).toEqual(["sam_C1_1.1", "sam_C1_1.2"]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

describe("slackArchiveQueries.firstAtOrAfter", () => {
  it.effect("finds the first top-level message at or after a time", () =>
    Effect.gen(function* () {
      const { importId } = yield* seedArchive;
      yield* seedMessage({ importId, ts: "1.0", kind: "message", createdAt: minute(1) });
      yield* seedMessage({
        importId,
        ts: "1.1",
        kind: "threadReply",
        threadTs: "1.0",
        createdAt: minute(5),
      });
      yield* seedMessage({
        importId,
        slackChannelId: "C2",
        ts: "2.0",
        kind: "message",
        createdAt: minute(6),
      });
      yield* seedMessage({ importId, ts: "3.0", kind: "message", createdAt: minute(9) });

      const any = yield* runZQL(
        slackArchiveQueries.firstAtOrAfter.fn({
          args: { circleSlug: "all-hands", createdAt: minute(5).getTime() },
          ctx: brunoContext,
        }),
      );
      const general = yield* runZQL(
        slackArchiveQueries.firstAtOrAfter.fn({
          args: {
            circleSlug: "all-hands",
            createdAt: minute(5).getTime(),
            slackChannelIds: ["C1"],
          },
          ctx: brunoContext,
        }),
      );

      expect(any?.id).toBe("sam_C2_2.0");
      expect(general?.id).toBe("sam_C1_3.0");
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

describe("slackArchiveQueries.originForPost", () => {
  it.effect("returns the archive origin of a promoted conversation for circle members", () =>
    Effect.gen(function* () {
      const { importId } = yield* seedArchive;
      yield* seedMessage({
        importId,
        ts: "1.0",
        kind: "threadParent",
        createdAt: minute(1),
        postId: ALL_HANDS_DISCUSSION_POST_ID,
      });

      const origin = yield* runZQL(
        slackArchiveQueries.originForPost.fn({
          args: { postId: ALL_HANDS_DISCUSSION_POST_ID },
          ctx: brunoContext,
        }),
      );

      yield* disableFabiaInAllHands;

      const hidden = yield* runZQL(
        slackArchiveQueries.originForPost.fn({
          args: { postId: ALL_HANDS_DISCUSSION_POST_ID },
          ctx: fabiaContext,
        }),
      );

      expect(origin?.id).toBe("sam_C1_1.0");
      expect(hidden).toBeUndefined();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

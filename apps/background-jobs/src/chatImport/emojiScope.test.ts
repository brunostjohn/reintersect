import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { PosthogTest } from "@reintersect/effect/test";
import { documentNode, paragraphNode, textNode } from "@reintersect/tiptap/isomorphic";
import {
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  createAllDbsLayer,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Array, Effect } from "effect";
import { scopeImportedEmoji } from "#chatImport/emojiScope";
import { importedEmojiId } from "#chatImport/images/emoji";

const IMPORT_ID = "chat-import-emoji-scope";

const OTHER_TEAM_ID = "emoji-scope-other-team";

const testLayer = createAllDbsLayer({ seed: true });

const emojiId = (slackName: string) => importedEmojiId(IMPORT_ID, slackName);

interface ArchiveOptions {
  readonly id: string;
  readonly teamId: string;
  readonly reactions?: PrismaJson.ChatArchiveReactions;
  readonly inlineEmoji?: ReadonlyArray<string>;
}

const archiveRow = ({ id, teamId, reactions, inlineEmoji }: ArchiveOptions) => ({
  id,
  organizationId: REINTERSECT_ORG_ID,
  importId: IMPORT_ID,
  provider: "slack" as const,
  teamId,
  sourceChannelId: teamId === BRUNO_TEAM_ID ? "C1" : "C2",
  sourceChannelName: teamId === BRUNO_TEAM_ID ? "eng" : "design",
  sourceMessageId: `${1_757_462_400 + id.length}.000100`,
  kind: "message" as const,
  content: documentNode([
    paragraphNode([
      textNode("Nice "),
      ...Array.map(inlineEmoji ?? [], (slackName) => ({
        type: "customEmoji",
        attrs: { id: emojiId(slackName), name: slackName },
      })),
    ]),
  ]),
  plainText: "Nice",
  reactions: reactions ?? [],
  createdAt: new Date("2026-09-10T09:00:00.000Z"),
});

const reaction = (name: string, count: number) => ({
  name,
  unicode: null,
  count,
  sourceUserIds: [],
});

const seed = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.team.create({
    data: {
      id: OTHER_TEAM_ID,
      name: "Design",
      emoji: "🎨",
      slug: "design",
      orgId: REINTERSECT_ORG_ID,
    },
  });
  yield* db.chatImport.create({
    data: {
      id: IMPORT_ID,
      organizationId: REINTERSECT_ORG_ID,
      activeOrganizationId: REINTERSECT_ORG_ID,
      createdByMemberId: BRUNO_MEMBER_ID,
      provider: "slack",
      source: "export",
      private: {
        create: {
          emojiManifest: {
            PartyParrot: "https://emoji.slack-edge.com/T1/partyparrot.gif",
            catjam: "https://emoji.slack-edge.com/T1/catjam.gif",
            rare: "https://emoji.slack-edge.com/T1/rare.png",
            gone: "https://emoji.slack-edge.com/T1/gone.png",
          },
        },
      },
    },
  });
  yield* db.customEmoji.createMany({
    data: Array.map(["PartyParrot", "catjam", "rare", "gone"], (slackName) => ({
      id: emojiId(slackName),
      organizationId: REINTERSECT_ORG_ID,
      name: slackName.toLowerCase(),
      activeName: slackName === "gone" ? null : slackName.toLowerCase(),
      image: `customEmoji/${emojiId(slackName)}/image.png`,
      deletedAt: slackName === "gone" ? new Date("2026-09-01T00:00:00.000Z") : null,
    })),
  });
  yield* db.chatArchiveMessage.createMany({
    data: [
      archiveRow({
        id: "sam_a",
        teamId: BRUNO_TEAM_ID,
        reactions: [reaction("partyparrot", 2), reaction("catjam", 2), reaction("rare", 2)],
      }),
      archiveRow({ id: "sam_bb", teamId: BRUNO_TEAM_ID, inlineEmoji: ["PartyParrot"] }),
      archiveRow({
        id: "sam_ccc",
        teamId: OTHER_TEAM_ID,
        reactions: [
          reaction("catjam", 2),
          reaction("gone", 5),
          { name: "+1", unicode: "👍", count: 9, sourceUserIds: [] },
        ],
      }),
    ],
  });
});

describe("scopeImportedEmoji", () => {
  it.effect("moves emoji used only in one circle into that circle", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      yield* seed;
      yield* scopeImportedEmoji(IMPORT_ID);

      const rows = yield* db.customEmoji.findMany({
        where: { id: { in: Array.map(["PartyParrot", "catjam", "rare", "gone"], emojiId) } },
        select: { name: true, teamId: true },
        orderBy: { name: "asc" },
      });
      const events = (yield* posthog.getCapturedEvents).filter(
        ({ event }) => event === "import_emoji_scoped",
      );

      expect(rows).toEqual([
        { name: "catjam", teamId: null },
        { name: "gone", teamId: null },
        { name: "partyparrot", teamId: BRUNO_TEAM_ID },
        { name: "rare", teamId: null },
      ]);
      expect(Array.map(events, ({ properties }) => properties)).toMatchObject([
        { import_id: IMPORT_ID, provider: "slack", scoped: 1, considered: 4 },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );
});

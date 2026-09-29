import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  testPostId,
} from "@reintersect/database";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { documentNode, paragraphNode, textNode } from "@reintersect/tiptap/isomorphic";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect } from "effect";
import { ensureAgentActor } from "./actor";
import { CIRCLE_AGENT_EMOJI_CAP, loadCircleAgentEmoji, roomUsesEmoji } from "./emojiContext";

const TEST_TIMEOUT = { timeout: 60_000 };

describe("roomUsesEmoji", () => {
  it("sees unicode emoji, shortcodes and reactions", () => {
    expect(roomUsesEmoji({ texts: ["Shipped 🎉"], reactionCount: 0 })).toBe(true);
    expect(roomUsesEmoji({ texts: ["Shipped :party_parrot:"], reactionCount: 0 })).toBe(true);
    expect(roomUsesEmoji({ texts: ["Shipped."], reactionCount: 1 })).toBe(true);
  });

  it("stays off in a room with plain text only", () => {
    expect(
      roomUsesEmoji({ texts: ["Meet at 10:30 on https://example.com"], reactionCount: 0 }),
    ).toBe(false);
  });
});

const createEmoji = (name: string, teamId: string | null, meaning: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.customEmoji.create({
      data: {
        organizationId: REINTERSECT_ORG_ID,
        teamId,
        name,
        activeName: name,
        image: `org/${name}.png`,
        meaning,
      },
    }),
  );

const createReply = (authorId: string, text: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.teamMessageBoardPostComment.create({
      data: {
        postId: testPostId(0),
        authorId,
        content: documentNode([paragraphNode([textNode(text)])]),
      },
    }),
  );

describe("loadCircleAgentEmoji", () => {
  it.effect(
    "puts emoji seen in the thread first and keeps other circles' emoji out",
    () =>
      Effect.gen(function* () {
        yield* createEmoji("aaa_first", null, "the first one");
        yield* createEmoji("zz_shipit", null, "we shipped");
        yield* createEmoji("frens_only", FRENS_TEAM_ID, "for frens");
        yield* createEmoji("hands_only", ALL_HANDS_TEAM_ID, "for all hands");
        yield* createReply(BRUNO_MEMBER_ID, "Done :zz_shipit:");

        const emoji = yield* loadCircleAgentEmoji({
          orgId: REINTERSECT_ORG_ID,
          circleId: FRENS_TEAM_ID,
          postId: testPostId(0),
          texts: ["Done :zz_shipit:", "Not ours :hands_only:"],
          reactions: [],
        });
        const names = Array.map(emoji.usable, ({ name }) => name);

        expect(emoji.cap).toBe(CIRCLE_AGENT_EMOJI_CAP);
        expect(names[0]).toBe("zz_shipit");
        expect(names).toContain("frens_only");
        expect(names).not.toContain("hands_only");
        expect(emoji.legend).toContain(":zz_shipit:");
        expect(emoji.legend).toContain("we shipped");
        expect(emoji.legend).not.toContain("hands_only");
        expect(emoji.legend).not.toContain("for all hands");
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );

  it.effect(
    "does not count Reintersect's own replies and reactions as the room using emoji",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* ensureAgentActor;
        yield* createReply(CIRCLE_AGENT_ACTOR_ID, "Shipped 🎉 :tada:");
        yield* db.teamMessageBoardPostReaction.create({
          data: { postId: testPostId(0), actorId: CIRCLE_AGENT_ACTOR_ID, emoji: "👍" },
        });

        const emoji = yield* loadCircleAgentEmoji({
          orgId: REINTERSECT_ORG_ID,
          circleId: FRENS_TEAM_ID,
          postId: testPostId(0),
          texts: ["Shipped 🎉 :tada:"],
          reactions: [],
        });

        expect(emoji.cap).toBe(0);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );

  it.effect(
    "gives no emoji allowance in a plain room",
    () =>
      Effect.gen(function* () {
        const emoji = yield* loadCircleAgentEmoji({
          orgId: REINTERSECT_ORG_ID,
          circleId: FRENS_TEAM_ID,
          postId: testPostId(0),
          texts: ["When does the rollout start?"],
          reactions: [],
        });

        expect(emoji.cap).toBe(0);
        expect(emoji.legend).toBe("");
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );
});

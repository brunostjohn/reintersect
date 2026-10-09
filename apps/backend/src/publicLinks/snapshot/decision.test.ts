import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { BRUNO_MEMBER_ID, FABIA_MEMBER_ID } from "@reintersect/database/seedIds";
import { PublicLinkNotShareableError } from "@reintersect/effect/errors";
import { connectViewQuoteKey, getPublicLinkPermalink } from "@reintersect/effect/schema";
import { shareUrl } from "@reintersect/effect/utils";
import { Effect, Exit } from "effect";
import { createServerTestLayer, seedDecision } from "#__test__/index";
import { BRUNO_OWNER_FABIA_MEMBER, seedInternalCircle } from "#connect/testFixtures";
import { minutesAfterBase, seedPost, seedReply } from "#connect/viewTestFixtures";
import { buildDecisionSnapshot } from "./decision";

const TestLayer = createServerTestLayer({ seed: true });

const TOKEN = "d".repeat(43);

const text = (value: string) => ({ type: "text", text: value });

const paragraph = (...content: ReadonlyArray<object>) => ({
  type: "paragraph",
  content: [...content],
});

const documentOf = (...content: ReadonlyArray<object>) => ({ type: "doc", content: [...content] });

const postMention = (id: string, label: string) => ({
  type: "mention",
  attrs: { itemType: "post", id, text: label, emoji: null, contextLabel: null },
});

const replyQuote = (id: string, excerpt: string) => ({
  type: "quote",
  attrs: {
    source: { kind: "reply", id },
    anchor: { exact: excerpt, prefix: "", suffix: "", start: 0 },
  },
  content: [paragraph(text(excerpt))],
});

describe("public decision snapshot", () => {
  it.effect("freezes the current decision with its owners and cited replies", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const teamId = yield* seedInternalCircle(BRUNO_OWNER_FABIA_MEMBER);
      const privateCircleId = yield* seedInternalCircle(BRUNO_OWNER_FABIA_MEMBER);
      const privatePost = yield* seedPost({
        teamId: privateCircleId,
        authorId: BRUNO_MEMBER_ID,
        title: "Acquisition shortlist",
        createdAt: minutesAfterBase(0),
      });
      const post = yield* seedPost({
        teamId,
        authorId: BRUNO_MEMBER_ID,
        title: "Launch day",
        createdAt: minutesAfterBase(1),
      });
      const cited = yield* seedReply({
        postId: post.id,
        authorId: FABIA_MEMBER_ID,
        createdAt: minutesAfterBase(2),
        text: "Friday works for the partners",
      });
      const internal = yield* seedReply({
        postId: post.id,
        authorId: BRUNO_MEMBER_ID,
        createdAt: minutesAfterBase(3),
        text: "Internal pricing note",
        internal: true,
      });
      const decisionId = yield* seedDecision({
        postId: post.id,
        titleText: "Ship on Friday",
        createdAt: minutesAfterBase(4),
      });

      yield* db.teamMessageBoardPostDecision.update({
        where: { id: decisionId },
        data: {
          document: documentOf(
            paragraph(text("Ship it, see "), postMention(privatePost.id, "Acquisition shortlist")),
            replyQuote(cited.id, "Friday works"),
            replyQuote(internal.id, "Internal pricing"),
          ),
        },
      });
      yield* db.teamMessageBoardPostDecisionParticipant.create({
        data: { decisionId, memberId: FABIA_MEMBER_ID, role: "action_owner", rank: 0 },
      });

      const { payload, media } = yield* buildDecisionSnapshot({
        link: { postId: post.id },
        token: TOKEN,
      });

      expect(payload.decision).toMatchObject({
        id: decisionId,
        title: "Ship on Friday",
        url: getPublicLinkPermalink({ origin: shareUrl, kind: "decision", token: TOKEN }),
      });
      expect(payload.post).toMatchObject({ title: "Launch day", author: { id: BRUNO_MEMBER_ID } });
      expect(payload.resources.decisions[decisionId]).toMatchObject({
        title: "Ship on Friday",
        status: "current",
        owners: [{ id: FABIA_MEMBER_ID }],
      });
      expect(
        payload.resources.quotes[connectViewQuoteKey({ kind: "reply", id: cited.id })],
      ).toMatchObject({ visible: true, sourceKind: "reply", viewerPath: "" });
      expect(JSON.stringify(payload.resources.quotes)).toContain("Friday works for the partners");
      expect(media).toStrictEqual([]);

      const serialized = JSON.stringify(payload);

      expect(serialized).not.toContain("/connect/");
      expect(serialized).not.toContain(privatePost.id);
      expect(serialized).not.toContain("Acquisition shortlist");
      expect(serialized).not.toContain(internal.id);
      expect(serialized).not.toContain("Internal pricing");
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("refuses a post without a current decision", () =>
    Effect.gen(function* () {
      const teamId = yield* seedInternalCircle(BRUNO_OWNER_FABIA_MEMBER);
      const post = yield* seedPost({
        teamId,
        authorId: BRUNO_MEMBER_ID,
        title: "Open question",
        createdAt: minutesAfterBase(0),
      });

      expect(
        yield* Effect.exit(buildDecisionSnapshot({ link: { postId: post.id }, token: TOKEN })),
      ).toStrictEqual(Exit.fail(new PublicLinkNotShareableError({ reason: "no_decision" })));
    }).pipe(Effect.provide(TestLayer)),
  );
});

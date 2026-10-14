import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { BRUNO_MEMBER_ID } from "@reintersect/database/seedIds";
import { PublicLinkNotShareableError } from "@reintersect/effect/errors";
import {
  CIRCLE_AGENT_ACTOR_ID,
  connectViewQuoteKey,
  getPublicLinkPermalink,
} from "@reintersect/effect/schema";
import { shareUrl } from "@reintersect/effect/utils";
import { Cause, Effect, Equal, Exit, Option } from "effect";
import { createServerTestLayer, seedDecision } from "#__test__/index";
import { BRUNO_OWNER_FABIA_MEMBER, seedInternalCircle } from "#connect/testFixtures";
import { minutesAfterBase } from "#connect/viewTestFixtures";
import {
  documentOf,
  paragraph,
  replyQuote,
  seedChatConversation,
  seedChatMessage,
  text,
} from "./chatTestFixtures";
import { buildDecisionSnapshot } from "./decision";

const TestLayer = createServerTestLayer({ seed: true });

const TOKEN = "d".repeat(43);

const PAGE_URL = getPublicLinkPermalink({ origin: shareUrl, kind: "decision", token: TOKEN });

const failureTag = (exit: Exit.Exit<unknown, { readonly _tag: string }>) =>
  Exit.match(exit, {
    onSuccess: () => null,
    onFailure: (cause) =>
      Option.getOrNull(Option.map(Cause.failureOption(cause), ({ _tag }) => _tag)),
  });

interface SeedDecidedConversationOptions {
  readonly authorId: string;
  readonly text: string;
  readonly internal?: boolean;
}

const seedDecidedConversation = Effect.fn("test.seedDecidedConversation")(function* ({
  authorId,
  text: body,
  internal = false,
}: SeedDecidedConversationOptions) {
  const db = yield* PrismaService;

  const teamId = yield* seedInternalCircle(BRUNO_OWNER_FABIA_MEMBER);
  const postId = yield* seedChatConversation({
    teamId,
    title: "Pricing page",
    createdAt: minutesAfterBase(0),
  });
  const messageId = yield* seedChatMessage({
    teamId,
    postId,
    authorId,
    createdAt: minutesAfterBase(1),
    text: body,
    internal,
  });
  const decisionId = yield* seedDecision({
    postId,
    titleText: "Annual plans only",
    createdAt: minutesAfterBase(2),
  });

  yield* db.teamMessageBoardPostDecision.update({
    where: { id: decisionId },
    data: {
      document: documentOf(
        paragraph(text("We sell annual plans only.")),
        replyQuote(messageId, "annual plans"),
      ),
    },
  });

  return { teamId, postId, messageId, decisionId };
});

const seedImportedAuthor = Effect.fn("test.seedImportedAuthor")(function* (displayName: string) {
  const db = yield* PrismaService;

  const actor = yield* db.actor.create({ data: { id: createId(), kind: "imported", displayName } });

  return actor.id;
});

describe("public decision snapshot for a conversation Reintersect made from chat", () => {
  it.effect("shares the Decision of a conversation made only of imported messages", () =>
    Effect.gen(function* () {
      const authorId = yield* seedImportedAuthor("Priya Raman");
      const { postId, messageId, decisionId } = yield* seedDecidedConversation({
        authorId,
        text: "Last year we ran annual plans and churn halved.",
      });

      const { payload, media } = yield* buildDecisionSnapshot({ link: { postId }, token: TOKEN });

      expect(payload.decision).toMatchObject({
        id: decisionId,
        title: "Annual plans only",
        url: PAGE_URL,
      });
      expect(payload.post).toMatchObject({
        title: "Pricing page",
        author: { id: CIRCLE_AGENT_ACTOR_ID, kind: "agent" },
      });
      expect(payload.resources.decisions[decisionId]).toMatchObject({
        title: "Annual plans only",
        status: "current",
        owners: [],
      });
      expect(
        payload.resources.quotes[connectViewQuoteKey({ kind: "reply", id: messageId })],
      ).toMatchObject({
        visible: true,
        authorName: "Priya Raman",
        viewerPath: "",
        content: null,
      });
      expect(payload.resources.decisions[decisionId]?.document).toMatchObject({
        content: [
          { type: "paragraph" },
          { type: "quote", attrs: { source: { kind: "reply", id: messageId } } },
        ],
      });
      expect(media).toStrictEqual([]);
      expect(JSON.stringify(payload)).not.toContain("churn halved");
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("shares the Decision when the only message is Reintersect's own answer", () =>
    Effect.gen(function* () {
      const { postId, decisionId } = yield* seedDecidedConversation({
        authorId: CIRCLE_AGENT_ACTOR_ID,
        text: "Annual plans cut churn in every cohort I checked.",
      });

      const { payload } = yield* buildDecisionSnapshot({ link: { postId }, token: TOKEN });

      expect(payload.decision.id).toBe(decisionId);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("refuses the Decision of a conversation whose only messages are internal", () =>
    Effect.gen(function* () {
      const { postId } = yield* seedDecidedConversation({
        authorId: BRUNO_MEMBER_ID,
        text: "Counsel wants annual plans only.",
        internal: true,
      });

      const exit = yield* Effect.exit(buildDecisionSnapshot({ link: { postId }, token: TOKEN }));

      expect(failureTag(exit)).toBe("NotFoundError");
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("leaves an internal message out of a Decision that quotes it", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { teamId, postId, messageId, decisionId } = yield* seedDecidedConversation({
        authorId: BRUNO_MEMBER_ID,
        text: "Annual plans it is.",
      });
      const internal = yield* seedChatMessage({
        teamId,
        postId,
        authorId: BRUNO_MEMBER_ID,
        createdAt: minutesAfterBase(3),
        text: "Counsel wants annual plans only.",
        internal: true,
      });

      yield* db.teamMessageBoardPostDecision.update({
        where: { id: decisionId },
        data: {
          document: documentOf(
            replyQuote(messageId, "Annual plans"),
            replyQuote(internal, "Counsel wants"),
          ),
        },
      });

      const { payload } = yield* buildDecisionSnapshot({ link: { postId }, token: TOKEN });
      const { quotes } = payload.resources;

      expect(quotes[connectViewQuoteKey({ kind: "reply", id: messageId })]).toMatchObject({
        visible: true,
      });
      expect(quotes[connectViewQuoteKey({ kind: "reply", id: internal })]).toBeUndefined();
      expect(JSON.stringify(payload)).not.toContain("Counsel wants annual plans only.");
      expect(JSON.stringify(payload)).not.toContain(internal);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("refuses a conversation with no Decision and one merged into another", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const teamId = yield* seedInternalCircle(BRUNO_OWNER_FABIA_MEMBER);
      const undecided = yield* seedChatConversation({
        teamId,
        title: "Trial length",
        createdAt: minutesAfterBase(0),
      });

      yield* seedChatMessage({
        teamId,
        postId: undecided,
        authorId: BRUNO_MEMBER_ID,
        createdAt: minutesAfterBase(1),
        text: "Fourteen days?",
      });

      const merged = yield* seedDecidedConversation({
        authorId: BRUNO_MEMBER_ID,
        text: "Annual plans it is.",
      });

      yield* db.teamMessageBoardPost.update({
        where: { id: merged.postId },
        data: { mergedIntoPostId: undecided },
      });

      const noDecision = yield* Effect.exit(
        buildDecisionSnapshot({ link: { postId: undecided }, token: TOKEN }),
      );
      const mergedAway = yield* Effect.exit(
        buildDecisionSnapshot({ link: { postId: merged.postId }, token: TOKEN }),
      );

      expect(
        Equal.equals(
          noDecision,
          Exit.fail(new PublicLinkNotShareableError({ reason: "no_decision" })),
        ),
      ).toBe(true);
      expect(failureTag(mergedAway)).toBe("NotFoundError");
    }).pipe(Effect.provide(TestLayer)),
  );
});

import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import {
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database/seedIds";
import { createUlid } from "@reintersect/database/ulid";
import {
  PublicLinkNotShareableError,
  PublicLinkUnavailableError,
} from "@reintersect/effect/errors";
import {
  CIRCLE_AGENT_ACTOR_ID,
  connectViewMentionKey,
  connectViewQuoteKey,
  formatChatMessagePermalinkHash,
  getPublicLinkPermalink,
  publicLinkFilePath,
} from "@reintersect/effect/schema";
import { shareUrl } from "@reintersect/effect/utils";
import { Array, Effect, Equal, Exit } from "effect";
import { createServerTestLayer, seedConversation, seedDecision } from "#__test__/index";
import { BRUNO_OWNER_FABIA_MEMBER, seedInternalCircle } from "#connect/testFixtures";
import {
  minutesAfterBase,
  paragraphDocument,
  seedPost,
  seedThreadEvent,
} from "#connect/viewTestFixtures";
import { buildChatConversationSnapshot } from "./chatConversation";
import { PUBLIC_CHAT_MESSAGE_LIMIT } from "./chatRows";
import {
  agentBlock,
  documentOf,
  paragraph,
  postMention,
  replyQuote,
  seedChatConversation,
  seedChatMessage,
  seedConversationCall,
  seedConversationEvent,
  seedMessageFile,
  text,
  uploadNode,
} from "./chatTestFixtures";

const TestLayer = createServerTestLayer({ seed: true });

const TOKEN = "c".repeat(43);

const PAGE_URL = getPublicLinkPermalink({
  origin: shareUrl,
  kind: "chatConversation",
  token: TOKEN,
});

const wholeLink = (postId: string) => ({
  postId,
  organizationId: REINTERSECT_ORG_ID,
  shape: "whole" as const,
});

const outcomeLink = (postId: string) => ({
  postId,
  organizationId: REINTERSECT_ORG_ID,
  shape: "outcome" as const,
});

describe("public chat conversation snapshot", () => {
  it.effect("freezes a conversation Reintersect made, with its cards and nothing private", () =>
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
      const postId = yield* seedChatConversation({
        teamId,
        title: "Pricing page",
        createdAt: minutesAfterBase(0),
      });
      const question = yield* seedChatMessage({
        teamId,
        postId,
        authorId: FABIA_MEMBER_ID,
        createdAt: minutesAfterBase(1),
        text: "Does Thursday work for the pricing change?",
      });

      yield* seedChatMessage({
        teamId,
        postId,
        authorId: BRUNO_MEMBER_ID,
        createdAt: minutesAfterBase(2),
        text: "Internal note",
        internal: true,
      });

      const answer = yield* seedChatMessage({
        teamId,
        postId,
        authorId: BRUNO_MEMBER_ID,
        createdAt: minutesAfterBase(3),
        text: "Thursday works",
        replyToMessageId: question,
      });
      const file = yield* seedMessageFile({
        messageId: answer,
        teamId,
        fileName: "pricing.pdf",
        mimeType: "application/pdf",
      });

      yield* db.teamMessageBoardPostComment.update({
        where: { id: answer },
        data: {
          content: documentOf(
            paragraph(
              text("Thursday works. See "),
              postMention(privatePost.id, "Acquisition shortlist"),
            ),
            replyQuote(question, "Does Thursday work"),
            uploadNode("file", file.id),
          ),
        },
      });

      const runId = yield* seedConversation({
        memberId: BRUNO_MEMBER_ID,
        lastMessageAt: minutesAfterBase(4),
        hasError: true,
        purpose: "execute",
      });

      yield* db.memberAgentConversation.update({
        where: { id: runId },
        data: { title: "Update the pricing table" },
      });

      const fromReintersect = yield* seedChatMessage({
        teamId,
        postId,
        authorId: CIRCLE_AGENT_ACTOR_ID,
        createdAt: minutesAfterBase(4),
        text: "On it.",
        content: documentOf(paragraph(text("On it.")), agentBlock("run", runId)),
      });
      const callId = yield* seedConversationCall({
        teamId,
        postId,
        title: "Pricing sync",
        startedAt: minutesAfterBase(5),
      });

      yield* seedConversationEvent({
        postId,
        kind: "callStarted",
        createdAt: minutesAfterBase(5),
        callId,
      });

      const decisionId = yield* seedDecision({
        postId,
        titleText: "Ship on Thursday",
        createdAt: minutesAfterBase(6),
      });

      yield* seedThreadEvent({
        postId,
        kind: "postResolved",
        createdAt: minutesAfterBase(6),
        actorMemberId: BRUNO_MEMBER_ID,
        decisionId,
      });
      yield* db.conversationCard.update({
        where: { id: postId },
        data: {
          phase: "decided",
          engaged: true,
          whereStands: "Thursday is agreed. Support still needs a heads-up.",
          lineShown: true,
          agreedStatement: "Ship the pricing change on Thursday.",
          agreedAt: minutesAfterBase(3),
          agreedMessageId: answer,
          agreedEvidenceMessageIds: [question],
          openQuestions: [{ messageId: question, askedBy: FABIA_MEMBER_ID, addressedTo: null }],
          lastMessageAt: minutesAfterBase(4),
          members: {
            create: [
              { teamId, memberId: BRUNO_MEMBER_ID, participant: true, messageCount: 1 },
              { teamId, memberId: FABIA_MEMBER_ID, participant: true, messageCount: 1 },
            ],
          },
        },
      });

      const { payload, media } = yield* buildChatConversationSnapshot({
        link: wholeLink(postId),
        token: TOKEN,
      });
      const items = payload.shape === "whole" ? payload.items : [];

      expect(payload).toMatchObject({ shape: "whole", opening: null, omitted: 0 });
      expect(items).toMatchObject([
        { _tag: "message", id: question, replyTo: null, cards: [] },
        {
          _tag: "message",
          id: answer,
          fileIds: [file.id],
          replyTo: {
            _tag: "message",
            messageId: question,
            snippet: "Does Thursday work for the pricing change?",
            attachmentCount: 0,
            onPage: true,
          },
        },
        { _tag: "agreed", statement: "Ship the pricing change on Thursday." },
        {
          _tag: "message",
          id: fromReintersect,
          author: { id: CIRCLE_AGENT_ACTOR_ID, kind: "agent" },
          content: documentOf(paragraph(text("On it."))),
          cards: [{ kind: "run", title: "Update the pricing table", state: "failed" }],
        },
        {
          _tag: "call",
          id: callId,
          title: "Pricing sync",
          durationSeconds: 1500,
          participantCount: 0,
        },
        { _tag: "decision", decisionId, title: "Ship on Thursday" },
      ]);
      expect(payload.card).toMatchObject({
        id: postId,
        title: "Pricing page",
        whereStands: "Thursday is agreed. Support still needs a heads-up.",
        lineShown: true,
        status: { phase: "decided", engaged: true, label: null, icon: null, waitingOn: [] },
        agreed: {
          statement: "Ship the pricing change on Thursday.",
          by: [{ id: BRUNO_MEMBER_ID }, { id: FABIA_MEMBER_ID }],
        },
        decision: { id: decisionId, title: "Ship on Thursday", url: `${PAGE_URL}#decision` },
        openQuestions: [
          {
            messageId: question,
            askedBy: { id: FABIA_MEMBER_ID },
            text: "Does Thursday work for the pricing change?",
          },
        ],
        startedBy: { id: CIRCLE_AGENT_ACTOR_ID, kind: "agent" },
        messageCount: 3,
      });
      expect(Array.map(payload.card.people, ({ id }) => id).sort()).toStrictEqual(
        [BRUNO_MEMBER_ID, FABIA_MEMBER_ID].sort(),
      );
      expect(
        payload.resources.quotes[connectViewQuoteKey({ kind: "reply", id: question })],
      ).toMatchObject({ visible: true, viewerPath: formatChatMessagePermalinkHash(question) });
      expect(payload.resources.decisions[decisionId]).toMatchObject({
        title: "Ship on Thursday",
        status: "current",
      });
      expect(payload.resources.files[file.id]).toMatchObject({
        kind: "file",
        name: "pricing.pdf",
        url: expect.stringContaining(publicLinkFilePath({ token: TOKEN, fileId: file.id })),
      });
      expect(media).toStrictEqual([
        { fileId: file.id, kind: "file", name: "pricing.pdf", size: 1024, messageId: answer },
      ]);

      const serialized = JSON.stringify(payload);

      expect(serialized).not.toContain("Internal note");
      expect(serialized).not.toContain(privatePost.id);
      expect(serialized).not.toContain("Acquisition shortlist");
      expect(serialized).not.toContain("Margins are the real blocker");
      expect(serialized).not.toContain(runId);
      expect(serialized).not.toContain("agentBlock");
      expect(serialized).not.toContain("/connect/");
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("shows what a person wrote to open a conversation, on the whole shape only", () =>
    Effect.gen(function* () {
      const teamId = yield* seedInternalCircle(BRUNO_OWNER_FABIA_MEMBER);
      const postId = yield* seedChatConversation({
        teamId,
        title: "Launch plan",
        createdAt: minutesAfterBase(0),
        authorId: BRUNO_MEMBER_ID,
        content: paragraphDocument("Kick-off notes"),
      });
      const reply = yield* seedChatMessage({
        teamId,
        postId,
        authorId: FABIA_MEMBER_ID,
        createdAt: minutesAfterBase(1),
        text: "Friday works",
      });

      const whole = yield* buildChatConversationSnapshot({ link: wholeLink(postId), token: TOKEN });
      const outcome = yield* buildChatConversationSnapshot({
        link: outcomeLink(postId),
        token: TOKEN,
      });

      expect(whole.payload).toMatchObject({
        shape: "whole",
        opening: {
          author: { id: BRUNO_MEMBER_ID },
          content: paragraphDocument("Kick-off notes"),
          fileIds: [],
        },
        items: [{ _tag: "message", id: reply }],
        card: { startedBy: { id: BRUNO_MEMBER_ID, kind: "member" }, messageCount: 1 },
      });
      expect(
        whole.payload.resources.mentions[connectViewMentionKey({ itemType: "post", id: postId })],
      ).toMatchObject({ kind: "post", title: "Launch plan", viewerPath: "" });
      expect(Object.keys(outcome.payload).sort()).toStrictEqual(["card", "resources", "shape"]);
      expect(outcome.payload.card).toMatchObject({ title: "Launch plan", messageCount: 1 });
      expect(JSON.stringify(outcome.payload)).not.toContain("Kick-off notes");
      expect(JSON.stringify(outcome.payload)).not.toContain("Friday works");
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("says a Discussing conversation has not earned its status until it is engaged", () =>
    Effect.gen(function* () {
      const teamId = yield* seedInternalCircle(BRUNO_OWNER_FABIA_MEMBER);
      const postId = yield* seedChatConversation({
        teamId,
        title: "Launch plan",
        createdAt: minutesAfterBase(0),
        authorId: BRUNO_MEMBER_ID,
      });

      yield* seedChatMessage({
        teamId,
        postId,
        authorId: FABIA_MEMBER_ID,
        createdAt: minutesAfterBase(1),
        text: "Friday works",
      });

      const { payload } = yield* buildChatConversationSnapshot({
        link: outcomeLink(postId),
        token: TOKEN,
      });

      expect(payload.card.status).toStrictEqual({
        phase: "discussing",
        engaged: false,
        label: null,
        icon: null,
        waitingOn: [],
      });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("carries an outcome's Agreed statement, open questions and Decision, no messages", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const teamId = yield* seedInternalCircle(BRUNO_OWNER_FABIA_MEMBER);
      const postId = yield* seedChatConversation({
        teamId,
        title: "Pricing page",
        createdAt: minutesAfterBase(0),
      });
      const question = yield* seedChatMessage({
        teamId,
        postId,
        authorId: FABIA_MEMBER_ID,
        createdAt: minutesAfterBase(1),
        text: "Who tells support? Also the salary bands for 2027 are in the sheet.",
      });
      const agreement = yield* seedChatMessage({
        teamId,
        postId,
        authorId: BRUNO_MEMBER_ID,
        createdAt: minutesAfterBase(2),
        text: "Agreed, Thursday it is. The rest of this message is not quoted anywhere.",
      });
      const hidden = yield* seedChatMessage({
        teamId,
        postId,
        authorId: BRUNO_MEMBER_ID,
        createdAt: minutesAfterBase(3),
        text: "Is legal fine with this?",
        internal: true,
      });
      const decisionId = yield* seedDecision({
        postId,
        titleText: "Ship on Thursday",
        createdAt: minutesAfterBase(4),
      });

      yield* db.teamMessageBoardPostDecision.update({
        where: { id: decisionId },
        data: {
          document: documentOf(
            replyQuote(agreement, "Agreed, Thursday"),
            replyQuote(hidden, "Is legal fine"),
          ),
        },
      });
      yield* db.conversationCard.update({
        where: { id: postId },
        data: {
          phase: "waiting",
          engaged: true,
          agreedStatement: "Ship on Thursday.",
          agreedAt: minutesAfterBase(2),
          agreedMessageId: agreement,
          openQuestions: [
            { messageId: question, askedBy: FABIA_MEMBER_ID, addressedTo: null },
            { messageId: hidden, askedBy: BRUNO_MEMBER_ID, addressedTo: null },
          ],
          members: {
            create: [
              { teamId, memberId: BRUNO_MEMBER_ID, participant: true },
              { teamId, memberId: FABIA_MEMBER_ID, participant: false, waitingOn: true },
            ],
          },
        },
      });

      const { payload, media } = yield* buildChatConversationSnapshot({
        link: outcomeLink(postId),
        token: TOKEN,
      });

      expect(payload.shape).toBe("outcome");
      expect(payload.card).toMatchObject({
        status: { phase: "waiting", engaged: true, waitingOn: [{ id: FABIA_MEMBER_ID }] },
        agreed: { statement: "Ship on Thursday.", by: [{ id: BRUNO_MEMBER_ID }] },
        decision: { id: decisionId, url: `${PAGE_URL}#decision` },
        openQuestions: [
          { messageId: question, askedBy: { id: FABIA_MEMBER_ID }, text: "Who tells support?" },
        ],
        people: [{ id: BRUNO_MEMBER_ID }],
        messageCount: 2,
      });
      expect(
        payload.resources.quotes[connectViewQuoteKey({ kind: "reply", id: agreement })],
      ).toMatchObject({ visible: true, viewerPath: "", content: null });
      expect(
        payload.resources.quotes[connectViewQuoteKey({ kind: "reply", id: hidden })],
      ).toBeUndefined();
      expect(payload.resources.decisions[decisionId]?.document).toMatchObject({
        content: [
          { type: "quote", attrs: { source: { kind: "reply", id: agreement } } },
          { type: "blockquote" },
        ],
      });
      expect(media).toStrictEqual([]);

      const serialized = JSON.stringify(payload);

      expect(serialized).toContain("Agreed, Thursday");
      expect(serialized).not.toContain("The rest of this message is not quoted anywhere");
      expect(serialized).not.toContain("salary bands");
      expect(serialized).not.toContain("Is legal fine");
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("keeps the latest messages and counts the earlier ones it leaves out", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const teamId = yield* seedInternalCircle(BRUNO_OWNER_FABIA_MEMBER);
      const postId = yield* seedChatConversation({
        teamId,
        title: "Standup",
        createdAt: minutesAfterBase(0),
      });
      const rows = Array.makeBy(PUBLIC_CHAT_MESSAGE_LIMIT + 2, (index) => {
        const createdAt = minutesAfterBase(index + 1);

        return { id: createId(), eventId: createUlid(createdAt.getTime()), createdAt, index };
      });

      yield* db.teamMessageBoardPostComment.createMany({
        data: Array.map(rows, ({ id, createdAt, index }) => ({
          id,
          teamId,
          postId,
          authorId: BRUNO_MEMBER_ID,
          createdAt,
          filing: "explicit" as const,
          content: paragraphDocument(`Update ${index}`),
        })),
      });
      yield* db.teamMessageBoardPostEvent.createMany({
        data: Array.map(rows, ({ id, eventId }) => ({
          id: eventId,
          kind: "reply" as const,
          rootPostId: postId,
          sortPath: eventId,
          replyId: id,
        })),
      });

      const { payload } = yield* buildChatConversationSnapshot({
        link: wholeLink(postId),
        token: TOKEN,
      });
      const items = payload.shape === "whole" ? payload.items : [];

      expect(payload).toMatchObject({ shape: "whole", omitted: 2 });
      expect(payload.card.messageCount).toBe(PUBLIC_CHAT_MESSAGE_LIMIT + 2);
      expect(items).toHaveLength(PUBLIC_CHAT_MESSAGE_LIMIT);
      expect(items[0]?.id).toBe(rows[2]?.id);
      expect(items.at(-1)).toMatchObject({ _tag: "message", id: rows.at(-1)?.id });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("refuses both shapes once no message of a Reintersect-made conversation shows", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const teamId = yield* seedInternalCircle(BRUNO_OWNER_FABIA_MEMBER);
      const postId = yield* seedChatConversation({
        teamId,
        title: "Legal review",
        createdAt: minutesAfterBase(0),
      });
      const hidden = yield* seedChatMessage({
        teamId,
        postId,
        authorId: BRUNO_MEMBER_ID,
        createdAt: minutesAfterBase(1),
        text: "Counsel wants the clause gone",
        internal: true,
      });

      yield* db.conversationCard.update({
        where: { id: postId },
        data: {
          whereStands: "Counsel wants the clause gone.",
          agreedStatement: "Drop the clause.",
          agreedAt: minutesAfterBase(1),
          agreedMessageId: hidden,
        },
      });

      const refused = Exit.fail(new PublicLinkNotShareableError({ reason: "no_conversation" }));
      const outcome = yield* Effect.exit(
        buildChatConversationSnapshot({ link: outcomeLink(postId), token: TOKEN }),
      );
      const whole = yield* Effect.exit(
        buildChatConversationSnapshot({ link: wholeLink(postId), token: TOKEN }),
      );

      expect(Equal.equals(outcome, refused)).toBe(true);
      expect(Equal.equals(whole, refused)).toBe(true);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("still shares the outcome of a conversation a person started with no replies", () =>
    Effect.gen(function* () {
      const teamId = yield* seedInternalCircle(BRUNO_OWNER_FABIA_MEMBER);
      const postId = yield* seedChatConversation({
        teamId,
        title: "Launch plan",
        createdAt: minutesAfterBase(0),
        authorId: BRUNO_MEMBER_ID,
        content: paragraphDocument("Kick-off notes"),
      });

      const { payload } = yield* buildChatConversationSnapshot({
        link: outcomeLink(postId),
        token: TOKEN,
      });

      expect(payload).toMatchObject({
        shape: "outcome",
        card: { title: "Launch plan", messageCount: 0, startedBy: { id: BRUNO_MEMBER_ID } },
      });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect(
    "refuses a post with no conversation card and a conversation in another workspace",
    () =>
      Effect.gen(function* () {
        const teamId = yield* seedInternalCircle(BRUNO_OWNER_FABIA_MEMBER);
        const plainPost = yield* seedPost({
          teamId,
          authorId: BRUNO_MEMBER_ID,
          title: "Launch day",
          createdAt: minutesAfterBase(0),
        });
        const postId = yield* seedChatConversation({
          teamId,
          title: "Pricing page",
          createdAt: minutesAfterBase(1),
        });

        const withoutCard = yield* Effect.exit(
          buildChatConversationSnapshot({ link: wholeLink(plainPost.id), token: TOKEN }),
        );
        const otherWorkspace = yield* Effect.exit(
          buildChatConversationSnapshot({
            link: { ...wholeLink(postId), organizationId: SANDBOX_ORG_ID },
            token: TOKEN,
          }),
        );

        expect(withoutCard).toStrictEqual(Exit.fail(new PublicLinkUnavailableError()));
        expect(otherWorkspace).toStrictEqual(Exit.fail(new PublicLinkUnavailableError()));
      }).pipe(Effect.provide(TestLayer)),
  );
});

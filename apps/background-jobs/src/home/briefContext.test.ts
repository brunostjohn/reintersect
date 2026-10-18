import type { HomeBriefEvent } from "@reintersect/effect/schema";
import { describe, expect, it } from "@effect/vitest";
import { BRUNO_MEMBER_ID, FABIA_MEMBER_ID, PrismaService } from "@reintersect/database";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect } from "effect";
import { seedChatCircle, seedChatConversation } from "#ai/tools/circleChat/testFixtures";
import {
  BRIEF_CONTEXT_DECISION_MAX,
  BRIEF_CONTEXT_RECENT_MESSAGES,
  BRIEF_CONTEXT_TEXT_MAX,
  loadHomeBriefContext,
} from "#home/briefContext";

const ENDED_AT = new Date("2031-01-11T08:00:00.000Z");

const BEFORE = new Date("2031-01-10T18:00:00.000Z");

const AFTER = new Date("2031-01-11T09:00:00.000Z");

const event = (postId: string, messageIds: ReadonlyArray<string> = []): HomeBriefEvent => ({
  _tag: "decided",
  id: `${postId}-event`,
  title: "Design outreach",
  postId,
  circleId: null,
  circleName: "Product",
  at: BEFORE.getTime(),
  actorName: null,
  messageId: messageIds[0] ?? null,
  participantIds: [],
  messageCount: messageIds.length,
  messageIds,
  agentKind: null,
});

const seedPost = Effect.fn("test.briefContext.post")(function* (memberIds = [BRUNO_MEMBER_ID]) {
  const teamId = yield* seedChatCircle({ slug: `brief-${memberIds.join("-")}`, memberIds });
  const postId = `${teamId}-post`;

  yield* seedChatConversation({ teamId, id: postId, title: "Design outreach", minute: 0 });

  return { postId, teamId };
});

interface MessageOptions {
  readonly postId: string;
  readonly text: string;
  readonly createdAt?: Date;
  readonly internal?: boolean;
  readonly editedAt?: Date;
}

const seedMessage = Effect.fn("test.briefContext.message")(function* ({
  postId,
  text,
  createdAt = BEFORE,
  internal = false,
  editedAt,
}: MessageOptions) {
  const db = yield* PrismaService;

  const message = yield* db.teamMessageBoardPostComment.create({
    data: {
      postId,
      authorId: BRUNO_MEMBER_ID,
      content: textDocument(text),
      createdAt,
      editedAt,
      internal,
    },
    select: { id: true },
  });

  return message.id;
});

interface DecisionOptions {
  readonly postId: string;
  readonly summary?: string;
  readonly at?: Date;
}

const seedDecision = Effect.fn("test.briefContext.decision")(function* ({
  postId,
  summary = "Talk to the designer about overcoming adoption resistance.",
  at = BEFORE,
}: DecisionOptions) {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPostDecisionRun.create({
    data: { id: `${postId}-run`, postId, status: "published" },
  });
  const decision = yield* db.teamMessageBoardPostDecision.create({
    data: {
      postId,
      sourceRunId: `${postId}-run`,
      titleText: "Speak to the designer",
      summaryText: summary,
      document: textDocument(summary),
      createdAt: at,
      updatedAt: at,
    },
    select: { id: true },
  });
  yield* db.teamMessageBoardPost.update({
    where: { id: postId },
    data: { currentDecisionId: decision.id },
  });
});

const load = (events: ReadonlyArray<HomeBriefEvent>) =>
  loadHomeBriefContext({ memberId: BRUNO_MEMBER_ID, events, endedAt: ENDED_AT });

const withDbs = <Value, Error, Requirements>(effect: Effect.Effect<Value, Error, Requirements>) =>
  effect.pipe(Effect.provide(createAllDbsLayer({ seed: true })));

describe("home brief conversation evidence", () => {
  it.effect("loads the Decision, current state, agreement and supporting messages", () =>
    withDbs(
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { postId } = yield* seedPost();
        const messageId = yield* seedMessage({ postId, text: "We should speak to the designer." });
        yield* seedDecision({ postId });
        yield* db.conversationCard.update({
          where: { id: postId },
          data: {
            phase: "decided",
            whereStands: "Outreach is proposed, not arranged.",
            agreedStatement: "Learn from the designer's adoption approach.",
            agreedMessageId: messageId,
            updatedAt: BEFORE,
          },
        });

        const context = yield* load([event(postId, [messageId])]);

        expect(context).toMatchObject([
          {
            postId,
            state: {
              phase: "decided",
              whereStands: "Outreach is proposed, not arranged.",
              agreedStatement: "Learn from the designer's adoption approach.",
            },
            decision: {
              title: "Speak to the designer",
              summary: "Talk to the designer about overcoming adoption resistance.",
              recordedAt: BEFORE.toISOString(),
            },
            messages: [{ text: "We should speak to the designer.", at: BEFORE.toISOString() }],
          },
        ]);
        expect(context[0]?.messages[0]?.author).toContain("Bruno");
      }),
    ),
  );

  it.effect("excludes inaccessible, disabled and merged conversations", () =>
    withDbs(
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const hidden = yield* seedPost([FABIA_MEMBER_ID]);
        const disabled = yield* seedPost([BRUNO_MEMBER_ID, FABIA_MEMBER_ID]);
        const merged = yield* seedPost();
        yield* db.teamMember.updateMany({
          where: { teamId: disabled.teamId, memberId: BRUNO_MEMBER_ID },
          data: { disabled: true },
        });
        yield* db.teamMessageBoardPost.update({
          where: { id: merged.postId },
          data: { mergedIntoPostId: hidden.postId },
        });

        const context = yield* load([
          event(hidden.postId),
          event(disabled.postId),
          event(merged.postId),
        ]);

        expect(context).toEqual([]);
      }),
    ),
  );

  it.effect("omits internal, future and later-edited messages and newer snapshots", () =>
    withDbs(
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { postId } = yield* seedPost();
        const allowed = yield* seedMessage({ postId, text: "Still discussing." });
        const internal = yield* seedMessage({ postId, text: "Private diagnostic", internal: true });
        const future = yield* seedMessage({ postId, text: "Later answer", createdAt: AFTER });
        const edited = yield* seedMessage({ postId, text: "Later edit", editedAt: AFTER });
        yield* seedDecision({ postId, at: AFTER });
        yield* db.conversationCard.update({
          where: { id: postId },
          data: { whereStands: "Newer result", updatedAt: AFTER },
        });

        const context = yield* load([event(postId, [allowed, internal, future, edited])]);

        expect(context).toMatchObject([
          { state: null, decision: null, messages: [{ text: "Still discussing." }] },
        ]);
        expect(context[0]?.messages).toHaveLength(1);
      }),
    ),
  );

  it.effect("keeps older cited evidence alongside a bounded recent exchange", () =>
    withDbs(
      Effect.gen(function* () {
        const { postId } = yield* seedPost();
        const { postId: otherPostId } = yield* seedPost([BRUNO_MEMBER_ID, FABIA_MEMBER_ID]);
        const old = yield* seedMessage({ postId, text: "The original agreement" });
        const elsewhere = yield* seedMessage({ postId: otherPostId, text: "Different topic" });
        yield* Effect.forEach(Array.range(1, 8), (index) =>
          seedMessage({
            postId,
            text: `Follow-up ${index}`,
            createdAt: new Date(BEFORE.getTime() + index * 60_000),
          }),
        );

        const context = yield* load([event(postId, [old, elsewhere]), event(otherPostId)]);
        const messages = context.find((entry) => entry.postId === postId)?.messages;

        expect(messages?.map(({ text }) => text)).toEqual([
          "The original agreement",
          "Follow-up 5",
          "Follow-up 6",
          "Follow-up 7",
          "Follow-up 8",
        ]);
        expect(messages).toHaveLength(BRIEF_CONTEXT_RECENT_MESSAGES + 1);
      }),
    ),
  );

  it.effect("bounds long snapshots, Decisions and snippets", () =>
    withDbs(
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { postId } = yield* seedPost();
        yield* seedDecision({ postId, summary: "s".repeat(5000) });
        yield* seedMessage({ postId, text: "m".repeat(5000) });
        yield* db.conversationCard.update({
          where: { id: postId },
          data: { whereStands: "w".repeat(5000), updatedAt: BEFORE },
        });

        const context = yield* load([event(postId)]);

        expect(context[0]?.state?.whereStands).toHaveLength(BRIEF_CONTEXT_TEXT_MAX);
        expect(context[0]?.decision?.summary).toHaveLength(BRIEF_CONTEXT_DECISION_MAX);
        expect(context[0]?.messages[0]?.text).toHaveLength(BRIEF_CONTEXT_TEXT_MAX);
      }),
    ),
  );

  it.effect("renders rich-text mentions as labels without exposing their IDs", () =>
    withDbs(
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { postId } = yield* seedPost();
        yield* db.teamMessageBoardPostComment.create({
          data: {
            postId,
            authorId: BRUNO_MEMBER_ID,
            content: {
              type: "doc",
              content: [
                {
                  type: "paragraph",
                  content: [
                    {
                      type: "mention",
                      attrs: { itemType: "person", id: FABIA_MEMBER_ID, text: "Fabia" },
                    },
                    { type: "text", text: " will follow up on " },
                    {
                      type: "mention",
                      attrs: { itemType: "post", id: postId, text: "Design outreach" },
                    },
                  ],
                },
              ],
            },
            createdAt: BEFORE,
          },
        });

        const context = yield* load([event(postId)]);
        const text = context[0]?.messages[0]?.text;

        expect(text).toContain("Fabia");
        expect(text).toContain("Design outreach");
        expect(text).not.toContain(FABIA_MEMBER_ID);
        expect(text).not.toContain(postId);
      }),
    ),
  );
});

import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { STRONG_PROPOSAL_MIN } from "@reintersect/chat-structuring/status";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { deterministicUlid } from "@reintersect/database/ulid";
import { Array, Effect, Option, Order, pipe } from "effect";
import { createAllDbsLayer, runZQL, seedDecision, validParagraphContent } from "#__test__/index";
import { circleChatQueries, RECENT_CARDS_LIMIT } from "#queries/circleChat";

interface CircleCtx {
  memberId: string;
  orgId: string;
  userId: string;
}

const brunoCtx = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };
const fabiaCtx = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };

const SENT_AT = Date.UTC(2026, 9, 9, 9, 0);

interface SeedStreamOptions {
  teamId: string;
  label: string;
  count: number;
}

const seedStream = Effect.fn("test.seedStream")(function* ({
  teamId,
  label,
  count,
}: SeedStreamOptions) {
  const db = yield* PrismaService;

  const rows = Array.makeBy(count, (index) => ({
    entryId: deterministicUlid(SENT_AT + index * 1000, `${label}-${index}`),
    messageId: `${label}-message-${index}`,
  }));

  yield* db.teamMessageBoardPostComment.createMany({
    data: Array.map(rows, ({ messageId }) => ({
      id: messageId,
      teamId,
      filing: "pending" as const,
      authorId: BRUNO_MEMBER_ID,
      content: validParagraphContent,
    })),
  });
  yield* db.circleStreamEntry.createMany({
    data: Array.map(Array.reverse(rows), ({ entryId, messageId }) => ({
      id: entryId,
      teamId,
      kind: "message" as const,
      messageId,
    })),
  });

  return Array.map(rows, ({ entryId }) => entryId);
});

interface SeedMember {
  memberId: string;
  waitingOn: boolean;
}

interface SeedConversationOptions {
  teamId: string;
  label: string;
  lastMessageAt: number;
  members: ReadonlyArray<SeedMember>;
}

const seedConversation = Effect.fn("test.seedConversation")(function* ({
  teamId,
  label,
  lastMessageAt,
  members,
}: SeedConversationOptions) {
  const db = yield* PrismaService;
  const postId = `circle-chat-${label}`;

  yield* db.teamMessageBoardPost.create({
    data: {
      id: postId,
      teamId,
      title: validParagraphContent,
      content: validParagraphContent,
      authorId: BRUNO_MEMBER_ID,
      fromChat: true,
    },
  });
  yield* db.conversationCard.create({
    data: { id: postId, teamId, titleText: label, lastMessageAt: new Date(lastMessageAt) },
  });
  yield* db.conversationMember.createMany({
    data: Array.map(members, ({ memberId, waitingOn }) => ({
      teamId,
      postId,
      memberId,
      participant: true,
      waitingOn,
    })),
  });

  return postId;
});

interface StreamOptions {
  ctx: CircleCtx;
  teamId: string;
  dir?: "forward" | "backward";
  after?: string;
}

const streamIds = ({ ctx, teamId, dir = "forward", after }: StreamOptions) =>
  runZQL(
    circleChatQueries.stream.fn({
      args: { teamId, dir, limit: 50, start: after === undefined ? null : { id: after } },
      ctx,
    }),
  ).pipe(Effect.map(Array.map(({ id }) => id)));

interface ConversationsOptions {
  ctx: CircleCtx;
  teamId: string;
  tab: "all" | "needsMe";
}

const conversationIds = ({ ctx, teamId, tab }: ConversationsOptions) =>
  runZQL(
    circleChatQueries.conversations.fn({
      args: { teamId, tab, dir: "backward", limit: 50, start: null },
      ctx,
    }),
  ).pipe(Effect.map(Array.map(({ id }) => id)));

const cardFor = (ctx: CircleCtx, args: { teamId: string; postId: string }) =>
  runZQL(circleChatQueries.card.fn({ args, ctx }));

const relatedCardFor = (ctx: CircleCtx, postId: string) =>
  runZQL(circleChatQueries.relatedCard.fn({ args: { postId }, ctx }));

const streamCardFor = (ctx: CircleCtx, args: { teamId: string; postId: string }) =>
  runZQL(circleChatQueries.streamCard.fn({ args, ctx }));

const membershipFor = (ctx: CircleCtx, teamId: string) =>
  runZQL(circleChatQueries.membership.fn({ args: { teamId }, ctx }));

interface SeedPaneReplyOptions {
  teamId: string;
  label: string;
}

const seedPaneReply = Effect.fn("test.seedPaneReply")(function* ({
  teamId,
  label,
}: SeedPaneReplyOptions) {
  const db = yield* PrismaService;

  const postId = yield* seedConversation({
    teamId,
    label,
    lastMessageAt: SENT_AT,
    members: [{ memberId: BRUNO_MEMBER_ID, waitingOn: false }],
  });
  const replyId = `${label}-reply`;
  const eventId = deterministicUlid(SENT_AT, `${label}-event`);

  yield* db.teamMessageBoardPostComment.create({
    data: {
      id: replyId,
      postId,
      teamId,
      authorId: BRUNO_MEMBER_ID,
      content: validParagraphContent,
    },
  });
  yield* db.teamMessageBoardPostEvent.create({
    data: { id: eventId, kind: "reply", rootPostId: postId, sortPath: eventId, replyId },
  });

  return { postId, replyId, eventId };
});

interface PaneEventOptions {
  ctx: CircleCtx;
  teamId: string;
  postId: string;
  rowKey: string;
}

const paneEventFor = ({ ctx, ...args }: PaneEventOptions) =>
  runZQL(circleChatQueries.paneEvent.fn({ args, ctx }));

const seedPaneDecision = Effect.fn("test.seedPaneDecision")(function* ({
  teamId,
  label,
}: SeedPaneReplyOptions) {
  const db = yield* PrismaService;

  const { postId } = yield* seedPaneReply({ teamId, label });
  const decisionId = yield* seedDecision({ postId, titleText: `${label} decision` });
  const eventId = deterministicUlid(SENT_AT + 1000, `${label}-resolved`);

  yield* db.teamMessageBoardPostEvent.create({
    data: { id: eventId, kind: "postResolved", rootPostId: postId, sortPath: eventId, decisionId },
  });

  return { postId, decisionId, eventId };
});

interface PaneDecisionEventOptions {
  ctx: CircleCtx;
  teamId: string;
  postId: string;
  decisionId: string;
}

const paneDecisionEventFor = ({ ctx, ...args }: PaneDecisionEventOptions) =>
  runZQL(circleChatQueries.paneDecisionEvent.fn({ args, ctx }));

const conversationFor = (ctx: CircleCtx, args: { teamId: string; postId: string }) =>
  runZQL(circleChatQueries.conversation.fn({ args, ctx }));

const HINT_ANSWER = "The digest window is four hours.";

interface SeedHintOptions {
  replyId: string;
  postId: string | null;
  status: "answered" | "none" | "failed";
}

const seedHint = Effect.fn("test.seedHint")(function* ({
  replyId,
  postId,
  status,
}: SeedHintOptions) {
  const db = yield* PrismaService;

  yield* db.postReplyHint.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      postId,
      replyId,
      status,
      answer: status === "none" ? null : HINT_ANSWER,
      citations: [],
      promptVersion: "test",
      modelId: "test",
    },
  });
});

interface SeedFileOptions {
  teamId: string;
  postId: string;
  label: string;
}

const seedFile = Effect.fn("test.seedFile")(function* ({ teamId, postId, label }: SeedFileOptions) {
  const db = yield* PrismaService;
  const commentId = `${label}-message`;

  yield* db.teamMessageBoardPostComment.create({
    data: {
      id: commentId,
      postId,
      teamId,
      authorId: BRUNO_MEMBER_ID,
      content: validParagraphContent,
    },
  });
  yield* db.fileUpload.create({
    data: {
      id: `${label}-file`,
      fileName: `${label}.png`,
      mimeType: "image/png",
      fileSize: 1024,
      memberId: BRUNO_MEMBER_ID,
      bucket: "uploads",
      objectUrl: `uploads/${label}.png`,
      status: "Uploaded",
      teamId,
      commentId,
    },
  });

  return `${label}-file`;
});

interface FilesOptions {
  ctx: CircleCtx;
  teamId: string;
  type?: "media" | "pdf";
}

const filesFor = ({ ctx, teamId, type }: FilesOptions) =>
  runZQL(
    circleChatQueries.files.fn({
      args: {
        teamId,
        dir: "backward",
        limit: 60,
        start: null,
        ...(type === undefined ? {} : { type }),
      },
      ctx,
    }),
  );

const sandboxContextFor = Effect.fn("test.sandboxContextFor")(function* (userId: string) {
  const db = yield* PrismaService;

  const member = yield* db.member.findFirstOrThrow({
    where: { organizationId: SANDBOX_ORG_ID, userId },
  });

  return { memberId: member.id, orgId: SANDBOX_ORG_ID, userId };
});

describe("circleChat.stream", () => {
  it.effect(
    "pages a circle's stream in entry order, whatever order the rows were written in",
    Effect.fn(
      function* () {
        const entryIds = yield* seedStream({ teamId: ALL_HANDS_TEAM_ID, label: "order", count: 4 });
        const scope = { ctx: fabiaCtx, teamId: ALL_HANDS_TEAM_ID };

        const forward = yield* streamIds(scope);
        const backward = yield* streamIds({ ...scope, dir: "backward" });
        const afterSecond = yield* streamIds({ ...scope, after: entryIds[1] });

        expect(forward).toStrictEqual(entryIds);
        expect(backward).toStrictEqual(Array.reverse(entryIds));
        expect(afterSecond).toStrictEqual(Array.drop(entryIds, 2));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "keeps each circle apart for a member of both circles and for every member of one",
    Effect.fn(
      function* () {
        const allHands = yield* seedStream({ teamId: ALL_HANDS_TEAM_ID, label: "hands", count: 3 });
        const frens = yield* seedStream({ teamId: FRENS_TEAM_ID, label: "frens", count: 2 });
        const frensPostId = yield* seedConversation({
          teamId: FRENS_TEAM_ID,
          label: "frens-card",
          lastMessageAt: SENT_AT,
          members: [{ memberId: BRUNO_MEMBER_ID, waitingOn: false }],
        });

        const brunoHands = yield* streamIds({ ctx: brunoCtx, teamId: ALL_HANDS_TEAM_ID });
        const fabiaHands = yield* streamIds({ ctx: fabiaCtx, teamId: ALL_HANDS_TEAM_ID });
        const brunoFrens = yield* streamIds({ ctx: brunoCtx, teamId: FRENS_TEAM_ID });
        const entryByMessage = yield* runZQL(
          circleChatQueries.streamEntry.fn({
            args: { teamId: ALL_HANDS_TEAM_ID, key: "hands-message-1" },
            ctx: fabiaCtx,
          }),
        );
        const crossCircleEntry = yield* runZQL(
          circleChatQueries.streamEntry.fn({
            args: { teamId: ALL_HANDS_TEAM_ID, key: "frens-message-0" },
            ctx: brunoCtx,
          }),
        );
        const frensCard = yield* cardFor(brunoCtx, { teamId: FRENS_TEAM_ID, postId: frensPostId });
        const crossCircleCard = yield* cardFor(brunoCtx, {
          teamId: ALL_HANDS_TEAM_ID,
          postId: frensPostId,
        });

        expect(brunoHands).toStrictEqual(allHands);
        expect(fabiaHands).toStrictEqual(allHands);
        expect(brunoFrens).toStrictEqual(frens);
        expect(entryByMessage?.id).toBe(allHands[1]);
        expect(entryByMessage?.message?.id).toBe("hands-message-1");
        expect(crossCircleEntry).toBeUndefined();
        expect(frensCard?.titleText).toBe("frens-card");
        expect(crossCircleCard).toBeUndefined();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "returns nothing to non-members, other workspaces or members who left",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* seedStream({ teamId: FRENS_TEAM_ID, label: "private", count: 2 });
        const postId = yield* seedConversation({
          teamId: FRENS_TEAM_ID,
          label: "private-card",
          lastMessageAt: SENT_AT,
          members: [{ memberId: BRUNO_MEMBER_ID, waitingOn: true }],
        });
        const sandboxCtx = yield* sandboxContextFor(BRUNO_USER_ID);
        const frens = { teamId: FRENS_TEAM_ID };

        const member = yield* streamIds({ ctx: brunoCtx, ...frens });
        const outsiderStream = yield* streamIds({ ctx: fabiaCtx, ...frens });
        const outsiderCard = yield* cardFor(fabiaCtx, { ...frens, postId });
        const outsiderConversations = yield* conversationIds({
          ctx: fabiaCtx,
          ...frens,
          tab: "all",
        });
        const outsiderMembership = yield* membershipFor(fabiaCtx, FRENS_TEAM_ID);
        const otherWorkspace = yield* streamIds({ ctx: sandboxCtx, ...frens });

        yield* db.teamMember.updateMany({
          where: { teamId: FRENS_TEAM_ID, memberId: BRUNO_MEMBER_ID },
          data: { disabled: true },
        });

        const leftStream = yield* streamIds({ ctx: brunoCtx, ...frens });
        const leftNeedsMe = yield* conversationIds({ ctx: brunoCtx, ...frens, tab: "needsMe" });
        const leftMembership = yield* membershipFor(brunoCtx, FRENS_TEAM_ID);

        expect(member).toHaveLength(2);
        expect(outsiderStream).toStrictEqual([]);
        expect(outsiderCard).toBeUndefined();
        expect(outsiderConversations).toStrictEqual([]);
        expect(outsiderMembership).toBeUndefined();
        expect(otherWorkspace).toStrictEqual([]);
        expect(leftStream).toStrictEqual([]);
        expect(leftNeedsMe).toStrictEqual([]);
        expect(leftMembership).toBeUndefined();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "loads a conversation anchor's reactions with who reacted",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const postId = yield* seedConversation({
          teamId: ALL_HANDS_TEAM_ID,
          label: "anchor-reactions",
          lastMessageAt: SENT_AT,
          members: [{ memberId: BRUNO_MEMBER_ID, waitingOn: false }],
        });
        const entryId = deterministicUlid(SENT_AT, "anchor-reactions-entry");
        const teamMember = yield* db.teamMember.findFirstOrThrow({
          where: { teamId: ALL_HANDS_TEAM_ID, memberId: BRUNO_MEMBER_ID },
        });

        yield* db.circleStreamEntry.create({
          data: { id: entryId, teamId: ALL_HANDS_TEAM_ID, kind: "conversation", postId },
        });
        yield* db.teamMessageBoardPostReaction.create({
          data: { id: createId(), postId, emoji: "👀", createdByTeamMemberId: teamMember.id },
        });

        const entry = yield* runZQL(
          circleChatQueries.streamEntry.fn({
            args: { teamId: ALL_HANDS_TEAM_ID, key: entryId },
            ctx: fabiaCtx,
          }),
        );
        const reactions = entry?.post?.reactions ?? [];

        expect(Array.map(reactions, ({ emoji }) => emoji)).toStrictEqual(["👀"]);
        expect(reactions[0]?.createdByTeamMember?.member?.id).toBe(BRUNO_MEMBER_ID);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("circleChat.streamEntry by call", () => {
  it.effect(
    "finds a call's entry by its call id, only in the call's circle",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const postId = yield* seedConversation({
          teamId: ALL_HANDS_TEAM_ID,
          label: "call-entry",
          lastMessageAt: SENT_AT,
          members: [{ memberId: BRUNO_MEMBER_ID, waitingOn: false }],
        });
        const entryId = deterministicUlid(SENT_AT, "call-entry");

        yield* db.call.create({
          data: {
            id: "stream-call",
            organizationId: REINTERSECT_ORG_ID,
            teamId: ALL_HANDS_TEAM_ID,
            postId,
            createdById: BRUNO_MEMBER_ID,
            shareToken: "stream-call-share",
            roomName: "stream-call-room",
          },
        });
        yield* db.circleStreamEntry.create({
          data: { id: entryId, teamId: ALL_HANDS_TEAM_ID, kind: "call", callId: "stream-call" },
        });

        const entryFor = (teamId: string) =>
          runZQL(
            circleChatQueries.streamEntry.fn({
              args: { teamId, key: "stream-call" },
              ctx: fabiaCtx,
            }),
          );

        expect((yield* entryFor(ALL_HANDS_TEAM_ID))?.id).toBe(entryId);
        expect(yield* entryFor(FRENS_TEAM_ID)).toBeUndefined();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("circleChat.conversations", () => {
  it.effect(
    "lists only the conversations waiting on the caller under Needs me, latest first",
    Effect.fn(
      function* () {
        const olderWaitingOnBruno = yield* seedConversation({
          teamId: ALL_HANDS_TEAM_ID,
          label: "older-waiting-on-bruno",
          lastMessageAt: SENT_AT,
          members: [{ memberId: BRUNO_MEMBER_ID, waitingOn: true }],
        });
        const waitingOnBruno = yield* seedConversation({
          teamId: ALL_HANDS_TEAM_ID,
          label: "waiting-on-bruno",
          lastMessageAt: SENT_AT + 60_000,
          members: [
            { memberId: BRUNO_MEMBER_ID, waitingOn: true },
            { memberId: FABIA_MEMBER_ID, waitingOn: false },
          ],
        });
        const waitingOnFabia = yield* seedConversation({
          teamId: ALL_HANDS_TEAM_ID,
          label: "waiting-on-fabia",
          lastMessageAt: SENT_AT + 120_000,
          members: [
            { memberId: BRUNO_MEMBER_ID, waitingOn: false },
            { memberId: FABIA_MEMBER_ID, waitingOn: true },
          ],
        });
        yield* seedConversation({
          teamId: FRENS_TEAM_ID,
          label: "waiting-on-bruno-elsewhere",
          lastMessageAt: SENT_AT + 180_000,
          members: [{ memberId: BRUNO_MEMBER_ID, waitingOn: true }],
        });
        const hands = { teamId: ALL_HANDS_TEAM_ID };

        const brunoNeedsMe = yield* conversationIds({ ctx: brunoCtx, ...hands, tab: "needsMe" });
        const fabiaNeedsMe = yield* conversationIds({ ctx: fabiaCtx, ...hands, tab: "needsMe" });
        const everything = yield* conversationIds({ ctx: fabiaCtx, ...hands, tab: "all" });

        expect(brunoNeedsMe).toStrictEqual([waitingOnBruno, olderWaitingOnBruno]);
        expect(fabiaNeedsMe).toStrictEqual([waitingOnFabia]);
        expect(everything).toStrictEqual([waitingOnFabia, waitingOnBruno, olderWaitingOnBruno]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("circleChat merged conversations", () => {
  it.effect(
    "hides a merged-away card from Conversations, Board, catch-up and the card itself",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const kept = yield* seedConversation({
          teamId: ALL_HANDS_TEAM_ID,
          label: "kept",
          lastMessageAt: SENT_AT,
          members: [{ memberId: BRUNO_MEMBER_ID, waitingOn: true }],
        });
        const merged = yield* seedConversation({
          teamId: ALL_HANDS_TEAM_ID,
          label: "merged",
          lastMessageAt: SENT_AT + 60_000,
          members: [{ memberId: BRUNO_MEMBER_ID, waitingOn: true }],
        });
        const hands = { teamId: ALL_HANDS_TEAM_ID };

        yield* db.teamMessageBoardPost.update({
          where: { id: merged },
          data: { mergedIntoPostId: kept },
        });

        const board = yield* runZQL(circleChatQueries.board.fn({ args: hands, ctx: brunoCtx }));
        const catchUp = yield* runZQL(
          circleChatQueries.catchUp.fn({ args: { ...hands, since: 0 }, ctx: brunoCtx }),
        );

        expect(yield* conversationIds({ ctx: brunoCtx, ...hands, tab: "all" })).toStrictEqual([
          kept,
        ]);
        expect(yield* conversationIds({ ctx: brunoCtx, ...hands, tab: "needsMe" })).toStrictEqual([
          kept,
        ]);
        expect(Array.map(board, ({ id }) => id)).toStrictEqual([kept]);
        expect(Array.map(catchUp, ({ id }) => id)).toStrictEqual([kept]);
        expect(yield* cardFor(brunoCtx, { ...hands, postId: merged })).toBeUndefined();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("circleChat single rows", () => {
  it.effect(
    "resolves one pane event and one conversation only inside the caller's circle",
    Effect.fn(
      function* () {
        const hands = yield* seedPaneReply({ teamId: ALL_HANDS_TEAM_ID, label: "pane-hands" });
        const frens = yield* seedPaneReply({ teamId: FRENS_TEAM_ID, label: "pane-frens" });
        const inHands = { teamId: ALL_HANDS_TEAM_ID, postId: hands.postId };
        const inFrens = { teamId: FRENS_TEAM_ID, postId: frens.postId };

        const byReply = yield* paneEventFor({ ctx: fabiaCtx, ...inHands, rowKey: hands.replyId });
        const byEvent = yield* paneEventFor({ ctx: brunoCtx, ...inHands, rowKey: hands.eventId });
        const frensEvent = yield* paneEventFor({
          ctx: brunoCtx,
          ...inFrens,
          rowKey: frens.replyId,
        });
        const wrongCircleEvent = yield* paneEventFor({
          ctx: brunoCtx,
          teamId: ALL_HANDS_TEAM_ID,
          postId: frens.postId,
          rowKey: frens.replyId,
        });
        const outsiderEvent = yield* paneEventFor({
          ctx: fabiaCtx,
          ...inFrens,
          rowKey: frens.replyId,
        });
        const handsConversation = yield* conversationFor(fabiaCtx, inHands);
        const frensConversation = yield* conversationFor(brunoCtx, inFrens);
        const wrongCircleConversation = yield* conversationFor(brunoCtx, {
          teamId: ALL_HANDS_TEAM_ID,
          postId: frens.postId,
        });
        const outsiderConversation = yield* conversationFor(fabiaCtx, inFrens);

        expect(byReply?.id).toBe(hands.eventId);
        expect(byReply?.reply?.id).toBe(hands.replyId);
        expect(byEvent?.reply?.id).toBe(hands.replyId);
        expect(frensEvent?.id).toBe(frens.eventId);
        expect(wrongCircleEvent).toBeUndefined();
        expect(outsiderEvent).toBeUndefined();
        expect(handsConversation?.id).toBe(hands.postId);
        expect(frensConversation?.titleText).toBe("pane-frens");
        expect(wrongCircleConversation).toBeUndefined();
        expect(outsiderConversation).toBeUndefined();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("circleChat quiet hints", () => {
  it.effect(
    "carries an answered hint on an unfiled stream message and on a pane reply, and drops an unanswered one",
    Effect.fn(
      function* () {
        yield* seedStream({ teamId: ALL_HANDS_TEAM_ID, label: "hint", count: 2 });
        const pane = yield* seedPaneReply({ teamId: ALL_HANDS_TEAM_ID, label: "pane-hint" });

        yield* seedHint({ replyId: "hint-message-0", postId: null, status: "answered" });
        yield* seedHint({ replyId: "hint-message-1", postId: null, status: "none" });
        yield* seedHint({ replyId: pane.replyId, postId: pane.postId, status: "answered" });

        const stream = yield* runZQL(
          circleChatQueries.stream.fn({
            args: { teamId: ALL_HANDS_TEAM_ID, dir: "forward", limit: 50, start: null },
            ctx: fabiaCtx,
          }),
        );
        const hintOf = (messageId: string) =>
          Array.findFirst(stream, (entry) => entry.message?.id === messageId).pipe(
            Option.flatMap((entry) => Option.fromNullable(entry.message?.hint)),
            Option.getOrUndefined,
          );
        const paneEvent = yield* paneEventFor({
          ctx: fabiaCtx,
          teamId: ALL_HANDS_TEAM_ID,
          postId: pane.postId,
          rowKey: pane.replyId,
        });

        expect(hintOf("hint-message-0")).toMatchObject({
          replyId: "hint-message-0",
          postId: null,
          status: "answered",
          answer: HINT_ANSWER,
        });
        expect(hintOf("hint-message-1")).toBeUndefined();
        expect(paneEvent?.reply?.hint).toMatchObject({
          replyId: pane.replyId,
          postId: pane.postId,
          status: "answered",
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "drops a hint that isn't answered from the stream and the pane, even with an answer stored",
    Effect.fn(
      function* () {
        yield* seedStream({ teamId: ALL_HANDS_TEAM_ID, label: "unanswered", count: 1 });
        const pane = yield* seedPaneReply({ teamId: ALL_HANDS_TEAM_ID, label: "pane-unanswered" });

        yield* seedHint({ replyId: "unanswered-message-0", postId: null, status: "failed" });
        yield* seedHint({ replyId: pane.replyId, postId: pane.postId, status: "failed" });

        const stream = yield* runZQL(
          circleChatQueries.stream.fn({
            args: { teamId: ALL_HANDS_TEAM_ID, dir: "forward", limit: 50, start: null },
            ctx: fabiaCtx,
          }),
        );
        const unanswered = Array.findFirst(
          stream,
          (entry) => entry.message?.id === "unanswered-message-0",
        );
        const paneEvent = yield* paneEventFor({
          ctx: fabiaCtx,
          teamId: ALL_HANDS_TEAM_ID,
          postId: pane.postId,
          rowKey: pane.replyId,
        });

        expect(Option.isSome(unanswered)).toBe(true);
        expect(Option.flatMapNullable(unanswered, (entry) => entry.message?.hint)).toStrictEqual(
          Option.none(),
        );
        expect(paneEvent?.reply).toBeDefined();
        expect(Option.fromNullable(paneEvent?.reply?.hint)).toStrictEqual(Option.none());
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "relates each message a hint cites only for a reader of that message's circle, never an internal one",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* seedStream({ teamId: ALL_HANDS_TEAM_ID, label: "cited", count: 1 });
        yield* db.teamMessageBoardPostComment.createMany({
          data: [
            { id: "cited-hands", teamId: ALL_HANDS_TEAM_ID, internal: false },
            { id: "cited-frens", teamId: FRENS_TEAM_ID, internal: false },
            { id: "cited-internal", teamId: ALL_HANDS_TEAM_ID, internal: true },
          ].map((message) => ({
            ...message,
            authorId: BRUNO_MEMBER_ID,
            content: validParagraphContent,
          })),
        });
        yield* db.postReplyHint.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            replyId: "cited-message-0",
            status: "answered",
            answer: HINT_ANSWER,
            citations: [],
            promptVersion: "test",
            modelId: "test",
            sources: {
              createMany: {
                data: [
                  { memoryId: "memory-hands", messageId: "cited-hands" },
                  { memoryId: "memory-frens", messageId: "cited-frens" },
                  { memoryId: "memory-internal", messageId: "cited-internal" },
                  { memoryId: "memory-gone", messageId: null },
                ],
              },
            },
          },
        });

        const byMemory = Order.mapInput(
          Order.string,
          ({ memoryId }: { memoryId: string }) => memoryId,
        );
        const sourcesFor = (ctx: CircleCtx) =>
          runZQL(
            circleChatQueries.stream.fn({
              args: { teamId: ALL_HANDS_TEAM_ID, dir: "forward", limit: 50, start: null },
              ctx,
            }),
          ).pipe(
            Effect.map((stream) =>
              pipe(
                Array.findFirst(stream, (entry) => entry.message?.id === "cited-message-0"),
                Option.flatMap((entry) => Option.fromNullable(entry.message?.hint)),
                Option.map(({ sources }) =>
                  Array.sort(
                    Array.map(sources, ({ memoryId, message }) => ({
                      memoryId,
                      messageId: message?.id ?? null,
                      authored: message?.author !== undefined,
                    })),
                    byMemory,
                  ),
                ),
                Option.getOrElse(() => []),
              ),
            ),
          );

        expect(yield* sourcesFor(fabiaCtx)).toEqual([
          { memoryId: "memory-frens", messageId: null, authored: false },
          { memoryId: "memory-gone", messageId: null, authored: false },
          { memoryId: "memory-hands", messageId: "cited-hands", authored: true },
          { memoryId: "memory-internal", messageId: null, authored: false },
        ]);
        expect(yield* sourcesFor(brunoCtx)).toContainEqual({
          memoryId: "memory-frens",
          messageId: "cited-frens",
          authored: true,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("circleChat pane decision event", () => {
  it.effect(
    "finds the event that published a Decision only inside its own conversation and the caller's circle",
    Effect.fn(
      function* () {
        const hands = yield* seedPaneDecision({ teamId: ALL_HANDS_TEAM_ID, label: "decide-hands" });
        const other = yield* seedPaneDecision({ teamId: ALL_HANDS_TEAM_ID, label: "decide-other" });
        const frens = yield* seedPaneDecision({ teamId: FRENS_TEAM_ID, label: "decide-frens" });
        const inHands = { teamId: ALL_HANDS_TEAM_ID, postId: hands.postId };

        const found = yield* paneDecisionEventFor({
          ctx: fabiaCtx,
          ...inHands,
          decisionId: hands.decisionId,
        });
        const otherConversation = yield* paneDecisionEventFor({
          ctx: brunoCtx,
          ...inHands,
          decisionId: other.decisionId,
        });
        const frensEvent = yield* paneDecisionEventFor({
          ctx: brunoCtx,
          teamId: FRENS_TEAM_ID,
          postId: frens.postId,
          decisionId: frens.decisionId,
        });
        const wrongCircle = yield* paneDecisionEventFor({
          ctx: brunoCtx,
          teamId: ALL_HANDS_TEAM_ID,
          postId: frens.postId,
          decisionId: frens.decisionId,
        });
        const outsider = yield* paneDecisionEventFor({
          ctx: fabiaCtx,
          teamId: FRENS_TEAM_ID,
          postId: frens.postId,
          decisionId: frens.decisionId,
        });

        expect(found).toMatchObject({
          id: hands.eventId,
          sortPath: hands.eventId,
          kind: "postResolved",
          decisionId: hands.decisionId,
        });
        expect(otherConversation).toBeUndefined();
        expect(frensEvent?.id).toBe(frens.eventId);
        expect(wrongCircle).toBeUndefined();
        expect(outsider).toBeUndefined();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("circleChat view rows", () => {
  it.effect(
    "carries the Decision title, the running decision run and each file's conversation",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const postId = yield* seedConversation({
          teamId: ALL_HANDS_TEAM_ID,
          label: "launch-plan",
          lastMessageAt: SENT_AT,
          members: [{ memberId: BRUNO_MEMBER_ID, waitingOn: false }],
        });
        const frensPostId = yield* seedConversation({
          teamId: FRENS_TEAM_ID,
          label: "frens-plan",
          lastMessageAt: SENT_AT,
          members: [{ memberId: BRUNO_MEMBER_ID, waitingOn: false }],
        });
        const runId = createId();

        yield* seedDecision({ postId, titleText: "Ship the chat on Monday" });
        yield* db.teamMessageBoardPostDecisionRun.create({
          data: { id: runId, postId, status: "composing" },
        });
        yield* db.teamMessageBoardPost.update({
          where: { id: postId },
          data: { latestDecisionRunId: runId },
        });
        yield* db.conversationCard.update({
          where: { id: postId },
          data: { phase: "agreed", agreedProposalScore: STRONG_PROPOSAL_MIN },
        });

        const weakPostId = yield* seedConversation({
          teamId: ALL_HANDS_TEAM_ID,
          label: "weak-plan",
          lastMessageAt: SENT_AT,
          members: [{ memberId: BRUNO_MEMBER_ID, waitingOn: false }],
        });

        yield* db.conversationCard.update({
          where: { id: weakPostId },
          data: { phase: "agreed", agreedProposalScore: STRONG_PROPOSAL_MIN - 0.01 },
        });

        const fileId = yield* seedFile({ teamId: ALL_HANDS_TEAM_ID, postId, label: "launch-plan" });
        yield* seedFile({ teamId: FRENS_TEAM_ID, postId: frensPostId, label: "frens-plan" });

        const conversations = yield* runZQL(
          circleChatQueries.conversations.fn({
            args: {
              teamId: ALL_HANDS_TEAM_ID,
              tab: "all",
              dir: "backward",
              limit: 50,
              start: null,
            },
            ctx: fabiaCtx,
          }),
        );
        const nudges = yield* runZQL(
          circleChatQueries.agreedNudges.fn({ args: { teamId: ALL_HANDS_TEAM_ID }, ctx: brunoCtx }),
        );
        const files = yield* filesFor({ ctx: fabiaCtx, teamId: ALL_HANDS_TEAM_ID });
        const media = yield* filesFor({ ctx: fabiaCtx, teamId: ALL_HANDS_TEAM_ID, type: "media" });
        const documents = yield* filesFor({
          ctx: fabiaCtx,
          teamId: ALL_HANDS_TEAM_ID,
          type: "pdf",
        });

        expect(
          conversations.find(({ id }) => id === postId)?.post?.currentDecision?.titleText,
        ).toBe("Ship the chat on Monday");
        expect(nudges.map(({ id }) => id)).toStrictEqual([postId]);
        expect(nudges[0]?.agreedProposalScore).toBe(STRONG_PROPOSAL_MIN);
        expect(nudges[0]?.post?.latestDecisionRun?.status).toBe("composing");
        expect(files.map(({ id }) => id)).toStrictEqual([fileId]);
        expect(files[0]?.comment?.postId).toBe(postId);
        expect(files[0]?.comment?.post).not.toHaveProperty("card");
        expect(
          (yield* runZQL(
            circleChatQueries.streamCard.fn({
              args: { teamId: ALL_HANDS_TEAM_ID, postId },
              ctx: fabiaCtx,
            }),
          ))?.titleText,
        ).toBe("launch-plan");
        expect(media.map(({ id }) => id)).toStrictEqual([fileId]);
        expect(documents).toStrictEqual([]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("circleChat message links", () => {
  it.effect(
    "carries a message's execute runs and its proactive links only as far as the reader can see",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const [entryId] = yield* seedStream({
          teamId: ALL_HANDS_TEAM_ID,
          label: "proactive",
          count: 1,
        });
        const decidedPostId = yield* seedConversation({
          teamId: ALL_HANDS_TEAM_ID,
          label: "proactive-decided",
          lastMessageAt: SENT_AT,
          members: [{ memberId: BRUNO_MEMBER_ID, waitingOn: false }],
        });
        const relatedPostId = yield* seedConversation({
          teamId: FRENS_TEAM_ID,
          label: "proactive-related",
          lastMessageAt: SENT_AT,
          members: [{ memberId: BRUNO_MEMBER_ID, waitingOn: false }],
        });
        const decisionId = yield* seedDecision({
          postId: decidedPostId,
          titleText: "Keep weekly releases",
        });
        const runId = createId();

        yield* db.proactiveMessage.create({
          data: {
            teamId: ALL_HANDS_TEAM_ID,
            messageId: "proactive-message-0",
            kind: "same_topic",
            decisionId,
            relatedPostId,
          },
        });
        yield* db.memberAgentConversation.create({
          data: {
            id: runId,
            memberId: BRUNO_MEMBER_ID,
            organizationId: REINTERSECT_ORG_ID,
            purpose: "execute",
            title: "Draft the release note",
            lastMessageAt: new Date(SENT_AT),
            initiatedFromReplyId: "proactive-message-0",
          },
        });

        const entryFor = (ctx: CircleCtx) =>
          runZQL(
            circleChatQueries.streamEntry.fn({
              args: { teamId: ALL_HANDS_TEAM_ID, key: "proactive-message-0" },
              ctx,
            }),
          );

        const bruno = yield* entryFor(brunoCtx);
        const fabia = yield* entryFor(fabiaCtx);

        expect(bruno?.id).toBe(entryId);
        expect(bruno?.message?.proactive?.decision?.post?.team?.id).toBe(ALL_HANDS_TEAM_ID);
        expect(bruno?.message?.proactive?.relatedPostId).toBe(relatedPostId);
        expect(bruno?.message?.proactive).not.toHaveProperty("relatedConversation");
        expect((yield* relatedCardFor(brunoCtx, relatedPostId))?.team?.id).toBe(FRENS_TEAM_ID);
        expect(bruno?.message?.continuedInConversations?.map(({ id }) => id)).toStrictEqual([
          runId,
        ]);
        expect(bruno?.message?.continuedInConversations?.[0]?.member?.id).toBe(BRUNO_MEMBER_ID);
        expect(fabia?.message?.proactive?.decision?.titleText).toBe("Keep weekly releases");
        expect(yield* relatedCardFor(fabiaCtx, relatedPostId)).toBeUndefined();
        expect(fabia?.message?.continuedInConversations).toStrictEqual([]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("circleChat.streamCard", () => {
  it.effect(
    "gives a member the card for a message's conversation with its waiting people, and hides it outside the circle",
    Effect.fn(
      function* () {
        const postId = yield* seedConversation({
          teamId: FRENS_TEAM_ID,
          label: "stream-card",
          lastMessageAt: SENT_AT,
          members: [
            { memberId: BRUNO_MEMBER_ID, waitingOn: true },
            { memberId: FABIA_MEMBER_ID, waitingOn: false },
          ],
        });

        const card = yield* streamCardFor(brunoCtx, { teamId: FRENS_TEAM_ID, postId });
        const crossCircle = yield* streamCardFor(brunoCtx, { teamId: ALL_HANDS_TEAM_ID, postId });
        const outsider = yield* streamCardFor(fabiaCtx, { teamId: FRENS_TEAM_ID, postId });

        expect(card?.id).toBe(postId);
        expect(card?.titleText).toBe("stream-card");
        expect(card?.members.map(({ memberId }) => memberId)).toStrictEqual([BRUNO_MEMBER_ID]);
        expect(card?.members[0]?.member?.user).toBeDefined();
        expect(card?.statusChanges).toStrictEqual([]);
        expect(crossCircle).toBeUndefined();
        expect(outsider).toBeUndefined();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

const RECENT_BASE = Date.UTC(2031, 0, 1);

describe("circleChat.recentCards", () => {
  it.effect(
    "preloads the circle's 50 most recently active cards behind the circle gate",
    Effect.fn(
      function* () {
        const frensPostIds = yield* Effect.forEach(
          Array.makeBy(RECENT_CARDS_LIMIT + 1, (index) => index),
          (index) =>
            seedConversation({
              teamId: FRENS_TEAM_ID,
              label: `recent-${index}`,
              lastMessageAt: RECENT_BASE + index * 1000,
              members: [{ memberId: BRUNO_MEMBER_ID, waitingOn: index % 2 === 0 }],
            }),
        );
        const otherCircle = yield* seedConversation({
          teamId: ALL_HANDS_TEAM_ID,
          label: "recent-elsewhere",
          lastMessageAt: RECENT_BASE + 1_000_000,
          members: [{ memberId: BRUNO_MEMBER_ID, waitingOn: false }],
        });
        const recentFor = (ctx: CircleCtx) =>
          runZQL(circleChatQueries.recentCards.fn({ args: { teamId: FRENS_TEAM_ID }, ctx }));

        const cards = yield* recentFor(brunoCtx);
        const outsider = yield* recentFor(fabiaCtx);
        const [newest] = cards;

        expect(cards.map(({ id }) => id)).toStrictEqual(
          Array.take(Array.reverse(frensPostIds), RECENT_CARDS_LIMIT),
        );
        expect(cards.map(({ id }) => id)).not.toContain(otherCircle);
        expect(cards.map(({ id }) => id)).not.toContain(frensPostIds[0]);
        expect(newest?.members.map(({ memberId }) => memberId)).toStrictEqual([BRUNO_MEMBER_ID]);
        expect(newest?.members[0]?.member?.user).toBeDefined();
        expect(newest).toHaveProperty("statusChanges");
        expect(outsider).toStrictEqual([]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 60_000 },
  );
});

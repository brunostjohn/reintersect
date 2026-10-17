import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  DECISION_DEMO_LET_IT_RIDE_REPLY_ID,
  DECISION_DEMO_POST_ID,
  DECISION_DEMO_PUSHBACK_REPLY_ID,
  FABIA_MEMBER_ID,
  FABIA_ONLY_MENTION_VISUAL_POST_ID,
  FABIA_TEAM_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { Effect } from "effect";
import { createAllDbsLayer, queryJoins, runZQL, validParagraphContent } from "#__test__/index";
import { citationQueries } from "#queries/citations";

interface CitationContext {
  memberId: string;
  orgId: string;
  userId: string;
}

const PRIVATE_CIRCLE_REPLY_ID = "citation-fabia-only-reply";
const CITED_DECISION_ID = "citation-decision";
const CITED_DECISION_RUN_ID = "citation-decision-run";
const CHAT_MESSAGE_ID = "citation-chat-message";

const brunoContext = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const fabiaContext = {
  memberId: FABIA_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: FABIA_USER_ID,
};

interface QueryCitedSourceOptions {
  ctx: CitationContext;
  kind: "post" | "reply" | "resolution_note";
  ref: string;
}

const queryCitedSource = ({ ctx, kind, ref }: QueryCitedSourceOptions) =>
  runZQL(citationQueries.citedSource.fn({ args: { kind, ref }, ctx }));

const queryCitedMessage = (ctx: CitationContext, ref: string) =>
  runZQL(citationQueries.citedMessage.fn({ args: { ref }, ctx }));

const sandboxContextFor = Effect.fn("sandboxContextFor")(function* (userId: string) {
  const db = yield* PrismaService;

  const member = yield* db.member.findFirstOrThrow({
    where: { organizationId: SANDBOX_ORG_ID, userId },
  });

  return { memberId: member.id, orgId: SANDBOX_ORG_ID, userId };
});

const deactivateMember = Effect.fn("deactivateMember")(function* (memberId: string) {
  const db = yield* PrismaService;

  yield* db.member.update({ where: { id: memberId }, data: { deactivated: true } });
});

const createPrivateCircleReply = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPostComment.create({
    data: {
      id: PRIVATE_CIRCLE_REPLY_ID,
      postId: FABIA_ONLY_MENTION_VISUAL_POST_ID,
      authorId: FABIA_MEMBER_ID,
      content: validParagraphContent,
    },
  });
});

const createUnfiledChatMessage = Effect.fn("createUnfiledChatMessage")(function* (teamId: string) {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPostComment.create({
    data: {
      id: CHAT_MESSAGE_ID,
      teamId,
      filing: "pending",
      authorId: BRUNO_MEMBER_ID,
      content: validParagraphContent,
    },
  });
  yield* db.circleStreamEntry.create({
    data: {
      id: `${CHAT_MESSAGE_ID}-entry`,
      teamId,
      kind: "message",
      messageId: CHAT_MESSAGE_ID,
    },
  });
});

const createCitedDecision = Effect.fn("createCitedDecision")(function* (
  postId = DECISION_DEMO_POST_ID,
) {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPostDecisionRun.create({
    data: {
      id: CITED_DECISION_RUN_ID,
      postId,
      requestedByMemberId: AUSTIN_MEMBER_ID,
      resultDecisionId: CITED_DECISION_ID,
      resolutionNote: validParagraphContent,
      status: "published",
    },
  });
  yield* db.teamMessageBoardPostDecision.create({
    data: {
      id: CITED_DECISION_ID,
      postId,
      sourceRunId: CITED_DECISION_RUN_ID,
      titleText: "Cited decision",
      document: validParagraphContent,
      summaryText: "Cited decision",
      resolvedById: AUSTIN_MEMBER_ID,
    },
  });
});

describe("citations.citedSource post", () => {
  it.effect(
    "resolves the cited post and its author for a circle member",
    () =>
      Effect.gen(function* () {
        const post = yield* queryCitedSource({
          ctx: brunoContext,
          kind: "post",
          ref: DECISION_DEMO_POST_ID,
        });

        expect(post?.id).toBe(DECISION_DEMO_POST_ID);
        expect(post?.teamId).toBe(ALL_HANDS_TEAM_ID);
        expect(post?.team?.id).toBe(ALL_HANDS_TEAM_ID);
        expect(post?.team?.slug).toBeTruthy();
        expect(post?.author?.id).toBe(BRUNO_MEMBER_ID);
        expect(post?.author?.member?.user?.id).toBe(BRUNO_USER_ID);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect("hides the cited post from a member of another workspace", () =>
    Effect.gen(function* () {
      const sandboxContext = yield* sandboxContextFor(BRUNO_USER_ID);

      const post = yield* queryCitedSource({
        ctx: sandboxContext,
        kind: "post",
        ref: DECISION_DEMO_POST_ID,
      });

      expect(post).toBeUndefined();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("hides a cited post that lives in a circle the member does not belong to", () =>
    Effect.gen(function* () {
      const forCircleMember = yield* queryCitedSource({
        ctx: fabiaContext,
        kind: "post",
        ref: FABIA_ONLY_MENTION_VISUAL_POST_ID,
      });
      const forOutsider = yield* queryCitedSource({
        ctx: brunoContext,
        kind: "post",
        ref: FABIA_ONLY_MENTION_VISUAL_POST_ID,
      });

      expect(forCircleMember?.id).toBe(FABIA_ONLY_MENTION_VISUAL_POST_ID);
      expect(forOutsider).toBeUndefined();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("hides the cited post once the membership is deactivated", () =>
    Effect.gen(function* () {
      yield* deactivateMember(BRUNO_MEMBER_ID);

      const post = yield* queryCitedSource({
        ctx: brunoContext,
        kind: "post",
        ref: DECISION_DEMO_POST_ID,
      });

      expect(post).toBeUndefined();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("returns undefined for a post that does not exist", () =>
    Effect.gen(function* () {
      const post = yield* queryCitedSource({
        ctx: brunoContext,
        kind: "post",
        ref: "missing-post",
      });

      expect(post).toBeUndefined();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

describe("citations.citedSource reply", () => {
  it.effect(
    "resolves the cited reply and its author for a circle member",
    () =>
      Effect.gen(function* () {
        const post = yield* queryCitedSource({
          ctx: brunoContext,
          kind: "reply",
          ref: DECISION_DEMO_LET_IT_RIDE_REPLY_ID,
        });
        const reply = post?.comments;

        expect(reply?.id).toBe(DECISION_DEMO_LET_IT_RIDE_REPLY_ID);
        expect(reply?.postId).toBe(DECISION_DEMO_POST_ID);
        expect(post?.id).toBe(DECISION_DEMO_POST_ID);
        expect(post?.teamId).toBe(ALL_HANDS_TEAM_ID);
        expect(post?.team?.id).toBe(ALL_HANDS_TEAM_ID);
        expect(post?.team?.slug).toBeTruthy();
        expect(reply?.author?.id).toBe(AUSTIN_MEMBER_ID);
        expect(reply?.author?.member?.user?.id).toBe(AUSTIN_USER_ID);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect("exposes the parent reply a cited subreply hangs from", () =>
    Effect.gen(function* () {
      const post = yield* queryCitedSource({
        ctx: brunoContext,
        kind: "reply",
        ref: DECISION_DEMO_PUSHBACK_REPLY_ID,
      });
      const subreply = post?.comments;

      expect(subreply?.repliesToId).toBe(DECISION_DEMO_LET_IT_RIDE_REPLY_ID);
      expect(post?.id).toBe(DECISION_DEMO_POST_ID);
      expect(post?.teamId).toBe(ALL_HANDS_TEAM_ID);
      expect(post?.team?.id).toBe(ALL_HANDS_TEAM_ID);
      expect(post?.team?.slug).toBeTruthy();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("hides the cited reply from a member of another workspace", () =>
    Effect.gen(function* () {
      const sandboxContext = yield* sandboxContextFor(BRUNO_USER_ID);

      const reply = yield* queryCitedSource({
        ctx: sandboxContext,
        kind: "reply",
        ref: DECISION_DEMO_LET_IT_RIDE_REPLY_ID,
      });

      expect(reply).toBeUndefined();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("hides a cited reply whose post lives in a circle the member does not belong to", () =>
    Effect.gen(function* () {
      yield* createPrivateCircleReply;

      const forCircleMember = yield* queryCitedSource({
        ctx: fabiaContext,
        kind: "reply",
        ref: PRIVATE_CIRCLE_REPLY_ID,
      });
      const forOutsider = yield* queryCitedSource({
        ctx: brunoContext,
        kind: "reply",
        ref: PRIVATE_CIRCLE_REPLY_ID,
      });

      expect(forCircleMember?.comments?.id).toBe(PRIVATE_CIRCLE_REPLY_ID);
      expect(forOutsider).toBeUndefined();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("hides the cited reply once the membership is deactivated", () =>
    Effect.gen(function* () {
      yield* deactivateMember(BRUNO_MEMBER_ID);

      const reply = yield* queryCitedSource({
        ctx: brunoContext,
        kind: "reply",
        ref: DECISION_DEMO_LET_IT_RIDE_REPLY_ID,
      });

      expect(reply).toBeUndefined();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("returns undefined for a reply that does not exist", () =>
    Effect.gen(function* () {
      const reply = yield* queryCitedSource({
        ctx: brunoContext,
        kind: "reply",
        ref: "missing-reply",
      });

      expect(reply).toBeUndefined();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

describe("citations.citedSource resolution note", () => {
  it.effect(
    "resolves the note, resolver, and parent conversation for a circle member",
    () =>
      Effect.gen(function* () {
        yield* createCitedDecision();

        const post = yield* queryCitedSource({
          ctx: brunoContext,
          kind: "resolution_note",
          ref: CITED_DECISION_ID,
        });
        const decision = post?.decisions;

        expect(decision?.id).toBe(CITED_DECISION_ID);
        expect(post?.id).toBe(DECISION_DEMO_POST_ID);
        expect(post?.teamId).toBe(ALL_HANDS_TEAM_ID);
        expect(post?.team?.id).toBe(ALL_HANDS_TEAM_ID);
        expect(post?.team?.slug).toBeTruthy();
        expect(decision?.sourceRun?.resolutionNote).toEqual(validParagraphContent);
        expect(decision?.sourceRun?.requestedByMember?.id).toBe(AUSTIN_MEMBER_ID);
        expect(decision?.sourceRun?.requestedByMember?.user?.id).toBe(AUSTIN_USER_ID);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect("hides the note from a member of another workspace", () =>
    Effect.gen(function* () {
      yield* createCitedDecision();
      const sandboxContext = yield* sandboxContextFor(BRUNO_USER_ID);

      const decision = yield* queryCitedSource({
        ctx: sandboxContext,
        kind: "resolution_note",
        ref: CITED_DECISION_ID,
      });

      expect(decision).toBeUndefined();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("hides a note whose conversation belongs to a private circle", () =>
    Effect.gen(function* () {
      yield* createCitedDecision(FABIA_ONLY_MENTION_VISUAL_POST_ID);

      const forCircleMember = yield* queryCitedSource({
        ctx: fabiaContext,
        kind: "resolution_note",
        ref: CITED_DECISION_ID,
      });
      const forOutsider = yield* queryCitedSource({
        ctx: brunoContext,
        kind: "resolution_note",
        ref: CITED_DECISION_ID,
      });

      expect(forCircleMember?.decisions?.id).toBe(CITED_DECISION_ID);
      expect(forOutsider).toBeUndefined();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("hides the note once the membership is deactivated", () =>
    Effect.gen(function* () {
      yield* createCitedDecision();
      yield* deactivateMember(BRUNO_MEMBER_ID);

      const decision = yield* queryCitedSource({
        ctx: brunoContext,
        kind: "resolution_note",
        ref: CITED_DECISION_ID,
      });

      expect(decision).toBeUndefined();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("returns undefined for a decision that does not exist", () =>
    Effect.gen(function* () {
      const decision = yield* queryCitedSource({
        ctx: brunoContext,
        kind: "resolution_note",
        ref: "missing-decision",
      });

      expect(decision).toBeUndefined();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

describe("citations.citedMessage", () => {
  it.effect(
    "resolves an unfiled chat message with its circle and stream entry for a circle member",
    () =>
      Effect.gen(function* () {
        yield* createUnfiledChatMessage(ALL_HANDS_TEAM_ID);

        const message = yield* queryCitedMessage(brunoContext, CHAT_MESSAGE_ID);

        expect(message?.id).toBe(CHAT_MESSAGE_ID);
        expect(message?.postId).toBeNull();
        expect(message?.team?.id).toBe(ALL_HANDS_TEAM_ID);
        expect(message?.team?.slug).toBeTruthy();
        expect(message?.streamEntry?.id).toBe(`${CHAT_MESSAGE_ID}-entry`);
        expect(message?.author?.member?.user?.id).toBe(BRUNO_USER_ID);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect("hides an unfiled chat message from a member outside its circle", () =>
    Effect.gen(function* () {
      yield* createUnfiledChatMessage(FABIA_TEAM_ID);

      const forCircleMember = yield* queryCitedMessage(fabiaContext, CHAT_MESSAGE_ID);
      const forOutsider = yield* queryCitedMessage(brunoContext, CHAT_MESSAGE_ID);

      expect(forCircleMember?.id).toBe(CHAT_MESSAGE_ID);
      expect(forOutsider).toBeUndefined();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("hides an unfiled chat message from a member of another workspace", () =>
    Effect.gen(function* () {
      yield* createUnfiledChatMessage(ALL_HANDS_TEAM_ID);
      const sandboxContext = yield* sandboxContextFor(BRUNO_USER_ID);

      const message = yield* queryCitedMessage(sandboxContext, CHAT_MESSAGE_ID);

      expect(message).toBeUndefined();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("resolves a filed reply with its conversation and no stream entry", () =>
    Effect.gen(function* () {
      const message = yield* queryCitedMessage(brunoContext, DECISION_DEMO_PUSHBACK_REPLY_ID);

      expect(message?.postId).toBe(DECISION_DEMO_POST_ID);
      expect(message?.repliesToId).toBe(DECISION_DEMO_LET_IT_RIDE_REPLY_ID);
      expect(message?.post?.team?.slug).toBeTruthy();
      expect(message?.streamEntry).toBeFalsy();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

describe("citations.citedSource plan", () => {
  it("gates replies and resolution notes with a plain exists pinned by id, never a scalar", () => {
    const gates = [
      ["reply", "teamMessageBoardPost>comments"],
      ["resolution_note", "teamMessageBoardPost>decisions"],
    ] as const;

    for (const [kind, path] of gates) {
      const joins = queryJoins(
        citationQueries.citedSource.fn({ args: { kind, ref: "ref-1" }, ctx: brunoContext }),
      );

      expect(joins.find((join) => join.path === path)).toMatchObject({
        scalar: undefined,
        pins: ["id"],
      });
    }
  });
});

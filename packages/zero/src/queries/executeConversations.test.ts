import type { TranscriptSummary } from "@reintersect/database/agentTranscript";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  DECISION_DEMO_POST_ID,
  FABIA_MEMBER_ID,
  FABIA_ONLY_MENTION_VISUAL_POST_ID,
  FABIA_TEAM_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Array, Effect, Option } from "effect";
import { createAllDbsLayer, queryJoins, queryRelations, runZQL } from "#__test__/index";
import { builder } from "#builder";
import { EXECUTE_CONVERSATIONS_CHIP_LIMIT, executeConversationsChip } from "#helpers/index";
import { aiQueries } from "#queries/ai";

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

interface SeedExecuteConversationOptions {
  memberId: string;
  postId: string;
  createdAt: Date;
  shareWithTeamId?: string;
  purpose?: "chat" | "execute";
  parentId?: string;
  deletedAt?: Date;
}

const seedExecuteConversation = Effect.fn("test.seedExecuteConversation")(function* ({
  memberId,
  postId,
  createdAt,
  shareWithTeamId,
  purpose = "execute",
  parentId,
  deletedAt,
}: SeedExecuteConversationOptions) {
  const db = yield* PrismaService;
  const id = createId();

  yield* db.memberAgentConversation.create({
    data: {
      id,
      memberId,
      organizationId: REINTERSECT_ORG_ID,
      purpose,
      initiatedFromPostId: postId,
      parentId,
      deletedAt,
      title: `Execute: ${id}`,
      createdAt,
      lastMessageAt: createdAt,
      state: { create: {} },
    },
  });

  yield* Effect.transposeMapOption(Option.fromNullable(shareWithTeamId), (teamId) =>
    db.sharedCircleToMemberAgentConversation.create({
      data: {
        id: createId(),
        teamId,
        conversationId: id,
        permission: "readWrite",
        grantedById: memberId,
      },
    }),
  );

  return id;
});

const at = (minutes: number) => new Date(Date.UTC(2027, 0, 1, 0, minutes));
const layer = () => createAllDbsLayer({ seed: true });

const LATEST_TRANSCRIPT_SUMMARY = {
  partCount: 2,
  stepCount: 1,
  lastSegment: {
    anchor: 1,
    kind: "text",
    complete: true,
    firstStepIndex: 0,
    lastStepIndex: 0,
    summary: null,
  },
  chainCount: 1,
  facts: { toolCalls: [], connectedSlugs: [], questionCount: 0 },
  lastText: "Here is the latest update.",
  pendingClientTools: [],
  outcome: null,
  latestProgress: null,
  latestActivity: null,
  citations: [],
  inlineAttachmentIds: [],
  fileChangeFingerprints: [],
} satisfies TranscriptSummary;

describe("ai.conversationsForPost", () => {
  it.effect(
    "lists one post's execute conversations newest first for the owner and circle members",
    () =>
      Effect.gen(function* () {
        const older = yield* seedExecuteConversation({
          memberId: BRUNO_MEMBER_ID,
          postId: DECISION_DEMO_POST_ID,
          createdAt: at(0),
          shareWithTeamId: ALL_HANDS_TEAM_ID,
        });
        const newer = yield* seedExecuteConversation({
          memberId: BRUNO_MEMBER_ID,
          postId: DECISION_DEMO_POST_ID,
          createdAt: at(10),
          shareWithTeamId: ALL_HANDS_TEAM_ID,
        });
        const otherPost = yield* seedExecuteConversation({
          memberId: BRUNO_MEMBER_ID,
          postId: ALL_HANDS_DISCUSSION_POST_ID,
          createdAt: at(20),
          shareWithTeamId: ALL_HANDS_TEAM_ID,
        });
        const args = { postId: DECISION_DEMO_POST_ID, teamId: ALL_HANDS_TEAM_ID };

        const asOwner = yield* runZQL(
          aiQueries.conversationsForPost.fn({ args, ctx: brunoContext }),
        );
        const asCircleMate = yield* runZQL(
          aiQueries.conversationsForPost.fn({ args, ctx: fabiaContext }),
        );

        expect(asOwner.map(({ id }) => id)).toStrictEqual([newer, older]);
        expect(asCircleMate.map(({ id }) => id)).toStrictEqual([newer, older]);
        expect(asOwner.map(({ id }) => id)).not.toContain(otherPost);
        expect(asOwner[0]?.member?.user?.firstName).toBe("Bruno");
        expect(asOwner[0]?.purpose).toBe("execute");
      }).pipe(Effect.provide(layer())),
    { timeout: 30_000 },
  );

  it.effect(
    "keeps an unshared execute conversation to its owner and hides other circles' posts",
    () =>
      Effect.gen(function* () {
        const unshared = yield* seedExecuteConversation({
          memberId: FABIA_MEMBER_ID,
          postId: DECISION_DEMO_POST_ID,
          createdAt: at(0),
        });
        yield* seedExecuteConversation({
          memberId: FABIA_MEMBER_ID,
          postId: FABIA_ONLY_MENTION_VISUAL_POST_ID,
          createdAt: at(5),
          shareWithTeamId: FABIA_TEAM_ID,
        });

        const brunoSeesDemo = yield* runZQL(
          aiQueries.conversationsForPost.fn({
            args: { postId: DECISION_DEMO_POST_ID, teamId: ALL_HANDS_TEAM_ID },
            ctx: brunoContext,
          }),
        );
        const fabiaSeesDemo = yield* runZQL(
          aiQueries.conversationsForPost.fn({
            args: { postId: DECISION_DEMO_POST_ID, teamId: ALL_HANDS_TEAM_ID },
            ctx: fabiaContext,
          }),
        );
        const brunoSeesPrivate = yield* runZQL(
          aiQueries.conversationsForPost.fn({
            args: { postId: FABIA_ONLY_MENTION_VISUAL_POST_ID, teamId: FABIA_TEAM_ID },
            ctx: brunoContext,
          }),
        );

        expect(brunoSeesDemo.map(({ id }) => id)).not.toContain(unshared);
        expect(fabiaSeesDemo.map(({ id }) => id)).toContain(unshared);
        expect(brunoSeesPrivate).toStrictEqual([]);
      }).pipe(Effect.provide(layer())),
    { timeout: 30_000 },
  );

  it.effect(
    "excludes chat conversations, children, and deleted rows",
    () =>
      Effect.gen(function* () {
        const kept = yield* seedExecuteConversation({
          memberId: BRUNO_MEMBER_ID,
          postId: DECISION_DEMO_POST_ID,
          createdAt: at(0),
        });
        yield* seedExecuteConversation({
          memberId: BRUNO_MEMBER_ID,
          postId: DECISION_DEMO_POST_ID,
          createdAt: at(1),
          purpose: "chat",
        });
        yield* seedExecuteConversation({
          memberId: BRUNO_MEMBER_ID,
          postId: DECISION_DEMO_POST_ID,
          createdAt: at(2),
          parentId: kept,
        });
        yield* seedExecuteConversation({
          memberId: BRUNO_MEMBER_ID,
          postId: DECISION_DEMO_POST_ID,
          createdAt: at(3),
          deletedAt: at(4),
        });

        const rows = yield* runZQL(
          aiQueries.conversationsForPost.fn({
            args: { postId: DECISION_DEMO_POST_ID, teamId: ALL_HANDS_TEAM_ID },
            ctx: brunoContext,
          }),
        );

        expect(rows.map(({ id }) => id)).toStrictEqual([kept]);
      }).pipe(Effect.provide(layer())),
    { timeout: 30_000 },
  );
});

describe("executeConversationsChip", () => {
  it.effect(
    "caps the count leg at the chip limit while keeping the newest rows",
    () =>
      Effect.gen(function* () {
        const ids = yield* Effect.forEach(
          Array.makeBy(EXECUTE_CONVERSATIONS_CHIP_LIMIT + 1, (index) => index),
          (index) =>
            seedExecuteConversation({
              memberId: BRUNO_MEMBER_ID,
              postId: DECISION_DEMO_POST_ID,
              createdAt: at(index),
              shareWithTeamId: ALL_HANDS_TEAM_ID,
            }),
        );

        const rows = yield* runZQL(
          executeConversationsChip(fabiaContext)(
            builder.memberAgentConversation.where(
              "initiatedFromPostId",
              "=",
              DECISION_DEMO_POST_ID,
            ),
          ),
        );

        expect(rows).toHaveLength(EXECUTE_CONVERSATIONS_CHIP_LIMIT);
        expect(rows.map(({ id }) => id)).not.toContain(ids[0]);
        expect(rows.every(({ id, state }) => state?.id === id)).toBe(true);
      }).pipe(Effect.provide(layer())),
    { timeout: 30_000 },
  );
});

describe("ai.executionPreview", () => {
  it.effect(
    "returns an accessible Execute conversation and only its latest assistant message",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const conversationId = yield* seedExecuteConversation({
          memberId: BRUNO_MEMBER_ID,
          postId: DECISION_DEMO_POST_ID,
          createdAt: at(0),
          shareWithTeamId: ALL_HANDS_TEAM_ID,
        });
        const olderMessageId = createId();
        const latestMessageId = createId();

        yield* db.memberAgentConversationState.update({
          where: { id: conversationId },
          data: { ongoingStreamId: "stream-preview" },
        });
        yield* db.memberAgentConversationAssistantMessage.create({
          data: {
            id: olderMessageId,
            conversationId,
            message: { id: olderMessageId, role: "assistant", parts: [] },
            createdAt: at(1),
          },
        });
        yield* db.memberAgentConversationAssistantMessage.create({
          data: {
            id: latestMessageId,
            conversationId,
            message: { id: latestMessageId, role: "assistant", parts: [] },
            schemaVersion: 2,
            transcriptSummary: LATEST_TRANSCRIPT_SUMMARY,
            createdAt: at(2),
          },
        });

        const asOwner = yield* runZQL(
          aiQueries.executionPreview.fn({ args: { id: conversationId }, ctx: brunoContext }),
        );
        const asCircleMember = yield* runZQL(
          aiQueries.executionPreview.fn({ args: { id: conversationId }, ctx: fabiaContext }),
        );

        expect(asOwner?.id).toBe(conversationId);
        expect(asOwner?.state?.ongoingStreamId).toBe("stream-preview");
        expect(asOwner?.assistantMessages.map(({ id }) => id)).toStrictEqual([latestMessageId]);
        expect(asOwner?.assistantMessages[0]?.message).toEqual({
          id: latestMessageId,
          role: "assistant",
          parts: [],
        });
        expect(asOwner?.assistantMessages[0]?.transcriptSummary).toEqual(LATEST_TRANSCRIPT_SUMMARY);
        expect(asOwner?.assistantMessages[0]).not.toHaveProperty("items");
        expect(asCircleMember?.id).toBe(conversationId);
      }).pipe(Effect.provide(layer())),
    { timeout: 30_000 },
  );

  it.effect(
    "relates the requester, the viewer's mute, and the originating post the card reads",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const conversationId = yield* seedExecuteConversation({
          memberId: BRUNO_MEMBER_ID,
          postId: DECISION_DEMO_POST_ID,
          createdAt: at(0),
          shareWithTeamId: ALL_HANDS_TEAM_ID,
        });

        yield* db.memberAgentConversationMute.create({
          data: { id: createId(), memberId: FABIA_MEMBER_ID, conversationId },
        });

        const asOwner = yield* runZQL(
          aiQueries.executionPreview.fn({ args: { id: conversationId }, ctx: brunoContext }),
        );
        const asCircleMember = yield* runZQL(
          aiQueries.executionPreview.fn({ args: { id: conversationId }, ctx: fabiaContext }),
        );

        expect(asOwner?.member?.user?.id).toBe(BRUNO_USER_ID);
        expect(asOwner?.mutes).toBeNull();
        expect(asOwner?.initiatedFromPostId).toBe(DECISION_DEMO_POST_ID);
        expect(asOwner?.initiatedFromPost?.teamId).toBe(ALL_HANDS_TEAM_ID);
        expect(asCircleMember?.mutes?.memberId).toBe(FABIA_MEMBER_ID);
        expect(asCircleMember?.initiatedFromPost?.teamId).toBe(ALL_HANDS_TEAM_ID);
      }).pipe(Effect.provide(layer())),
    { timeout: 30_000 },
  );

  it.effect(
    "leaves out an originating post the viewer's circles cannot read",
    () =>
      Effect.gen(function* () {
        const conversationId = yield* seedExecuteConversation({
          memberId: FABIA_MEMBER_ID,
          postId: FABIA_ONLY_MENTION_VISUAL_POST_ID,
          createdAt: at(0),
          shareWithTeamId: ALL_HANDS_TEAM_ID,
        });

        const asSharedViewer = yield* runZQL(
          aiQueries.executionPreview.fn({ args: { id: conversationId }, ctx: brunoContext }),
        );
        const asOwner = yield* runZQL(
          aiQueries.executionPreview.fn({ args: { id: conversationId }, ctx: fabiaContext }),
        );

        expect(asSharedViewer?.id).toBe(conversationId);
        expect(asSharedViewer?.initiatedFromPostId).toBe(FABIA_ONLY_MENTION_VISUAL_POST_ID);
        expect(asSharedViewer?.initiatedFromPost).toBeNull();
        expect(asOwner?.initiatedFromPost?.teamId).toBe(FABIA_TEAM_ID);
      }).pipe(Effect.provide(layer())),
    { timeout: 30_000 },
  );

  it.effect("hides inaccessible, deleted, and non-Execute conversations", () =>
    Effect.gen(function* () {
      const inaccessible = yield* seedExecuteConversation({
        memberId: FABIA_MEMBER_ID,
        postId: DECISION_DEMO_POST_ID,
        createdAt: at(0),
        shareWithTeamId: FABIA_TEAM_ID,
      });
      const deleted = yield* seedExecuteConversation({
        memberId: BRUNO_MEMBER_ID,
        postId: DECISION_DEMO_POST_ID,
        createdAt: at(1),
        deletedAt: at(2),
      });
      const chat = yield* seedExecuteConversation({
        memberId: BRUNO_MEMBER_ID,
        postId: DECISION_DEMO_POST_ID,
        createdAt: at(3),
        purpose: "chat",
      });
      const rows = yield* Effect.forEach([inaccessible, deleted, chat], (id) =>
        runZQL(aiQueries.executionPreview.fn({ args: { id }, ctx: brunoContext })),
      );

      expect(rows).toStrictEqual([undefined, undefined, undefined]);
    }).pipe(Effect.provide(layer())),
  );
});

describe("ai.conversationsForPost plan", () => {
  it("drives the post gate from the post's own runs over a scalar circle check", () => {
    const joins = queryJoins(
      aiQueries.conversationsForPost.fn({
        args: { postId: "post-1", teamId: "team-1" },
        ctx: brunoContext,
      }),
    );

    expect(
      joins.find(({ path }) => path === "memberAgentConversation>initiatedFromPost"),
    ).toMatchObject({ flip: false, scalar: undefined, pins: ["id"] });
    expect(
      joins.find(({ path }) => path === "memberAgentConversation>initiatedFromPost>team"),
    ).toMatchObject({ scalar: true, pins: ["id"] });
  });

  it("relates each run's turn state", () => {
    const relations = queryRelations(
      aiQueries.conversationsForPost.fn({
        args: { postId: "post-1", teamId: "team-1" },
        ctx: brunoContext,
      }),
    );

    expect(relations).toContain("memberAgentConversation.state");
  });
});

describe("run rows' pending tool approvals", () => {
  it.effect(
    "carries a run's pending approvals to the post's rows and the preview, without decided ones",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const conversationId = yield* seedExecuteConversation({
          memberId: BRUNO_MEMBER_ID,
          postId: DECISION_DEMO_POST_ID,
          createdAt: at(0),
          shareWithTeamId: ALL_HANDS_TEAM_ID,
        });
        const approval = (itemIndex: number, status: "Pending" | "Approved") =>
          db.agentToolApproval.create({
            data: {
              id: createId(),
              conversationId,
              toolCallId: "call-execute",
              itemIndex,
              memberId: BRUNO_MEMBER_ID,
              toolName: "mcp_linear__create_issue",
              argumentsDigest: `digest-${itemIndex}`,
              status,
              expiresAt: at(30),
            },
          });

        const pending = yield* approval(0, "Pending");
        yield* approval(1, "Approved");

        const forPost = yield* runZQL(
          aiQueries.conversationsForPost.fn({
            args: { postId: DECISION_DEMO_POST_ID, teamId: ALL_HANDS_TEAM_ID },
            ctx: fabiaContext,
          }),
        );
        const preview = yield* runZQL(
          aiQueries.executionPreview.fn({ args: { id: conversationId }, ctx: fabiaContext }),
        );

        expect(
          forPost.find(({ id }) => id === conversationId)?.toolApprovals.map(({ id }) => id),
        ).toStrictEqual([pending.id]);
        expect(preview?.toolApprovals.map(({ id }) => id)).toStrictEqual([pending.id]);
      }).pipe(Effect.provide(layer())),
    { timeout: 30_000 },
  );
});

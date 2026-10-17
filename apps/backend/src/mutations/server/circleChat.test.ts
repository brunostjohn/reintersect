import { beforeEach, describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import { STRUCTURING_CONTRACT_VERSION } from "@reintersect/chat-structuring/contract";
import {
  ALL_HANDS_OWNER_TEAM_MEMBER_ID,
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  PrismaService,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { teamMemberReadState, teamMemberReadStateSelect } from "@reintersect/database/turnState";
import { createUlid } from "@reintersect/database/ulid";
import { CircleChatUnavailableError } from "@reintersect/effect/errors";
import { NotificationKeys } from "@reintersect/effect/schema";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import {
  createTextAnchor,
  projectAnchorText,
  quoteNode,
  textDocument,
} from "@reintersect/tiptap/isomorphic";
import { InvalidArgumentException } from "@reintersect/zero/effect/errors";
import { circleChatSystemMutators } from "@reintersect/zero/mutations";
import { Cause, Effect, Exit, Option, Schema } from "effect";
import { vi } from "vitest";
import {
  BRUNO_CTX,
  createServerTestLayer,
  MockConfigProvider,
  runMutator,
  validParagraphContent,
} from "#__test__/index";
import { circleChatServerMutators } from "#mutations/server/circleChat";
import { commentServerMutators } from "#mutations/server/comment";

const flag = vi.hoisted(() => ({ enabled: true, offOrgIds: new Set<string>() }));

vi.mock("#circleChat/flag", async (importOriginal) => {
  const actual = await importOriginal<typeof import("#circleChat/flag")>();
  const effect = await import("effect");

  return {
    ...actual,
    circleChatEnabled: ({ orgId }: { readonly orgId: string }) =>
      effect.Effect.succeed(flag.enabled && !flag.offOrgIds.has(orgId)),
  };
});

const sendArgs = (postId?: string) => {
  const createdAt = Date.now();

  return {
    teamId: ALL_HANDS_TEAM_ID,
    id: createId(),
    eventId: createUlid(createdAt),
    createdAt,
    content: validParagraphContent,
    postId,
  };
};

const unavailableReason = (exit: Exit.Exit<unknown, unknown>) =>
  Exit.match(exit, {
    onSuccess: () => Option.none(),
    onFailure: (cause) =>
      Cause.failureOption(cause).pipe(
        Option.filter(Schema.is(CircleChatUnavailableError)),
        Option.filter(({ teamId }) => teamId === ALL_HANDS_TEAM_ID),
        Option.map(({ reason }) => reason),
      ),
  }).pipe(Option.getOrNull);

const sendUnfiled = Effect.fn("test.sendUnfiled")(function* () {
  const args = sendArgs();

  yield* runMutator(circleChatServerMutators.send, { args, ctx: BRUNO_CTX });

  return args.id;
});

const startConversation = Effect.fn("test.startConversation")(function* (messageId: string) {
  const postId = createId();
  const correctionId = createId();

  yield* runMutator(circleChatServerMutators.startConversation, {
    args: { teamId: ALL_HANDS_TEAM_ID, messageId, postId, correctionId },
    ctx: BRUNO_CTX,
  });

  return { postId, correctionId };
});

const SHARED_WORKSPACE_PEER = {
  kind: "reintersect",
  role: "host",
  status: "active",
  organizationId: SANDBOX_ORG_ID,
  displayName: "Globex",
} as const;

const SLACK_CHANNEL_PEER = {
  kind: "slack",
  role: "peer",
  status: "active",
  chatChannelId: "C123",
  chatChannelKind: "text",
  displayName: "Acme Slack",
} as const;

const connectAllHands = Effect.fn("test.connectAllHands")(function* (
  others: ReadonlyArray<typeof SHARED_WORKSPACE_PEER | typeof SLACK_CHANNEL_PEER>,
) {
  const db = yield* PrismaService;

  yield* db.teamConnection.create({
    data: {
      status: "active",
      secret: { create: { linkNonce: createId() } },
      peers: {
        create: [
          {
            kind: "reintersect",
            role: "peer",
            status: "active",
            teamId: ALL_HANDS_TEAM_ID,
            displayName: "Acme",
          },
          ...others,
        ],
      },
    },
  });
});

const capturedEvents = Effect.fn("test.capturedEvents")(function* (event: string) {
  const posthog = yield* PosthogTest;

  const events = yield* posthog.getCapturedEvents;

  return events.filter((captured) => captured.event === event);
});

describe("[zero.server] circleChat.send", () => {
  beforeEach(() => {
    flag.enabled = true;
    flag.offOrgIds = new Set();
  });

  it.effect(
    "writes an unfiled message and schedules its mention, search and structuring work",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const bgJobs = yield* BackgroundJobsTest;

        const messageId = yield* sendUnfiled();

        const message = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
          where: { id: messageId },
        });
        const entry = yield* db.circleStreamEntry.findUniqueOrThrow({ where: { messageId } });
        const jobs = yield* bgJobs.getScheduledJobs;

        expect(message).toMatchObject({
          postId: null,
          teamId: ALL_HANDS_TEAM_ID,
          filing: "pending",
          authorId: BRUNO_MEMBER_ID,
        });
        expect(entry).toMatchObject({ kind: "message", teamId: ALL_HANDS_TEAM_ID });
        expect(jobs).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              jobId: "create-comment-notifications",
              payload: expect.objectContaining({ commentId: messageId }),
            }),
            expect.objectContaining({
              jobId: "sync-comment-to-meilisearch",
              payload: { commentId: messageId },
            }),
          ]),
        );
        expect(jobs.some((job) => job.jobId === "extract-post-memories")).toBe(false);
        expect(yield* capturedEvents("circle_chat_message_sent")).toEqual([
          expect.objectContaining({
            properties: expect.objectContaining({
              message_id: messageId,
              filed: false,
              has_inline_reply: false,
              attachment_count: 0,
              quote_count: 0,
            }),
          }),
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "files a pane reply explicitly and schedules memory extraction for its conversation",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const bgJobs = yield* BackgroundJobsTest;

        const { postId } = yield* startConversation(yield* sendUnfiled());
        const args = sendArgs(postId);

        yield* runMutator(circleChatServerMutators.send, { args, ctx: BRUNO_CTX });

        const message = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
          where: { id: args.id },
        });
        const event = yield* db.teamMessageBoardPostEvent.findUniqueOrThrow({
          where: { replyId: args.id },
        });
        const jobs = yield* bgJobs.getScheduledJobs;

        expect(message).toMatchObject({ postId, teamId: ALL_HANDS_TEAM_ID, filing: "explicit" });
        expect(event.rootPostId).toBe(postId);
        expect(jobs).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ jobId: "extract-post-memories", payload: { postId } }),
          ]),
        );
        expect(yield* capturedEvents("circle_chat_message_sent")).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              properties: expect.objectContaining({ message_id: args.id, filed: true }),
            }),
          ]),
        );
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "accepts a quote of an unfiled chat message and counts it on the sent event",
    Effect.fn(
      function* () {
        const quotedId = yield* sendUnfiled();
        const sourceText = projectAnchorText(validParagraphContent);
        const args = {
          ...sendArgs(),
          content: {
            type: "doc",
            content: [
              quoteNode({
                source: { kind: "reply", id: quotedId },
                anchor: createTextAnchor({ text: sourceText, start: 0, end: "Hello".length }),
                content: [{ type: "paragraph", content: [{ type: "text", text: "Hello" }] }],
              }),
              { type: "paragraph", content: [{ type: "text", text: "Same" }] },
            ],
          },
        };

        yield* runMutator(circleChatServerMutators.send, { args, ctx: BRUNO_CTX });

        expect(yield* capturedEvents("circle_chat_message_sent")).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              properties: expect.objectContaining({ message_id: args.id, quote_count: 1 }),
            }),
          ]),
        );
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "refuses to write while the flag is off",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        flag.enabled = false;

        const args = sendArgs();
        const result = yield* runMutator(circleChatServerMutators.send, {
          args,
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(unavailableReason(result)).toBe("disabled");
        expect(
          yield* db.teamMessageBoardPostComment.findUnique({ where: { id: args.id } }),
        ).toBeNull();
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "refuses to write in a posts-only circle",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* db.team.update({ where: { id: ALL_HANDS_TEAM_ID }, data: { kind: "posts" } });

        const args = sendArgs();
        const result = yield* runMutator(circleChatServerMutators.send, {
          args,
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(unavailableReason(result)).toBe("posts");
        expect(
          yield* db.teamMessageBoardPostComment.findUnique({ where: { id: args.id } }),
        ).toBeNull();
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "writes in a circle shared with another workspace that has chat on",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* connectAllHands([SHARED_WORKSPACE_PEER, SLACK_CHANNEL_PEER]);

        const args = sendArgs();

        yield* runMutator(circleChatServerMutators.send, { args, ctx: BRUNO_CTX });

        const entry = yield* db.circleStreamEntry.findUnique({ where: { messageId: args.id } });

        expect(entry?.kind).toBe("message");
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "refuses to write in a circle shared with a workspace that has chat off",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        flag.offOrgIds = new Set([SANDBOX_ORG_ID]);

        yield* connectAllHands([SHARED_WORKSPACE_PEER, SLACK_CHANNEL_PEER]);

        const args = sendArgs();
        const result = yield* runMutator(circleChatServerMutators.send, {
          args,
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(unavailableReason(result)).toBe("connected");
        expect(
          yield* db.teamMessageBoardPostComment.findUnique({ where: { id: args.id } }),
        ).toBeNull();
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "writes in a circle connected only to a Slack channel",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* connectAllHands([SLACK_CHANNEL_PEER]);

        const args = sendArgs();

        yield* runMutator(circleChatServerMutators.send, { args, ctx: BRUNO_CTX });

        const entry = yield* db.circleStreamEntry.findUnique({ where: { messageId: args.id } });

        expect(entry?.kind).toBe("message");
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] circleChat corrections", () => {
  beforeEach(() => {
    flag.enabled = true;
    flag.offOrgIds = new Set();
  });

  it.effect(
    "writes the correction before its person placement logs",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const first = yield* sendUnfiled();
        const { postId, correctionId } = yield* startConversation(first);
        const second = yield* sendUnfiled();
        const moveCorrectionId = createId();

        yield* runMutator(circleChatServerMutators.moveMessages, {
          args: {
            teamId: ALL_HANDS_TEAM_ID,
            messageIds: [second],
            toPostId: postId,
            correctionId: moveCorrectionId,
          },
          ctx: BRUNO_CTX,
        });

        const started = yield* db.conversationCorrection.findUniqueOrThrow({
          where: { id: correctionId },
        });
        const moved = yield* db.conversationCorrection.findUniqueOrThrow({
          where: { id: moveCorrectionId },
        });
        const logs = yield* db.messagePlacementLog.findMany({
          where: { correctionId: { in: [correctionId, moveCorrectionId] } },
          orderBy: { createdAt: "asc" },
        });
        const placed = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
          where: { id: second },
        });

        expect(started).toMatchObject({
          teamId: ALL_HANDS_TEAM_ID,
          kind: "start_conversation",
          actorId: BRUNO_MEMBER_ID,
          messageIds: [first],
          fromPostId: null,
          toPostId: postId,
        });
        expect(moved).toMatchObject({ kind: "move", messageIds: [second], toPostId: postId });
        expect(logs).toHaveLength(2);
        expect(logs).toEqual(
          expect.arrayContaining(
            [
              [first, correctionId],
              [second, moveCorrectionId],
            ].map(([messageId, requestKey]) =>
              expect.objectContaining({
                teamId: ALL_HANDS_TEAM_ID,
                messageId,
                requestKey,
                correctionId: requestKey,
                pass: "correction",
                role: "primary",
                pipeline: "person",
                provider: "person",
                contractVersion: STRUCTURING_CONTRACT_VERSION,
                chosen: postId,
                outcome: "applied",
                filing: "corrected",
                source: "person",
                actorId: BRUNO_MEMBER_ID,
              }),
            ),
          ),
        );
        expect(placed).toMatchObject({ postId, filing: "corrected" });
        expect(
          (yield* capturedEvents("circle_chat_correction_made")).map(
            ({ properties }) => properties?.kind,
          ),
        ).toEqual(["start_conversation", "move"]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "confirms an Agreed conversation through the decision server mutator",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const bgJobs = yield* BackgroundJobsTest;

        const agreedMessageId = yield* sendUnfiled();
        const { postId } = yield* startConversation(agreedMessageId);
        const decisionRunId = createId();
        const correctionId = createId();

        yield* db.conversationCard.update({
          where: { id: postId },
          data: { phase: "agreed", agreedMessageId },
        });
        yield* runMutator(circleChatServerMutators.confirmAgreed, {
          args: {
            teamId: ALL_HANDS_TEAM_ID,
            postId,
            decisionRunId,
            resultDecisionId: createId(),
            correctionId,
          },
          ctx: BRUNO_CTX,
        });

        const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({ where: { id: postId } });
        const correction = yield* db.conversationCorrection.findUniqueOrThrow({
          where: { id: correctionId },
        });
        const gathering = (yield* bgJobs.getScheduledJobs).filter(
          (job) => job.jobId === "gather-post-decision",
        );

        expect(post.latestDecisionRunId).toBe(decisionRunId);
        expect(gathering).toEqual([
          expect.objectContaining({
            payload: { decisionRunId, anchorReplyId: agreedMessageId },
            idempotencyKey: `${decisionRunId}-gather`,
          }),
        ]);
        expect(correction).toMatchObject({
          kind: "confirm_agreed",
          messageIds: [agreedMessageId],
          fromPostId: postId,
          fromPhase: "agreed",
          cardRevision: 0,
        });
        expect(yield* capturedEvents("decision_created")).toHaveLength(1);
        expect(yield* capturedEvents("circle_chat_agreed_confirmed")).toEqual([
          expect.objectContaining({
            properties: expect.objectContaining({
              conversation_id: postId,
              decision_run_id: decisionRunId,
              has_agreed_message: true,
            }),
          }),
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "confirms without an anchor once the agreed message has moved to another conversation",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const agreedMessageId = yield* sendUnfiled();
        const { postId } = yield* startConversation(agreedMessageId);
        const { postId: elsewhere } = yield* startConversation(yield* sendUnfiled());
        const correctionId = createId();

        yield* db.conversationCard.update({
          where: { id: postId },
          data: { phase: "agreed", agreedMessageId },
        });
        yield* runMutator(circleChatServerMutators.moveMessages, {
          args: {
            teamId: ALL_HANDS_TEAM_ID,
            messageIds: [agreedMessageId],
            toPostId: elsewhere,
            correctionId: createId(),
          },
          ctx: BRUNO_CTX,
        });
        yield* runMutator(circleChatServerMutators.confirmAgreed, {
          args: {
            teamId: ALL_HANDS_TEAM_ID,
            postId,
            decisionRunId: createId(),
            resultDecisionId: createId(),
            correctionId,
          },
          ctx: BRUNO_CTX,
        });

        expect(
          yield* db.conversationCorrection.findUniqueOrThrow({ where: { id: correctionId } }),
        ).toMatchObject({ kind: "confirm_agreed", messageIds: [] });
        expect(yield* capturedEvents("circle_chat_agreed_confirmed")).toEqual([
          expect.objectContaining({
            properties: expect.objectContaining({ has_agreed_message: false }),
          }),
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

const mergeTwoConversations = Effect.fn("test.mergeTwoConversations")(function* () {
  const first = yield* sendUnfiled();
  const second = yield* sendUnfiled();
  const { postId: source } = yield* startConversation(first);
  const { postId: target } = yield* startConversation(yield* sendUnfiled());
  const mergeCorrectionId = createId();

  yield* runMutator(circleChatServerMutators.moveMessages, {
    args: {
      teamId: ALL_HANDS_TEAM_ID,
      messageIds: [second],
      toPostId: source,
      correctionId: createId(),
    },
    ctx: BRUNO_CTX,
  });
  yield* runMutator(circleChatServerMutators.mergeConversations, {
    args: {
      teamId: ALL_HANDS_TEAM_ID,
      sourcePostId: source,
      targetPostId: target,
      correctionId: mergeCorrectionId,
    },
    ctx: BRUNO_CTX,
  });

  return { source, target, mergedIds: [first, second], mergeCorrectionId };
});

describe("[zero.server] circleChat.unmergeConversation", () => {
  beforeEach(() => {
    flag.enabled = true;
    flag.offOrgIds = new Set();
  });

  it.effect(
    "moves back exactly the messages the merge recorded",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const { source, target, mergedIds, mergeCorrectionId } = yield* mergeTwoConversations();
        const correctionId = createId();

        yield* runMutator(circleChatServerMutators.unmergeConversation, {
          args: {
            teamId: ALL_HANDS_TEAM_ID,
            postId: source,
            mergeCorrectionId,
            messageIds: [],
            correctionId,
          },
          ctx: BRUNO_CTX,
        });

        expect(
          yield* db.teamMessageBoardPost.findUniqueOrThrow({ where: { id: source } }),
        ).toMatchObject({ mergedIntoPostId: null });
        expect(
          yield* db.teamMessageBoardPostComment.findMany({
            where: { id: { in: mergedIds } },
            select: { postId: true },
          }),
        ).toEqual([{ postId: source }, { postId: source }]);
        expect(
          yield* db.conversationCorrection.findUniqueOrThrow({ where: { id: correctionId } }),
        ).toMatchObject({ kind: "unmerge", fromPostId: target, toPostId: source });
        expect(
          (yield* capturedEvents("circle_chat_correction_made")).map(
            ({ properties }) => properties?.kind,
          ),
        ).toContain("unmerge");
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "refuses once the structurer has filed new messages into the target",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const { source, target, mergeCorrectionId } = yield* mergeTwoConversations();
        const merge = yield* db.conversationCorrection.findUniqueOrThrow({
          where: { id: mergeCorrectionId },
        });

        yield* db.conversationCorrection.update({
          where: { id: mergeCorrectionId },
          data: { createdAt: new Date(merge.createdAt.getTime() - 1000) },
        });

        const late = yield* sendUnfiled();

        yield* runMutator(circleChatSystemMutators.applyStructuring, {
          args: {
            teamId: ALL_HANDS_TEAM_ID,
            requestKey: createId(),
            newConversations: [],
            placements: [{ messageId: late, conversation: target }],
            cardUpdates: [],
            phaseChanges: [],
          },
          ctx: BRUNO_CTX,
        });

        const result = yield* runMutator(circleChatServerMutators.unmergeConversation, {
          args: {
            teamId: ALL_HANDS_TEAM_ID,
            postId: source,
            mergeCorrectionId,
            messageIds: [],
            correctionId: createId(),
          },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(Exit.isFailure(result)).toBe(true);
        expect(result).toEqual(
          Exit.fail(
            new InvalidArgumentException({
              message: "New messages were filed into that conversation since the merge",
              argumentName: "mergeCorrectionId",
            }),
          ),
        );
        expect(
          yield* db.teamMessageBoardPost.findUniqueOrThrow({ where: { id: source } }),
        ).toMatchObject({ mergedIntoPostId: target });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] circleChat.dismissProactive", () => {
  beforeEach(() => {
    flag.enabled = true;
    flag.offOrgIds = new Set();
  });

  it.effect(
    "records helpful feedback without dismissing and captures it",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const messageId = yield* sendUnfiled();
        const proactive = yield* db.proactiveMessage.create({
          data: { teamId: ALL_HANDS_TEAM_ID, messageId, kind: "answerable" },
        });

        yield* runMutator(circleChatServerMutators.dismissProactive, {
          args: {
            teamId: ALL_HANDS_TEAM_ID,
            proactiveId: proactive.id,
            feedback: "helpful",
            dismiss: false,
          },
          ctx: BRUNO_CTX,
        });

        expect(
          yield* db.proactiveMessage.findUniqueOrThrow({ where: { id: proactive.id } }),
        ).toMatchObject({ feedback: "helpful", dismissedAt: null });
        expect(yield* capturedEvents("circle_chat_proactive_feedback")).toEqual([
          expect.objectContaining({
            properties: expect.objectContaining({
              proactive_id: proactive.id,
              proactive_case: "answerable",
              feedback: "helpful",
            }),
          }),
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] circleChat status icons", () => {
  beforeEach(() => {
    flag.enabled = true;
    flag.offOrgIds = new Set();
  });

  it.effect(
    "passes the icon through rename and an accepted proposal",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const [renamed, proposed] = yield* Effect.all([
          db.circleStatus.create({
            data: {
              teamId: ALL_HANDS_TEAM_ID,
              phase: "waiting",
              label: "Blocked",
              state: "active",
            },
          }),
          db.circleStatus.create({
            data: {
              teamId: ALL_HANDS_TEAM_ID,
              phase: "doing",
              label: "Shipping",
              state: "proposed",
            },
          }),
        ]);

        yield* runMutator(circleChatServerMutators.renameStatus, {
          args: {
            teamId: ALL_HANDS_TEAM_ID,
            statusId: renamed.id,
            label: "On hold",
            icon: "hourglass",
          },
          ctx: BRUNO_CTX,
        });
        yield* runMutator(circleChatServerMutators.reviewStatusProposal, {
          args: { teamId: ALL_HANDS_TEAM_ID, statusId: proposed.id, accept: true, icon: "rocket" },
          ctx: BRUNO_CTX,
        });

        expect(
          yield* db.circleStatus.findUniqueOrThrow({ where: { id: renamed.id } }),
        ).toMatchObject({ label: "On hold", icon: "hourglass" });
        expect(
          yield* db.circleStatus.findUniqueOrThrow({ where: { id: proposed.id } }),
        ).toMatchObject({ state: "active", icon: "rocket" });
        expect(yield* capturedEvents("circle_chat_status_proposal_resolved")).toHaveLength(1);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] circleChat.createStatus", () => {
  beforeEach(() => {
    flag.enabled = true;
    flag.offOrgIds = new Set();
  });

  const createArgs = () => ({
    teamId: ALL_HANDS_TEAM_ID,
    id: createId(),
    phase: "waiting" as const,
    label: "Waiting on legal",
    icon: "scale" as const,
  });

  it.effect(
    "adds the status and captures it without the label",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const args = createArgs();

        yield* runMutator(circleChatServerMutators.createStatus, { args, ctx: BRUNO_CTX });

        const events = yield* capturedEvents("circle_chat_custom_status_created");

        expect(yield* db.circleStatus.findUniqueOrThrow({ where: { id: args.id } })).toMatchObject({
          state: "active",
          phase: "waiting",
          label: "Waiting on legal",
          icon: "scale",
        });
        expect(events).toEqual([
          expect.objectContaining({
            properties: expect.objectContaining({
              status_id: args.id,
              phase: "waiting",
              has_icon: true,
            }),
          }),
        ]);
        expect(events[0]?.properties).not.toHaveProperty("label");
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "refuses while circle chat is off for the workspace",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        flag.enabled = false;

        const args = createArgs();
        const result = yield* runMutator(circleChatServerMutators.createStatus, {
          args,
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(unavailableReason(result)).toBe("disabled");
        expect(yield* db.circleStatus.findUnique({ where: { id: args.id } })).toBeNull();
        expect(yield* capturedEvents("circle_chat_custom_status_created")).toEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] circleChat corrections rebind references", () => {
  beforeEach(() => {
    flag.enabled = true;
    flag.offOrgIds = new Set();
  });

  it.effect(
    "rebinds the resources and links of both conversations a move touches",
    Effect.fn(
      function* () {
        const bgJobs = yield* BackgroundJobsTest;

        const { postId: from } = yield* startConversation(yield* sendUnfiled());
        const moving = yield* sendUnfiled();
        const { postId: to } = yield* startConversation(yield* sendUnfiled());

        yield* runMutator(circleChatServerMutators.moveMessages, {
          args: {
            teamId: ALL_HANDS_TEAM_ID,
            messageIds: [moving],
            toPostId: from,
            correctionId: createId(),
          },
          ctx: BRUNO_CTX,
        });

        const scheduledBefore = (yield* bgJobs.getScheduledJobs).length;

        yield* runMutator(circleChatServerMutators.moveMessages, {
          args: {
            teamId: ALL_HANDS_TEAM_ID,
            messageIds: [moving],
            toPostId: to,
            correctionId: createId(),
          },
          ctx: BRUNO_CTX,
        });

        const binds = (yield* bgJobs.getScheduledJobs)
          .slice(scheduledBefore)
          .filter(({ jobId }) => jobId === "bind-post-resources" || jobId === "bind-post-links")
          .map(({ jobId, payload }) => ({ jobId, payload }));

        expect(binds).toEqual(
          expect.arrayContaining([
            { jobId: "bind-post-resources", payload: { postId: from } },
            { jobId: "bind-post-resources", payload: { postId: to } },
            { jobId: "bind-post-links", payload: { postId: from, derived: false } },
            { jobId: "bind-post-links", payload: { postId: to, derived: false } },
          ]),
        );
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] circleChat.setStatus notifications", () => {
  beforeEach(() => {
    flag.enabled = true;
    flag.offOrgIds = new Set();
  });

  it.effect(
    "schedules the status notifications once a person's status applies",
    Effect.fn(
      function* () {
        const bgJobs = yield* BackgroundJobsTest;

        const { postId } = yield* startConversation(yield* sendUnfiled());
        const changeId = createId();

        yield* runMutator(circleChatServerMutators.setStatus, {
          args: {
            teamId: ALL_HANDS_TEAM_ID,
            postId,
            phase: "done",
            changeId,
            correctionId: createId(),
          },
          ctx: BRUNO_CTX,
        });

        const scheduled = (yield* bgJobs.getScheduledJobs).filter(
          ({ jobId }) => jobId === "notify-conversation-status-change",
        );

        expect(scheduled).toEqual([
          expect.objectContaining({
            payload: { teamId: ALL_HANDS_TEAM_ID, postId, changeId },
            idempotencyKey: changeId,
          }),
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] comment.create on a merged conversation", () => {
  beforeEach(() => {
    flag.enabled = true;
    flag.offOrgIds = new Set();
  });

  it.effect(
    "refuses a reply into a conversation that was merged away",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const { source } = yield* mergeTwoConversations();
        const id = createId();
        const createdAt = Date.now();

        const result = yield* runMutator(commentServerMutators.create, {
          args: {
            id,
            postId: source,
            content: textDocument("Friday works"),
            createdAt,
            eventId: createUlid(createdAt),
            threadSubscriberId: createId(),
            postSubscriberId: createId(),
          },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(Exit.isFailure(result)).toBe(true);
        expect(yield* db.teamMessageBoardPostComment.findUnique({ where: { id } })).toBeNull();
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] circleChat.markRead conversations", () => {
  beforeEach(() => {
    flag.enabled = true;
    flag.offOrgIds = new Set();
  });

  const flagUnread = Effect.fn("test.flagUnread")(function* (postId: string) {
    const db = yield* PrismaService;

    yield* db.teamMessageBoardPostSubscriber.upsert({
      where: {
        postId_teamMemberId: { postId, teamMemberId: ALL_HANDS_OWNER_TEAM_MEMBER_ID },
      },
      create: {
        id: createId(),
        postId,
        teamMemberId: ALL_HANDS_OWNER_TEAM_MEMBER_ID,
        hasUnreadActivity: true,
      },
      update: { hasUnreadActivity: true },
    });
  });

  const unreadFlagOf = (postId: string) =>
    Effect.flatMap(PrismaService, (db) =>
      db.teamMessageBoardPostSubscriber.findUniqueOrThrow({
        where: {
          postId_teamMemberId: { postId, teamMemberId: ALL_HANDS_OWNER_TEAM_MEMBER_ID },
        },
        select: { hasUnreadActivity: true },
      }),
    );

  it.effect(
    "reads a chat-born conversation that has no feed event, with its notifications and pushes",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const backgroundJobs = yield* BackgroundJobsTest;

        const notificationId = createId();
        const messageId = yield* sendUnfiled();
        const { postId } = yield* startConversation(messageId);
        const entry = yield* db.circleStreamEntry.findUniqueOrThrow({ where: { messageId } });

        yield* flagUnread(postId);
        yield* db.notification.create({
          data: {
            id: notificationId,
            body: "Unread post activity",
            data: {},
            memberId: BRUNO_MEMBER_ID,
            notificationType: "new-post-activity",
            readKeys: [NotificationKeys.post(postId)],
          },
        });
        yield* runMutator(circleChatServerMutators.markRead, {
          args: { teamId: ALL_HANDS_TEAM_ID, entryId: entry.id },
          ctx: BRUNO_CTX,
        });

        expect(yield* db.teamMessageBoardEvent.findFirst({ where: { postId } })).toBeNull();
        expect(yield* unreadFlagOf(postId)).toStrictEqual({ hasUnreadActivity: false });
        expect(
          yield* db.notification.findUniqueOrThrow({
            where: { id: notificationId },
            select: { isRead: true },
          }),
        ).toStrictEqual({ isRead: true });
        expect(yield* backgroundJobs.getScheduledJobs).toContainEqual(
          expect.objectContaining({
            jobId: "queue-push-notification-dismissals",
            payload: { ids: [notificationId], userId: BRUNO_CTX.userId },
          }),
        );
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "keeps a conversation unread while a message in it is after the watermark",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const firstId = yield* sendUnfiled();
        const secondId = yield* sendUnfiled();
        const first = yield* db.circleStreamEntry.findUniqueOrThrow({
          where: { messageId: firstId },
        });
        const second = yield* db.circleStreamEntry.findUniqueOrThrow({
          where: { messageId: secondId },
        });
        const firstIsOlder = first.id < second.id;
        const { postId } = yield* startConversation(firstIsOlder ? secondId : firstId);

        yield* flagUnread(postId);
        yield* runMutator(circleChatServerMutators.markRead, {
          args: { teamId: ALL_HANDS_TEAM_ID, entryId: firstIsOlder ? first.id : second.id },
          ctx: BRUNO_CTX,
        });

        expect(yield* unreadFlagOf(postId)).toStrictEqual({ hasUnreadActivity: true });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "changes nothing in a posts-only circle",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const messageId = yield* sendUnfiled();
        const { postId } = yield* startConversation(messageId);
        const entry = yield* db.circleStreamEntry.findUniqueOrThrow({ where: { messageId } });
        const watermark = db.teamMember
          .findUniqueOrThrow({
            where: { id: ALL_HANDS_OWNER_TEAM_MEMBER_ID },
            select: teamMemberReadStateSelect,
          })
          .pipe(Effect.map(teamMemberReadState));

        yield* flagUnread(postId);
        yield* db.team.update({ where: { id: ALL_HANDS_TEAM_ID }, data: { kind: "posts" } });

        const before = yield* watermark;
        const result = yield* runMutator(circleChatServerMutators.markRead, {
          args: { teamId: ALL_HANDS_TEAM_ID, entryId: entry.id },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(unavailableReason(result)).toBe("posts");
        expect(yield* unreadFlagOf(postId)).toStrictEqual({ hasUnreadActivity: true });
        expect(yield* watermark).toStrictEqual(before);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "settles without reading once the reader is no longer in the circle",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const messageId = yield* sendUnfiled();
        const { postId } = yield* startConversation(messageId);
        const entry = yield* db.circleStreamEntry.findUniqueOrThrow({ where: { messageId } });
        const watermark = db.teamMember
          .findUniqueOrThrow({
            where: { id: ALL_HANDS_OWNER_TEAM_MEMBER_ID },
            select: teamMemberReadStateSelect,
          })
          .pipe(Effect.map(teamMemberReadState));

        yield* flagUnread(postId);
        yield* db.teamMember.update({
          where: { id: ALL_HANDS_OWNER_TEAM_MEMBER_ID },
          data: { disabled: true },
        });

        const before = yield* watermark;
        yield* runMutator(circleChatServerMutators.markRead, {
          args: { teamId: ALL_HANDS_TEAM_ID, entryId: entry.id },
          ctx: BRUNO_CTX,
        });

        expect(yield* unreadFlagOf(postId)).toStrictEqual({ hasUnreadActivity: true });
        expect(yield* watermark).toStrictEqual(before);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

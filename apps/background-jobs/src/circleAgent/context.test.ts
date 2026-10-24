import type { RetrieveOptions } from "@reintersect/agent-memory";
import type { ConnectPeerStatus } from "@reintersect/effect/schema";
import type { EvaluateFeatureFlagOptions } from "@reintersect/effect/services";
import type { CircleAgentContextTurn } from "./contextTypes";
import { describe, expect, it } from "@effect/vitest";
import { AgentMemory } from "@reintersect/agent-memory";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
  testPostId,
} from "@reintersect/database";
import {
  MeilisearchError,
  MeilisearchSearchCause,
  PosthogError,
  PosthogFeatureFlagCause,
} from "@reintersect/effect/errors";
import { LADDER_REVISION } from "@reintersect/effect/imageVariants";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { S3Service } from "@reintersect/effect/services";
import { makeAgentBlockNode } from "@reintersect/tiptap/isomorphic";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Layer, Option, Ref } from "effect";
import { vi } from "vitest";
import { CodingEnvironmentVariables } from "#services/codingEnvironmentVariables";
import { VideoMedia } from "#services/videoMedia";
import { ensureAgentActor } from "./actor";
import { circleAgentCheckBackSourceKey } from "./checkBackTypes";
import { loadCircleAgentContext } from "./context";
import { CircleAgentHandoff } from "./contextTypes";
import { CIRCLE_AGENT_MEMORY_LIMIT } from "./memoryPrefetch";
import { circleAgentMessage } from "./prompt";
import { CIRCLE_AGENT_THREAD_REPLY_LIMIT, CIRCLE_AGENT_THREAD_REPLY_MAX_CHARS } from "./transcript";

const TEST_TIMEOUT = { timeout: 60_000 };

const POST_ID = testPostId(0);

const SECRET = "sk-live-circle-agent-secret";

const CIRCLE_SCOPE = { kind: "circle", organizationId: REINTERSECT_ORG_ID, teamId: FRENS_TEAM_ID };

const WORKSPACE_SCOPE = { kind: "workspace", organizationId: REINTERSECT_ORG_ID };

const DESIGN_TEAM_ID = "circle-agent-design-public";

const DESIGN_SCOPE = { kind: "circle", organizationId: REINTERSECT_ORG_ID, teamId: DESIGN_TEAM_ID };

interface CircleOptions {
  readonly id: string;
  readonly orgId: string;
  readonly visibility: "public" | "private";
}

const createCircle = ({ id, orgId, visibility }: CircleOptions) =>
  Effect.flatMap(PrismaService, (db) =>
    db.team.create({
      data: {
        id,
        name: id,
        slug: id,
        emoji: "💬",
        orgId,
        visibility,
        agentMemories: {
          create: {
            organizationId: orgId,
            scopeKind: "circle",
            scopeKey: `circle:${id}`,
            kind: "knowledge",
            text: `The ${id} circle remembers its digest window.`,
            contentHash: `${id}-memory`,
          },
        },
        head: { create: { createdAt: new Date() } },
      },
    }),
  );

const seedOtherCircles = Effect.all([
  createCircle({ id: DESIGN_TEAM_ID, orgId: REINTERSECT_ORG_ID, visibility: "public" }),
  createCircle({
    id: "circle-agent-hidden-private",
    orgId: REINTERSECT_ORG_ID,
    visibility: "private",
  }),
  createCircle({ id: "circle-agent-sandbox-public", orgId: SANDBOX_ORG_ID, visibility: "public" }),
]);

type Retrieve = (options: RetrieveOptions) => Effect.Effect<ReadonlyArray<unknown>, Error>;

const retrievedMemory = (index: number) => ({
  id: `memory-${index}`,
  text: `Fact ${index} mentions ${SECRET}`,
  kind: "fact",
  scope: CIRCLE_SCOPE,
  createdAt: new Date(`2026-08-0${(index % 9) + 1}T00:00:00.000Z`),
  sources: [{ kind: "post", permalink: "https://example.test/private", label: "Private" }],
});

const returningMemories: Retrieve = () =>
  Effect.succeed(Array.makeBy(CIRCLE_AGENT_MEMORY_LIMIT + 2, retrievedMemory));

const agentMemoryLayer = (retrieve: Retrieve): Layer.Layer<AgentMemory> =>
  Layer.succeed(AgentMemory, { retrieve } as unknown as AgentMemory);

const environmentLayer: Layer.Layer<CodingEnvironmentVariables> = Layer.succeed(
  CodingEnvironmentVariables,
  {
    effective: () => Effect.succeed({ sensitiveValues: [SECRET] }),
  } as unknown as CodingEnvironmentVariables,
);

const stubLayer = (retrieve: Retrieve) =>
  Layer.mergeAll(
    createAllDbsLayer({ seed: true }),
    agentMemoryLayer(retrieve),
    environmentLayer,
    Layer.succeed(S3Service, {} as never),
    Layer.succeed(VideoMedia, {} as never),
  );

const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

interface TurnOptions {
  readonly sourceReplyId?: string | null;
  readonly threadRootId?: string | null;
  readonly checkBackId?: string;
}

const turnFor = ({
  sourceReplyId = null,
  threadRootId = null,
  checkBackId,
}: TurnOptions = {}): CircleAgentContextTurn => ({
  organizationId: REINTERSECT_ORG_ID,
  postId: POST_ID,
  sourceReplyId,
  threadRootId,
  requester: Option.some({ memberId: BRUNO_MEMBER_ID, userId: BRUNO_USER_ID }),
  trigger: checkBackId === undefined ? "explicit" : "checkBack",
  agentReplyId: "agent-reply-allocated",
  sourceKey:
    checkBackId === undefined
      ? `circle-agent-reply-${sourceReplyId}`
      : circleAgentCheckBackSourceKey(checkBackId),
});

interface ReplyOptions {
  readonly id: string;
  readonly text?: string;
  readonly content?: unknown;
  readonly minute: number;
  readonly repliesToId?: string | null;
  readonly authorId?: string;
  readonly internal?: boolean;
}

const createReply = ({
  id,
  text = "",
  content,
  minute,
  repliesToId = null,
  authorId = BRUNO_MEMBER_ID,
  internal = false,
}: ReplyOptions) =>
  Effect.flatMap(PrismaService, (db) =>
    db.teamMessageBoardPostComment.create({
      data: {
        id,
        postId: POST_ID,
        content: (content ?? doc(text)) as object,
        authorId,
        internal,
        repliesToId,
        createdAt: new Date(Date.UTC(2026, 8, 1, 9, minute)),
      },
    }),
  );

const THREAD_ROOT_ID = "thread-root";

const CHILD_COUNT = CIRCLE_AGENT_THREAD_REPLY_LIMIT + 2;

const seedThread = Effect.gen(function* () {
  yield* ensureAgentActor;
  yield* createReply({ id: THREAD_ROOT_ID, text: "Who owns the rollback?", minute: 0 });
  yield* Effect.forEach(Array.range(1, CHILD_COUNT), (index) =>
    createReply({
      id: `thread-child-${index}`,
      text: Array.contains([10, 11], index) ? "x".repeat(2000) : `Child ${index}`,
      minute: index,
      repliesToId: THREAD_ROOT_ID,
      authorId: Array.contains([2, 12], index) ? CIRCLE_AGENT_ACTOR_ID : AUSTIN_MEMBER_ID,
    }),
  );
  yield* createReply({
    id: "thread-source",
    text: "@Reintersect can you take it?",
    minute: CHILD_COUNT + 1,
    repliesToId: THREAD_ROOT_ID,
  });
});

describe("loadCircleAgentContext", () => {
  it.live(
    "loads separate chat images as model input and exposes file markers without pending uploads",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const replyId = "source-with-attachments";
        const imageBytes = new Uint8Array([1, 2, 3]);
        const readFile = vi.fn(() => Effect.succeed(imageBytes));

        yield* createReply({ id: replyId, text: "What is wrong here?", minute: 0 });
        yield* db.fileUpload.createMany({
          data: Array.map(
            [
              {
                id: "request-image",
                fileName: "screenshot.png",
                mimeType: "image/png",
                status: "Uploaded" as const,
              },
              {
                id: "request-file",
                fileName: "spec.pdf",
                mimeType: "application/pdf",
                status: "Uploaded" as const,
              },
              {
                id: "pending-image",
                fileName: "pending.png",
                mimeType: "image/png",
                status: "Pending" as const,
              },
            ],
            (file) => ({
              ...file,
              fileSize: 3,
              memberId: BRUNO_MEMBER_ID,
              uploadLocation: "Comment" as const,
              locationId: replyId,
              commentId: replyId,
              teamId: FRENS_TEAM_ID,
              bucket: "aphrodite",
              objectUrl: file.id,
              width: 800,
              transformStatus: "Completed" as const,
              transformRevision: LADDER_REVISION,
            }),
          ),
        });

        const context = yield* loadCircleAgentContext({
          turn: turnFor({ sourceReplyId: replyId }),
        }).pipe(Effect.provideService(S3Service, { readFile } as never));

        expect(context.source.text).toContain(
          '<Image assetId="request-image" title="screenshot.png" />',
        );
        expect(context.source.text).toContain(
          '<FileDownload attachmentId="request-file" label="spec.pdf" mime="application/pdf" size="3 B" />',
        );
        expect(context.source.text).not.toContain("pending-image");
        expect(context.requestImages).toEqual([
          { assetId: "request-image", image: imageBytes, mediaType: "image/jpeg" },
        ]);
        expect(readFile).toHaveBeenCalledTimes(1);
      }).pipe(Effect.provide(stubLayer(returningMemories))),
    TEST_TIMEOUT,
  );

  it.live(
    "loads a mention in the opening post without a thread",
    () =>
      Effect.gen(function* () {
        const context = yield* loadCircleAgentContext({ turn: turnFor() });

        expect(context.member).toMatchObject({
          memberId: BRUNO_MEMBER_ID,
          userId: BRUNO_USER_ID,
          orgId: REINTERSECT_ORG_ID,
        });
        expect(context.member.name).toContain("Bruno");
        expect(context.conversation.postId).toBe(POST_ID);
        expect(context.conversation.title).toBe("Test Post 1");
        expect(context.conversation.circle).toMatchObject({
          id: FRENS_TEAM_ID,
          name: "Frens",
          slug: "frens",
        });
        expect(context.speaker).toEqual(Option.some(context.member));
        expect(context.reader).toEqual({
          memberId: BRUNO_MEMBER_ID,
          orgId: REINTERSECT_ORG_ID,
          userId: BRUNO_USER_ID,
        });
        expect(Option.isNone(context.unprompted)).toBe(true);
        expect(Option.isNone(context.source.replyId)).toBe(true);
        expect(context.source.text).toBe("This is a test post 1");
        expect(context.brief).toContain("Test Post 1");
        expect(Option.isNone(context.thread)).toBe(true);
        expect(context.audience._tag).toBe("Circle");
        expect(context.capabilities).toEqual({
          memory: true,
          memoryExtras: true,
          decisions: true,
          pin: true,
        });
        expect(context.handoff).toEqual(CircleAgentHandoff.None());
        expect(context.threadBrief).toBe(context.brief);
        expect(context.requestImages).toEqual([]);
        expect(Option.isNone(context.checkBack)).toBe(true);
        expect(context.agentReply).toEqual({
          replyId: "agent-reply-allocated",
          threadRootId: null,
        });
        expect(Array.map(context.roster.members, ({ memberId }) => memberId)).toContain(
          BRUNO_MEMBER_ID,
        );
        expect(context.roster.members[0]?.memberId).toBe(BRUNO_MEMBER_ID);
        expect(context.emoji.cap).toBe(0);
      }).pipe(Effect.provide(stubLayer(returningMemories))),
    TEST_TIMEOUT,
  );

  it.live(
    "loads the thread oldest first, marks the source and its own replies, and bounds it",
    () =>
      Effect.gen(function* () {
        yield* seedThread;

        const context = yield* loadCircleAgentContext({
          turn: turnFor({ sourceReplyId: "thread-source", threadRootId: THREAD_ROOT_ID }),
        });
        const thread = Option.getOrThrow(context.thread);
        const [root, ...children] = thread.replies;
        const times = Array.map(thread.replies, ({ createdAt }) => createdAt.getTime());

        expect(context.source.text).toBe("@Reintersect can you take it?");
        expect(context.brief).toContain("## Focus");
        expect(thread.replies).toHaveLength(CIRCLE_AGENT_THREAD_REPLY_LIMIT + 1);
        expect(thread.omittedCount).toBe(CHILD_COUNT + 1 - CIRCLE_AGENT_THREAD_REPLY_LIMIT);
        expect(root?.text).toBe("Who owns the rollback?");
        expect([...times].sort((a, b) => a - b)).toEqual(times);
        expect(children.at(-1)).toMatchObject({ isSource: true, authorKind: "member" });
        expect(Array.filter(thread.replies, ({ isSource }) => isSource)).toHaveLength(1);
        expect(Array.filter(children, ({ authorKind }) => authorKind === "agent")).toEqual([
          expect.objectContaining({ authorName: "Reintersect", text: "Child 12" }),
        ]);
        expect(Array.filter(children, ({ truncated }) => truncated)).toHaveLength(2);
        expect(
          Array.every(
            thread.replies,
            ({ text }) => text.length <= CIRCLE_AGENT_THREAD_REPLY_MAX_CHARS + "\n\n…".length,
          ),
        ).toBe(true);
      }).pipe(Effect.provide(stubLayer(returningMemories))),
    TEST_TIMEOUT,
  );

  it.live(
    "adds reactions to the thread and reads the handoff from the full thread",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedThread;
        yield* db.teamMessageBoardPostCommentReaction.create({
          data: { commentId: "thread-child-20", actorId: CIRCLE_AGENT_ACTOR_ID, emoji: "👍" },
        });
        yield* db.memberAgentConversation.create({
          data: {
            id: "chat-1",
            memberId: BRUNO_MEMBER_ID,
            organizationId: REINTERSECT_ORG_ID,
            title: "Rollback plan",
          },
        });
        yield* createReply({
          id: "thread-moved",
          content: {
            type: "doc",
            content: [makeAgentBlockNode({ kind: "chat", id: "chat-1" })],
          },
          minute: 0,
          repliesToId: THREAD_ROOT_ID,
          authorId: CIRCLE_AGENT_ACTOR_ID,
        });

        const context = yield* loadCircleAgentContext({
          turn: turnFor({ sourceReplyId: "thread-source", threadRootId: THREAD_ROOT_ID }),
        });
        const thread = Option.getOrThrow(context.thread);
        const reacted = Array.findFirst(thread.replies, ({ text }) => text === "Child 20");

        expect(Option.map(reacted, ({ reactions }) => reactions)).toEqual(
          Option.some([{ emoji: "👍", count: 1, names: ["Reintersect (you)"], fromPeople: false }]),
        );
        expect(context.emoji.cap).toBe(0);
        expect(context.handoff).toEqual(CircleAgentHandoff.Moved({ chatId: "chat-1" }));
        expect(context.threadBrief).toContain("Child 22");
        expect(context.agentReply.threadRootId).toBe(THREAD_ROOT_ID);
      }).pipe(Effect.provide(stubLayer(returningMemories))),
    TEST_TIMEOUT,
  );

  it.live(
    "answers a check back with the promise as the request",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* ensureAgentActor;
        yield* createReply({ id: THREAD_ROOT_ID, text: "Who owns the rollback?", minute: 0 });
        yield* createReply({
          id: "thread-promise",
          text: "I'll check back Friday morning.",
          minute: 1,
          repliesToId: THREAD_ROOT_ID,
          authorId: CIRCLE_AGENT_ACTOR_ID,
        });
        yield* db.circleAgentCheckBack.create({
          data: {
            id: "check-back-1",
            organizationId: REINTERSECT_ORG_ID,
            postId: POST_ID,
            threadRootId: THREAD_ROOT_ID,
            requestedByMemberId: BRUNO_MEMBER_ID,
            promiseReplyId: "thread-promise",
            about: "whether Theo shared the rollback plan",
            dueAt: new Date("2026-10-02T08:00:00.000Z"),
          },
        });

        const context = yield* loadCircleAgentContext({
          turn: turnFor({ checkBackId: "check-back-1" }),
        });

        expect(context.source).toEqual({
          replyId: Option.some("thread-promise"),
          text: "I'll check back Friday morning.",
        });
        expect(context.checkBack).toEqual(
          Option.some({
            checkBackId: "check-back-1",
            about: "whether Theo shared the rollback plan",
            promisedAt: expect.any(Date),
            dueAt: new Date("2026-10-02T08:00:00.000Z"),
          }),
        );
        expect(Option.isSome(context.thread)).toBe(true);
        expect(context.agentReply.threadRootId).toBe(THREAD_ROOT_ID);
      }).pipe(Effect.provide(stubLayer(returningMemories))),
    TEST_TIMEOUT,
  );

  it.live(
    "loads the request's images on a check back turn",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const imageBytes = new Uint8Array([4, 5, 6]);
        const readFile = vi.fn(() => Effect.succeed(imageBytes));

        yield* ensureAgentActor;
        yield* createReply({ id: THREAD_ROOT_ID, text: "Who owns the rollback?", minute: 0 });
        yield* createReply({
          id: "thread-promise",
          text: "I'll check back Friday morning.",
          minute: 1,
          repliesToId: THREAD_ROOT_ID,
          authorId: CIRCLE_AGENT_ACTOR_ID,
        });
        yield* db.fileUpload.create({
          data: {
            id: "promise-image",
            fileName: "rollback.png",
            mimeType: "image/png",
            status: "Uploaded",
            fileSize: 3,
            memberId: BRUNO_MEMBER_ID,
            uploadLocation: "Comment",
            locationId: "thread-promise",
            commentId: "thread-promise",
            teamId: FRENS_TEAM_ID,
            bucket: "aphrodite",
            objectUrl: "promise-image",
            width: 800,
            transformStatus: "Completed",
            transformRevision: LADDER_REVISION,
          },
        });
        yield* db.circleAgentCheckBack.create({
          data: {
            id: "check-back-1",
            organizationId: REINTERSECT_ORG_ID,
            postId: POST_ID,
            threadRootId: THREAD_ROOT_ID,
            requestedByMemberId: BRUNO_MEMBER_ID,
            promiseReplyId: "thread-promise",
            about: "whether Theo shared the rollback plan",
            dueAt: new Date("2026-10-02T08:00:00.000Z"),
          },
        });

        const context = yield* loadCircleAgentContext({
          turn: turnFor({ checkBackId: "check-back-1" }),
        }).pipe(Effect.provideService(S3Service, { readFile } as never));

        expect(context.requestImages).toEqual([
          { assetId: "promise-image", image: imageBytes, mediaType: "image/jpeg" },
        ]);
        expect(readFile).toHaveBeenCalledTimes(1);
      }).pipe(Effect.provide(stubLayer(returningMemories))),
    TEST_TIMEOUT,
  );

  it.live(
    "fails with access lost when the check back is gone",
    () =>
      Effect.gen(function* () {
        const error = yield* Effect.flip(
          loadCircleAgentContext({ turn: turnFor({ checkBackId: "check-back-missing" }) }),
        );

        expect(error).toMatchObject({
          _tag: "CircleAgentAccessLostError",
          reason: "source-missing",
        });
      }).pipe(Effect.provide(stubLayer(returningMemories))),
    TEST_TIMEOUT,
  );

  it.live(
    "fails with access lost when the member left the circle",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* db.teamMember.update({
          where: { teamId_memberId: { teamId: FRENS_TEAM_ID, memberId: BRUNO_MEMBER_ID } },
          data: { disabled: true },
        });

        const error = yield* Effect.flip(loadCircleAgentContext({ turn: turnFor() }));

        expect(error).toMatchObject({
          _tag: "CircleAgentAccessLostError",
          reason: "access-revoked",
        });
      }).pipe(Effect.provide(stubLayer(returningMemories))),
    TEST_TIMEOUT,
  );

  it.live(
    "fails with access lost when the member was deactivated",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* db.member.update({ where: { id: BRUNO_MEMBER_ID }, data: { deactivated: true } });

        const error = yield* Effect.flip(loadCircleAgentContext({ turn: turnFor() }));

        expect(error).toMatchObject({
          _tag: "CircleAgentAccessLostError",
          reason: "member-inactive",
        });
      }).pipe(Effect.provide(stubLayer(returningMemories))),
    TEST_TIMEOUT,
  );

  it.live(
    "prefetches from the circle and workspace scopes only and drops sources",
    () => {
      const calls: RetrieveOptions[] = [];
      const recording: Retrieve = (options) => {
        calls.push(options);

        return returningMemories(options);
      };

      return Effect.gen(function* () {
        const context = yield* loadCircleAgentContext({ turn: turnFor() });

        expect(calls).toHaveLength(1);
        expect(calls[0]?.scopes).toEqual([CIRCLE_SCOPE, WORKSPACE_SCOPE]);
        expect(calls[0]?.limit).toBe(CIRCLE_AGENT_MEMORY_LIMIT);
        expect(context.memories).toHaveLength(CIRCLE_AGENT_MEMORY_LIMIT);
        expect(
          Array.every(context.memories, (memory) =>
            Array.every(Object.keys(memory), (key) => key === "text" || key === "date"),
          ),
        ).toBe(true);
        expect(Array.some(context.memories, ({ text }) => text.includes(SECRET))).toBe(false);
      }).pipe(Effect.provide(stubLayer(recording)));
    },
    TEST_TIMEOUT,
  );

  it.live(
    "also prefetches from the workspace's other public circles without granting them to writes",
    () => {
      const calls: RetrieveOptions[] = [];
      const recording: Retrieve = (options) => {
        calls.push(options);

        return returningMemories(options);
      };

      return Effect.gen(function* () {
        yield* seedOtherCircles;

        const context = yield* loadCircleAgentContext({ turn: turnFor() });

        expect(Array.map(calls, ({ scopes }) => scopes)).toEqual([
          [CIRCLE_SCOPE, WORKSPACE_SCOPE],
          [DESIGN_SCOPE],
        ]);
        expect(Array.every(calls, ({ limit }) => limit === CIRCLE_AGENT_MEMORY_LIMIT)).toBe(true);
        expect(context.audience).toMatchObject({
          _tag: "Circle",
          circleId: FRENS_TEAM_ID,
          publicMemoryScopes: [DESIGN_SCOPE],
        });
        expect(yield* Ref.get(context.toolConversation.memory.allowedScopes)).toEqual([
          CIRCLE_SCOPE,
          WORKSPACE_SCOPE,
        ]);
      }).pipe(Effect.provide(stubLayer(recording)));
    },
    TEST_TIMEOUT,
  );

  it.live(
    "continues with no memory when the prefetch fails",
    () =>
      Effect.gen(function* () {
        const context = yield* loadCircleAgentContext({ turn: turnFor() });

        expect(context.memories).toEqual([]);
      }).pipe(
        Effect.provide(
          stubLayer(() =>
            Effect.fail(
              new MeilisearchError({
                cause: new MeilisearchSearchCause({
                  originalError: Option.none(),
                  message: "Meilisearch is unreachable",
                }),
              }),
            ),
          ),
        ),
      ),
    TEST_TIMEOUT,
  );

  it.live(
    "continues with no memory when the prefetch times out",
    () =>
      Effect.gen(function* () {
        const context = yield* loadCircleAgentContext({ turn: turnFor() });

        expect(context.memories).toEqual([]);
      }).pipe(Effect.provide(stubLayer(() => Effect.never))),
    TEST_TIMEOUT,
  );

  it.live(
    "gives the memory tools both scopes in a shared, conversation-less context",
    () =>
      Effect.gen(function* () {
        const { toolConversation } = yield* loadCircleAgentContext({ turn: turnFor() });

        expect(Object.hasOwn(toolConversation, "conversationId")).toBe(false);
        expect(toolConversation.memory.privateConversation).toBe(false);
        expect(yield* Ref.get(toolConversation.memory.allowedScopes)).toEqual([
          CIRCLE_SCOPE,
          WORKSPACE_SCOPE,
        ]);
        expect(yield* Ref.get(toolConversation.memory.attributionMemberId)).toBeUndefined();
        expect(toolConversation.memory.participantMemberIds).toContain(BRUNO_MEMBER_ID);
        expect(toolConversation.memory.sensitiveValues).toEqual([SECRET]);
      }).pipe(Effect.provide(stubLayer(returningMemories))),
    TEST_TIMEOUT,
  );

  it.live(
    "brings what Reintersect surfaced under replies into the model's message, never a conversation the circle can't see",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedOtherCircles;
        yield* ensureAgentActor;
        yield* createReply({ id: "surfaced-question", text: "Who owns the rollback?", minute: 1 });
        yield* createReply({
          id: "surfaced-proactive",
          text: "This is being talked about somewhere else too.",
          minute: 2,
          authorId: CIRCLE_AGENT_ACTOR_ID,
        });
        yield* createReply({
          id: "surfaced-source",
          text: "@Reintersect is that hint right?",
          minute: 3,
        });
        yield* db.teamMessageBoardPost.create({
          data: {
            id: "surfaced-hidden-post",
            teamId: "circle-agent-hidden-private",
            authorId: BRUNO_MEMBER_ID,
            title: doc("Rollback owner"),
            content: doc(""),
          },
        });
        yield* db.conversationCard.create({
          data: {
            id: "surfaced-hidden-post",
            teamId: "circle-agent-hidden-private",
            titleText: "Rollback owner",
          },
        });
        yield* db.postReplyHint.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            postId: POST_ID,
            replyId: "surfaced-question",
            status: "answered",
            answer: "Fabia owns the rollback.",
            citations: [
              {
                kind: "memory",
                memoryId: "memory-rollback",
                memoryKind: "fact",
                text: "Fabia owns the rollback.",
                recordedOn: 0,
                sourceLabel: null,
                permalink: null,
              },
            ],
            promptVersion: "test",
            modelId: "test",
          },
        });
        yield* db.proactiveMessage.create({
          data: {
            teamId: FRENS_TEAM_ID,
            messageId: "surfaced-proactive",
            kind: "same_topic",
            relatedPostId: "surfaced-hidden-post",
          },
        });

        const context = yield* loadCircleAgentContext({
          turn: turnFor({ sourceReplyId: "surfaced-source" }),
        });
        const message = circleAgentMessage(context);

        expect(message).toContain(
          `↳ Reintersect's hint under this message, not the author's words: "Fabia owns the rollback." Sources: memory memory-rollback.`,
        );
        expect(message).toContain(
          "↳ Reintersect posted this message on its own because the same topic is being discussed in another conversation.",
        );
        expect(message).not.toContain("surfaced-hidden-post");
      }).pipe(Effect.provide(stubLayer(returningMemories))),
    TEST_TIMEOUT,
  );
});

const INTERNAL_NOTE = "Our margin on this deal is thin.";

const UNDER_INTERNAL_NOTE = "Keep the discount off the table.";

const UNDER_AGENT_NOTE = "Thanks, noted the Friday launch.";

const connectFrens = (slackStatus: ConnectPeerStatus) =>
  Effect.flatMap(PrismaService, (db) =>
    db.teamConnection.create({
      data: {
        status: "active",
        peers: {
          create: [
            {
              kind: "reintersect",
              role: "host",
              status: "active",
              teamId: FRENS_TEAM_ID,
              organizationId: REINTERSECT_ORG_ID,
              displayName: "Reintersect",
            },
            { kind: "slack", role: "peer", status: slackStatus, displayName: "Rocicorp" },
          ],
        },
      },
    }),
  );

const seedConnectedThread = Effect.gen(function* () {
  yield* ensureAgentActor;
  yield* createReply({ id: THREAD_ROOT_ID, text: "Who owns the rollback?", minute: 0 });
  yield* createReply({
    id: "thread-internal",
    text: INTERNAL_NOTE,
    minute: 1,
    repliesToId: THREAD_ROOT_ID,
    internal: true,
  });
  yield* createReply({
    id: "thread-shared",
    text: "Austin can take it.",
    minute: 2,
    repliesToId: THREAD_ROOT_ID,
    authorId: AUSTIN_MEMBER_ID,
  });
  yield* createReply({
    id: "thread-source",
    text: "@Reintersect can you set up a call about it?",
    minute: 3,
    repliesToId: THREAD_ROOT_ID,
    internal: true,
  });
  yield* createReply({ id: "internal-top", text: "Pricing aside.", minute: 4, internal: true });
  yield* createReply({
    id: "internal-child",
    text: UNDER_INTERNAL_NOTE,
    minute: 5,
    repliesToId: "internal-top",
  });
  yield* createReply({
    id: "agent-top",
    text: "The launch moved to Friday.",
    minute: 6,
    authorId: CIRCLE_AGENT_ACTOR_ID,
  });
  yield* createReply({
    id: "agent-child",
    text: UNDER_AGENT_NOTE,
    minute: 7,
    repliesToId: "agent-top",
  });
});

const connectedTurn = turnFor({ sourceReplyId: "thread-source", threadRootId: THREAD_ROOT_ID });

const INTERNAL_REQUEST = "@Reintersect what margin did we land on?";

const AGENT_ANSWER = "The margin settled at 22%.";

const FOLLOW_UP = "And for the renewal?";

const seedInternalRequestThread = Effect.gen(function* () {
  yield* createReply({
    id: "internal-request",
    text: INTERNAL_REQUEST,
    minute: 8,
    internal: true,
  });
  yield* createReply({
    id: "internal-answer",
    text: AGENT_ANSWER,
    minute: 9,
    repliesToId: "internal-request",
    authorId: CIRCLE_AGENT_ACTOR_ID,
    internal: true,
  });
  yield* createReply({
    id: "internal-follow-up",
    text: FOLLOW_UP,
    minute: 10,
    repliesToId: "internal-request",
    internal: true,
  });
});

const sharedOnlyHidden = ["Pricing aside.", UNDER_INTERNAL_NOTE, UNDER_AGENT_NOTE];

describe("loadCircleAgentContext in a connected circle", () => {
  it.live(
    "reads its own internal thread under a shared root but nothing else that stays local",
    () =>
      Effect.gen(function* () {
        yield* connectFrens("active");
        yield* seedConnectedThread;

        const context = yield* loadCircleAgentContext({ turn: connectedTurn });
        const thread = Option.getOrThrow(context.thread);

        expect(context.audience).toMatchObject({
          _tag: "Circle",
          allowedCircleIds: [FRENS_TEAM_ID],
        });
        expect(context.toolConversation.memory.connectedCircle).toBe(true);
        expect(Array.map(thread.replies, ({ text }) => text)).toEqual([
          "Who owns the rollback?",
          INTERNAL_NOTE,
          "Austin can take it.",
          "@Reintersect can you set up a call about it?",
        ]);
        expect(context.brief).toContain("Who owns the rollback?");
        expect(context.brief).toContain("@Reintersect can you set up a call about it?");
        expect(context.brief).not.toContain("The launch moved to Friday.");
        expect(context.brief).not.toContain(INTERNAL_NOTE);
        expect(Array.filter(sharedOnlyHidden, (hidden) => context.brief.includes(hidden))).toEqual(
          [],
        );
        expect(
          Array.filter(sharedOnlyHidden, (hidden) => context.threadBrief.includes(hidden)),
        ).toEqual([]);
      }).pipe(Effect.provide(stubLayer(returningMemories))),
    TEST_TIMEOUT,
  );

  it.live(
    "keeps the question and its own answer on a follow-up in an internal thread",
    () =>
      Effect.gen(function* () {
        yield* connectFrens("active");
        yield* seedConnectedThread;
        yield* seedInternalRequestThread;

        const context = yield* loadCircleAgentContext({
          turn: turnFor({ sourceReplyId: "internal-follow-up", threadRootId: "internal-request" }),
        });
        const thread = Option.getOrThrow(context.thread);

        expect(Array.map(thread.replies, ({ text }) => text)).toEqual([
          INTERNAL_REQUEST,
          AGENT_ANSWER,
          FOLLOW_UP,
        ]);
        expect(context.threadBrief).toContain(AGENT_ANSWER);
        expect(context.brief).toContain(FOLLOW_UP);
        expect(
          Array.filter([...sharedOnlyHidden, INTERNAL_NOTE], (hidden) =>
            context.brief.includes(hidden),
          ),
        ).toEqual([]);
        expect(
          Array.filter([...sharedOnlyHidden, INTERNAL_NOTE], (hidden) =>
            context.threadBrief.includes(hidden),
          ),
        ).toEqual([]);
      }).pipe(Effect.provide(stubLayer(returningMemories))),
    TEST_TIMEOUT,
  );

  it.live(
    "reads the opening internal request as its own thread",
    () =>
      Effect.gen(function* () {
        yield* connectFrens("active");
        yield* seedConnectedThread;
        yield* createReply({
          id: "internal-request",
          text: INTERNAL_REQUEST,
          minute: 8,
          internal: true,
        });

        const context = yield* loadCircleAgentContext({
          turn: turnFor({ sourceReplyId: "internal-request", threadRootId: "internal-request" }),
        });

        expect(
          Array.map(Option.getOrThrow(context.thread).replies, ({ text }) => text),
        ).toStrictEqual([INTERNAL_REQUEST]);
        expect(context.brief).toContain(INTERNAL_REQUEST);
        expect(context.brief).not.toContain(INTERNAL_NOTE);
      }).pipe(Effect.provide(stubLayer(returningMemories))),
    TEST_TIMEOUT,
  );

  it.live(
    "reads only this circle's memory, never another public circle's",
    () => {
      const calls: RetrieveOptions[] = [];
      const recording: Retrieve = (options) => {
        calls.push(options);

        return returningMemories(options);
      };

      return Effect.gen(function* () {
        yield* connectFrens("active");
        yield* seedConnectedThread;
        yield* seedOtherCircles;

        const context = yield* loadCircleAgentContext({ turn: connectedTurn });

        expect(calls[0]?.scopes).toEqual([CIRCLE_SCOPE]);
        expect(context.audience).toMatchObject({ _tag: "Circle", publicMemoryScopes: [] });
        expect(yield* Ref.get(context.toolConversation.memory.allowedScopes)).toEqual([
          CIRCLE_SCOPE,
        ]);
      }).pipe(Effect.provide(stubLayer(recording)));
    },
    TEST_TIMEOUT,
  );

  it.live(
    "keeps the whole conversation once no other peer is live",
    () =>
      Effect.gen(function* () {
        yield* connectFrens("revoked");
        yield* seedConnectedThread;

        const context = yield* loadCircleAgentContext({ turn: connectedTurn });
        const thread = Option.getOrThrow(context.thread);

        expect(context.toolConversation.memory.connectedCircle).toBe(false);
        expect(Array.map(thread.replies, ({ text }) => text)).toContain(INTERNAL_NOTE);
        expect(context.brief).toContain(UNDER_INTERNAL_NOTE);
        expect(context.brief).toContain(UNDER_AGENT_NOTE);
      }).pipe(Effect.provide(stubLayer(returningMemories))),
    TEST_TIMEOUT,
  );
});

type FlagCall = readonly [name: string, options: EvaluateFeatureFlagOptions];

const capabilitiesOutsideDevelopment = async (
  isFeatureEnabled: (name: string) => Effect.Effect<boolean, PosthogError>,
) => {
  const calls: FlagCall[] = [];

  vi.stubEnv("APP_ENV", "production");
  vi.resetModules();

  try {
    const [effect, services, database, capabilitiesModule] = await Promise.all([
      import("effect"),
      import("@reintersect/effect/services"),
      import("@reintersect/database"),
      import("./capabilities"),
    ]);
    const layer = effect.Layer.mergeAll(
      effect.Layer.succeed(services.PosthogService, {
        isFeatureEnabled: (name: string, options: EvaluateFeatureFlagOptions) => {
          calls.push([name, options]);

          return isFeatureEnabled(name);
        },
      } as never),
      effect.Layer.succeed(database.PrismaService, {
        user: { findUnique: () => effect.Effect.succeed({ email: "bruno@reintersect.com" }) },
      } as never),
    );
    const capabilities = await effect.Effect.runPromise(
      capabilitiesModule
        .loadCircleAgentCapabilities({ organizationId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID })
        .pipe(effect.Effect.provide(layer)),
    );

    return { calls, capabilities };
  } finally {
    vi.unstubAllEnvs();
    vi.resetModules();
  }
};

describe("loadCircleAgentCapabilities", () => {
  it("counts a failing flag lookup as off", async () => {
    const { calls, capabilities } = await capabilitiesOutsideDevelopment(() =>
      Effect.fail(
        new PosthogError({
          cause: new PosthogFeatureFlagCause({
            originalError: Option.none(),
            message: "PostHog is unreachable",
          }),
        }),
      ),
    );

    expect(capabilities).toEqual({ memory: false, memoryExtras: false, decisions: false });
    expect(calls.map(([name]) => name).sort()).toEqual(
      ["agent-memory", "decisions", "memoryExtras"].sort(),
    );
  });

  it("reads the decisions flag on the server", async () => {
    const { capabilities } = await capabilitiesOutsideDevelopment((name) =>
      Effect.succeed(name === "decisions"),
    );

    expect(capabilities).toEqual({ memory: false, memoryExtras: false, decisions: true });
  });

  it("keeps memory extras off while memory is off", async () => {
    const { capabilities } = await capabilitiesOutsideDevelopment((name) =>
      Effect.succeed(name === "memoryExtras"),
    );

    expect(capabilities.memoryExtras).toBe(false);
  });
});

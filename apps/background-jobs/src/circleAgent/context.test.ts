import type { RetrieveOptions } from "@reintersect/agent-memory";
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
  testPostId,
} from "@reintersect/database";
import {
  MeilisearchError,
  MeilisearchSearchCause,
  PosthogError,
  PosthogFeatureFlagCause,
} from "@reintersect/effect/errors";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { S3Service } from "@reintersect/effect/services";
import { makeAgentBlockNode } from "@reintersect/tiptap/isomorphic";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Layer, Option, Ref } from "effect";
import { vi } from "vitest";
import { CodingEnvironmentVariables } from "#services/codingEnvironmentVariables";
import { ensureAgentActor } from "./actor";
import { circleAgentCheckBackSourceKey } from "./checkBackTypes";
import { loadCircleAgentContext } from "./context";
import { CircleAgentHandoff } from "./contextTypes";
import { CIRCLE_AGENT_MEMORY_LIMIT } from "./memoryPrefetch";
import { CIRCLE_AGENT_THREAD_REPLY_LIMIT, CIRCLE_AGENT_THREAD_REPLY_MAX_CHARS } from "./transcript";

const TEST_TIMEOUT = { timeout: 60_000 };

const POST_ID = testPostId(0);

const SECRET = "sk-live-circle-agent-secret";

const CIRCLE_SCOPE = { kind: "circle", organizationId: REINTERSECT_ORG_ID, teamId: FRENS_TEAM_ID };

const WORKSPACE_SCOPE = { kind: "workspace", organizationId: REINTERSECT_ORG_ID };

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
  triggeredByMemberId: BRUNO_MEMBER_ID,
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
}

const createReply = ({
  id,
  text = "",
  content,
  minute,
  repliesToId = null,
  authorId = BRUNO_MEMBER_ID,
}: ReplyOptions) =>
  Effect.flatMap(PrismaService, (db) =>
    db.teamMessageBoardPostComment.create({
      data: {
        id,
        postId: POST_ID,
        content: (content ?? doc(text)) as object,
        authorId,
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
        expect(context.conversation.circle).toEqual({
          id: FRENS_TEAM_ID,
          name: "Frens",
          slug: "frens",
        });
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
            ({ text }) => text.length <= CIRCLE_AGENT_THREAD_REPLY_MAX_CHARS,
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

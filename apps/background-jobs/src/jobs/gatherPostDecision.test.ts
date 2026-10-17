import type { MemoryScope, RetrieveOptions } from "@reintersect/agent-memory";
import type { Prisma } from "@reintersect/database/generatedClient";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { AgentMemory, scopeKey } from "@reintersect/agent-memory";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  PrismaTransactionClientService,
} from "@reintersect/database";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { DecisionSourceMaterial } from "@reintersect/effect/services";
import { AiObservabilityTestLayer, AnalyticsTestLayer } from "@reintersect/effect/test";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Effect, Layer, Option, TestClock } from "effect";
import { vi } from "vitest";
import { CircleTimelineWriter } from "#circleTimeline/writer";
import { decisionGatherVersion, gatheredUnderFirewall } from "#decisions/firewall";
import { DecisionPipelineScheduler } from "#services/decisionPipeline";
import { GatherPostDecision } from "./gatherPostDecision";

const WRITTEN_AT = new Date("2200-01-01T00:00:00.000Z");

const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const NOW = Date.parse("2026-09-28T12:00:00.000Z");
const TEAM_ID = "decision-shared-circle";
const RUN_ID = "decision-shared-run";

const SHARED_REPLY = "Thursday works for the partner team.";
const INTERNAL_NOTE = "Our margin on this deal is thin.";
const UNDER_INTERNAL_NOTE = "Keep the discount off the table.";
const AGENT_NOTE = "Reintersect found three open invoices.";
const UNDER_AGENT_NOTE = "Then we chase the invoices before Thursday.";

const minutesAgo = (minutes: number) => new Date(NOW - minutes * 60_000);

const CIRCLE_SCOPE: MemoryScope = {
  kind: "circle",
  organizationId: REINTERSECT_ORG_ID,
  teamId: TEAM_ID,
};

const WORKSPACE_SCOPE: MemoryScope = { kind: "workspace", organizationId: REINTERSECT_ORG_ID };

const SEEDED_MEMORIES = [
  { id: "decision-circle-memory", scope: CIRCLE_SCOPE, text: "circle fact about Launch" },
  { id: "decision-workspace-memory", scope: WORKSPACE_SCOPE, text: "workspace fact about Launch" },
];

const retrieveSeededMemories = (_options: RetrieveOptions) =>
  Effect.succeed(SEEDED_MEMORIES.map(({ id }) => ({ id })));

const gatherLayer = (retrieve: typeof retrieveSeededMemories) =>
  Layer.mergeAll(
    CircleTimelineWriter.DefaultWithoutDependencies,
    Layer.succeed(DecisionPipelineScheduler, { scheduleExtraction: () => Effect.void } as never),
    Layer.succeed(AgentMemory, { retrieve } as never),
    Layer.succeed(
      DecisionSourceMaterial,
      DecisionSourceMaterial.make({ read: () => Effect.die("Unexpected resource material read") }),
    ),
    AiObservabilityTestLayer,
  ).pipe(Layer.provideMerge(createAllDbsLayer({ seed: true })));

const seedMemories = Effect.flatMap(PrismaService, (db) =>
  Effect.forEach(SEEDED_MEMORIES, ({ id, scope, text }) =>
    db.agentMemory.create({
      data: {
        id,
        organizationId: REINTERSECT_ORG_ID,
        scopeKind: scope.kind,
        scopeKey: scopeKey(scope),
        teamId: scope.kind === "circle" ? scope.teamId : null,
        kind: "knowledge",
        text,
        contentHash: id,
        extractionVersion: "test",
        provenance: {
          create: { sourceKind: "manual", sourceKey: `manual:${id}`, observedAt: minutesAgo(600) },
        },
      },
      select: { id: true },
    }),
  ),
);

const inTransaction = <A, E, R>(write: (tx: Prisma.TransactionClient) => Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    return yield* db.$transaction(
      Effect.serviceOptional(PrismaTransactionClientService).pipe(
        Effect.orDie,
        Effect.flatMap(write),
      ),
    );
  });

interface ReplyOptions {
  readonly postId: string;
  readonly text: string;
  readonly minutes: number;
  readonly authorActorId?: string;
  readonly internal?: boolean;
  readonly repliesToId?: string;
}

const reply = ({ text, minutes, authorActorId = BRUNO_MEMBER_ID, ...options }: ReplyOptions) =>
  Effect.gen(function* () {
    const writer = yield* CircleTimelineWriter;

    return yield* inTransaction((tx) =>
      writer.appendReply({
        tx,
        authorActorId,
        content: textDocument(text),
        createdAt: minutesAgo(minutes),
        ...options,
      }),
    );
  });

const connectCircle = Effect.flatMap(PrismaService, (db) =>
  db.teamConnection.create({
    data: {
      id: "decision-connection",
      status: "active",
      peers: {
        create: [
          {
            kind: "reintersect",
            role: "host",
            status: "active",
            teamId: TEAM_ID,
            organizationId: REINTERSECT_ORG_ID,
            displayName: "Reintersect",
          },
          { kind: "slack", role: "peer", status: "paused", displayName: "Rocicorp" },
        ],
      },
    },
  }),
);

type ConversationOrigin = "written" | "fromChat" | "fromChatNothingCrosses";

interface ChatBornOptions {
  readonly postId: string;
  readonly nothingCrosses: boolean;
}

const makeChatBorn = Effect.fn("test.makeChatBorn")(function* ({
  postId,
  nothingCrosses,
}: ChatBornOptions) {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPost.update({
    where: { id: postId },
    data: { fromChat: true, authorId: CIRCLE_AGENT_ACTOR_ID },
  });
  yield* Effect.when(
    db.teamMessageBoardPostComment.updateMany({
      where: { postId, authorId: BRUNO_MEMBER_ID },
      data: { internal: true },
    }),
    () => nothingCrosses,
  );

  const messages = yield* db.teamMessageBoardPostComment.findMany({
    where: { postId },
    select: { id: true },
  });

  yield* db.circleStreamEntry.createMany({
    data: messages.map(({ id }) => ({
      id: `entry-${id}`,
      teamId: TEAM_ID,
      kind: "message" as const,
      messageId: id,
    })),
    skipDuplicates: true,
  });
});

const gatheredConversation = (connected: boolean, origin: ConversationOrigin = "written") =>
  Effect.gen(function* () {
    const db = yield* PrismaService;
    const writer = yield* CircleTimelineWriter;

    yield* TestClock.setTime(NOW);
    yield* db.team.create({
      data: {
        id: TEAM_ID,
        name: "Launch",
        emoji: "🚀",
        slug: TEAM_ID,
        orgId: REINTERSECT_ORG_ID,
        teamMembers: { create: { memberId: BRUNO_MEMBER_ID, role: "owner" } },
        head: { create: { createdAt: new Date() } },
      },
    });
    yield* seedMemories;
    yield* Effect.when(connectCircle, () => connected);

    const { postId } = yield* inTransaction((tx) =>
      writer.createConversation({
        tx,
        teamId: TEAM_ID,
        authorActorId: BRUNO_MEMBER_ID,
        title: textDocument("Launch date"),
        content: textDocument("Which day do we ship?"),
        createdAt: minutesAgo(60),
      }),
    );

    yield* reply({ postId, text: SHARED_REPLY, minutes: 50 });

    const internal = yield* reply({ postId, text: INTERNAL_NOTE, minutes: 40, internal: true });

    yield* reply({
      postId,
      text: UNDER_INTERNAL_NOTE,
      minutes: 30,
      repliesToId: internal.commentId,
    });
    yield* db.actor.upsert({
      where: { id: CIRCLE_AGENT_ACTOR_ID },
      create: { id: CIRCLE_AGENT_ACTOR_ID, kind: "agent" },
      update: {},
    });

    const agent = yield* reply({
      postId,
      text: AGENT_NOTE,
      minutes: 25,
      authorActorId: CIRCLE_AGENT_ACTOR_ID,
    });

    yield* reply({ postId, text: UNDER_AGENT_NOTE, minutes: 20, repliesToId: agent.commentId });
    yield* Effect.when(
      makeChatBorn({ postId, nothingCrosses: origin === "fromChatNothingCrosses" }),
      () => origin !== "written",
    );
    yield* db.teamMessageBoardPostDecisionRun.create({
      data: { id: RUN_ID, postId, requestedByMemberId: BRUNO_MEMBER_ID },
    });
    yield* db.teamMessageBoardPost.update({
      where: { id: postId },
      data: { latestDecisionRunId: RUN_ID },
    });
    yield* GatherPostDecision.run({ decisionRunId: RUN_ID, anchorReplyId: null }, Option.none());

    const { conversation, gatherVersion } =
      yield* db.teamMessageBoardPostDecisionRunPrivate.findUniqueOrThrow({
        where: { runId: RUN_ID },
        select: { conversation: true, gatherVersion: true },
      });

    return { conversation: JSON.stringify(conversation), gatherVersion };
  });

describe("GatherPostDecision", () => {
  it.effect(
    "leaves agent replies out of the decision material",
    () => {
      const scheduleExtraction = vi.fn((_decisionRunId: string) => Effect.void);
      const layer = Layer.mergeAll(
        createAllDbsLayer({ seed: true }),
        Layer.succeed(AgentMemory, {
          retrieve: () => Effect.succeed([]),
        } as never),
        Layer.succeed(DecisionPipelineScheduler, {
          scheduleExtraction,
          scheduleComposition: () => Effect.void,
        }),
        Layer.succeed(
          DecisionSourceMaterial,
          DecisionSourceMaterial.make({
            read: () => Effect.die("Unexpected resource material read"),
          }),
        ),
        AiObservabilityTestLayer,
        AnalyticsTestLayer,
      );

      return Effect.gen(function* () {
        const db = yield* PrismaService;
        const runId = createId();
        const memberReplyId = createId();
        const agentReplyId = createId();

        yield* db.actor.upsert({
          where: { id: CIRCLE_AGENT_ACTOR_ID },
          create: { id: CIRCLE_AGENT_ACTOR_ID, kind: "agent" },
          update: {},
        });
        yield* db.teamMessageBoardPostComment.createMany({
          data: [
            {
              id: memberReplyId,
              authorId: FABIA_MEMBER_ID,
              content: doc("Let's keep the original launch plan."),
              createdAt: WRITTEN_AT,
              postId: ALL_HANDS_DISCUSSION_POST_ID,
              updatedAt: WRITTEN_AT,
            },
            {
              id: agentReplyId,
              authorId: CIRCLE_AGENT_ACTOR_ID,
              content: doc("The team agreed to move the launch to Friday."),
              createdAt: WRITTEN_AT,
              postId: ALL_HANDS_DISCUSSION_POST_ID,
              updatedAt: WRITTEN_AT,
            },
          ],
        });
        yield* db.teamMessageBoardPostDecisionRun.create({
          data: {
            id: runId,
            postId: ALL_HANDS_DISCUSSION_POST_ID,
            requestedByMemberId: BRUNO_MEMBER_ID,
          },
        });
        yield* db.teamMessageBoardPost.update({
          where: { id: ALL_HANDS_DISCUSSION_POST_ID },
          data: { latestDecisionRunId: runId },
        });

        yield* GatherPostDecision.run({ decisionRunId: runId, anchorReplyId: null }, Option.none());

        const privateData = yield* db.teamMessageBoardPostDecisionRunPrivate.findUniqueOrThrow({
          where: { runId },
        });
        const messageIds = (
          privateData.conversation as { messages: ReadonlyArray<{ messageId: string }> }
        ).messages.map(({ messageId }) => messageId);

        expect(messageIds).toContain(memberReplyId);
        expect(messageIds).not.toContain(agentReplyId);
        expect(scheduleExtraction).toHaveBeenCalledWith(runId);
      }).pipe(Effect.provide(layer));
    },
    { timeout: 60_000 },
  );

  it.effect("keeps internal replies and workspace memory out of a connected circle", () => {
    const retrieve = vi.fn(retrieveSeededMemories);

    return Effect.gen(function* () {
      const { conversation, gatherVersion } = yield* gatheredConversation(true);

      expect(gatherVersion).toBe(decisionGatherVersion(true));
      expect(retrieve.mock.calls[0]?.[0]?.scopes).toStrictEqual([CIRCLE_SCOPE]);
      expect(conversation).toContain(SHARED_REPLY);
      expect(conversation).toContain("circle fact about Launch");
      expect(conversation).not.toContain(INTERNAL_NOTE);
      expect(conversation).not.toContain(UNDER_INTERNAL_NOTE);
      expect(conversation).not.toContain(AGENT_NOTE);
      expect(conversation).not.toContain(UNDER_AGENT_NOTE);
      expect(conversation).not.toContain("workspace fact");
    }).pipe(Effect.provide(gatherLayer(retrieve)));
  });

  it.effect("gathers again under the firewall once the circle connects after an open gather", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const open = yield* gatheredConversation(false);

      yield* connectCircle;
      yield* GatherPostDecision.run({ decisionRunId: RUN_ID, anchorReplyId: null }, Option.none());

      const regathered = yield* db.teamMessageBoardPostDecisionRunPrivate.findUniqueOrThrow({
        where: { runId: RUN_ID },
        select: { conversation: true, gatherVersion: true },
      });

      expect(open.conversation).toContain(INTERNAL_NOTE);
      expect(regathered.gatherVersion).toBe(decisionGatherVersion(true));
      expect(JSON.stringify(regathered.conversation)).not.toContain(INTERNAL_NOTE);
    }).pipe(Effect.provide(gatherLayer(retrieveSeededMemories))),
  );

  it.effect("reads every reply and workspace memory for a circle without a connection", () => {
    const retrieve = vi.fn(retrieveSeededMemories);

    return Effect.gen(function* () {
      const { conversation, gatherVersion } = yield* gatheredConversation(false);

      expect(gatherVersion).toBe(decisionGatherVersion(false));
      expect(retrieve.mock.calls[0]?.[0]?.scopes).toStrictEqual([CIRCLE_SCOPE, WORKSPACE_SCOPE]);
      expect(conversation).toContain(SHARED_REPLY);
      expect(conversation).toContain(INTERNAL_NOTE);
      expect(conversation).toContain(UNDER_INTERNAL_NOTE);
      expect(conversation).not.toContain(AGENT_NOTE);
      expect(conversation).toContain(UNDER_AGENT_NOTE);
      expect(conversation).toContain("circle fact about Launch");
      expect(conversation).toContain("workspace fact about Launch");
    }).pipe(Effect.provide(gatherLayer(retrieve)));
  });

  it.effect(
    "gathers a conversation from chat under the firewall where the chat is mirrored",
    () => {
      const retrieve = vi.fn(retrieveSeededMemories);

      return Effect.gen(function* () {
        const { conversation, gatherVersion } = yield* gatheredConversation(true, "fromChat");

        expect(gatherVersion).toBe(decisionGatherVersion(true));
        expect(gatheredUnderFirewall(gatherVersion)).toBe(true);
        expect(retrieve.mock.calls[0]?.[0]?.scopes).toStrictEqual([CIRCLE_SCOPE]);
        expect(conversation).toContain(SHARED_REPLY);
        expect(conversation).not.toContain(INTERNAL_NOTE);
        expect(conversation).not.toContain(UNDER_INTERNAL_NOTE);
        expect(conversation).not.toContain(AGENT_NOTE);
        expect(conversation).not.toContain(UNDER_AGENT_NOTE);
        expect(conversation).not.toContain("workspace fact");
      }).pipe(Effect.provide(gatherLayer(retrieve)));
    },
  );

  it.effect("gathers a conversation from chat in the open when none of its messages cross", () =>
    Effect.gen(function* () {
      const { gatherVersion } = yield* gatheredConversation(true, "fromChatNothingCrosses");

      expect(gatherVersion).toBe(decisionGatherVersion(false));
      expect(gatheredUnderFirewall(gatherVersion)).toBe(false);
    }).pipe(Effect.provide(gatherLayer(retrieveSeededMemories))),
  );

  it.effect("gathers a conversation from chat as before in a circle without a connection", () => {
    const retrieve = vi.fn(retrieveSeededMemories);

    return Effect.gen(function* () {
      const { conversation, gatherVersion } = yield* gatheredConversation(false, "fromChat");

      expect(gatherVersion).toBe(decisionGatherVersion(false));
      expect(retrieve.mock.calls[0]?.[0]?.scopes).toStrictEqual([CIRCLE_SCOPE, WORKSPACE_SCOPE]);
      expect(conversation).toContain(SHARED_REPLY);
      expect(conversation).toContain(INTERNAL_NOTE);
      expect(conversation).not.toContain(AGENT_NOTE);
      expect(conversation).toContain("workspace fact about Launch");
    }).pipe(Effect.provide(gatherLayer(retrieve)));
  });
});

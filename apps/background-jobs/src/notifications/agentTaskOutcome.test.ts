import type { TranscriptPart } from "@reintersect/database/agentTranscript";
import type { RedisClientService, S3Service, WebPush } from "@reintersect/effect/services";
import { KeyValueStore } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  foldAssistantTranscript,
  summarizeTranscript,
} from "@reintersect/database/agentTranscript";
import { agentConversationViewingRedisKey, NotificationKeys } from "@reintersect/effect/schema";
import { RedisClientService as RedisClient } from "@reintersect/effect/services/redis";
import {
  AnalyticsTestLayer,
  RedisTestLayer,
  S3TestLayer,
  WebPushTestLayer,
} from "@reintersect/effect/test";
import { appUrl } from "@reintersect/effect/utils";
import { Clock, Effect, Layer } from "effect";
import { vi } from "vitest";
import { AgentTaskOutcomeNotification } from "#notifications/agentTaskOutcome";

vi.mock("#activity/signals/agents", async (importOriginal) =>
  (await import("#testFixtures/activitySignals")).withoutActivitySignals(await importOriginal()),
);

const CONVERSATION_ID = "conversation-1";
const OWNER_ID = "owner-1";
const PARTICIPANT_ID = "participant-1";

interface RunnableAgentTaskOutcomeNotification {
  run: (
    payload: { conversationId: string },
    context: { actorId?: string },
  ) => Effect.Effect<
    void,
    unknown,
    KeyValueStore.KeyValueStore | PrismaService | RedisClientService | S3Service | WebPush
  >;
}

const notification =
  AgentTaskOutcomeNotification as unknown as RunnableAgentTaskOutcomeNotification;

const outcomePart = (
  type: "tool-TaskComplete" | "tool-TaskFailed",
  input: Record<string, string>,
  state = "output-available",
) => ({ type, toolCallId: "call-1", state, input });

const messageWithParts = (parts: ReadonlyArray<unknown>) => ({
  id: "assistant-1",
  role: "assistant",
  parts,
});

const completedMessage = messageWithParts([
  { type: "text", text: "Here is what I did." },
  outcomePart("tool-TaskComplete", { summary: "Filed   three Linear issues." }),
]);

interface StoredReply {
  readonly parts: ReadonlyArray<unknown>;
}

const transcriptSummaryOf = ({ parts }: StoredReply) =>
  summarizeTranscript({ fold: foldAssistantTranscript(parts as ReadonlyArray<TranscriptPart>) });

interface CreatedNotificationRow {
  readonly memberId: string;
  readonly subject: string;
  readonly body: string;
  readonly deleteKeys: readonly string[];
  readonly readKeys: readonly string[];
  readonly redirectUrl?: string;
}

const makeCreateManyAndReturn = () =>
  vi.fn((_args: { data: readonly CreatedNotificationRow[] }) => Effect.succeed([]));

interface PrismaLayerOptions {
  readonly conversation?: unknown;
  readonly message?: StoredReply | null;
  readonly triggeredById?: string | null;
  readonly mutes?: ReadonlyArray<{ memberId: string }>;
  readonly existingNotifications?: ReadonlyArray<{ memberId: string }>;
  readonly createManyAndReturn?: ReturnType<typeof makeCreateManyAndReturn>;
}

const defaultConversation = {
  memberId: OWNER_ID,
  organizationId: "org-1",
  title: "Execute: Rename the Boards tab",
  state: { ongoingStreamId: null },
  participants: [{ memberId: PARTICIPANT_ID }],
  sharedWithMembers: [{ memberId: PARTICIPANT_ID }],
  sharedWithCircles: [],
};

const makePrismaLayer = ({
  conversation = defaultConversation,
  message = completedMessage,
  triggeredById = null,
  mutes = [],
  existingNotifications = [],
  createManyAndReturn = makeCreateManyAndReturn(),
}: PrismaLayerOptions = {}) =>
  Layer.succeed(PrismaService, {
    memberAgentConversation: {
      findFirst: () => Effect.succeed(conversation),
    },
    memberAgentConversationEvent: {
      findFirst: () =>
        Effect.succeed(
          message === null
            ? null
            : {
                assistantMessage: {
                  transcriptSummary: transcriptSummaryOf(message),
                  triggeredById,
                },
              },
        ),
    },
    memberAgentConversationMute: { findMany: () => Effect.succeed(mutes) },
    member: { findMany: () => Effect.succeed([]) },
    notification: { findMany: () => Effect.succeed(existingNotifications), createManyAndReturn },
  } as never);

const NotificationTestLayer = (prismaLayer: Layer.Layer<PrismaService>) =>
  Layer.mergeAll(
    AnalyticsTestLayer,
    prismaLayer,
    KeyValueStore.layerMemory,
    RedisTestLayer,
    S3TestLayer,
    WebPushTestLayer,
  );

const addViewingPresence = Effect.fn("test.addViewingPresence")(function* (memberId: string) {
  const redis = yield* RedisClient;
  const now = yield* Clock.currentTimeMillis;

  yield* Effect.promise(
    async () =>
      await redis.getConnection.zadd(
        agentConversationViewingRedisKey(CONVERSATION_ID),
        now,
        `${memberId}:connection-1`,
      ),
  );
});

const rowsOf = (createManyAndReturn: ReturnType<typeof makeCreateManyAndReturn>) =>
  createManyAndReturn.mock.calls[0]?.[0]?.data ?? [];

describe("AgentTaskOutcomeNotification", () => {
  it.effect("tells the turn starter and the other participants that the run finished", () => {
    const createManyAndReturn = makeCreateManyAndReturn();

    return Effect.gen(function* () {
      yield* notification.run({ conversationId: CONVERSATION_ID }, {});

      const rows = rowsOf(createManyAndReturn);
      expect(rows.map(({ memberId }) => memberId)).toStrictEqual([OWNER_ID, PARTICIPANT_ID]);

      const [row] = rows;
      expect(row?.subject).toBe("Finished: Execute: Rename the Boards tab");
      expect(row?.body).toBe("Filed three Linear issues.");
      expect(row?.deleteKeys).toStrictEqual([NotificationKeys.agentConversation(CONVERSATION_ID)]);
      expect(row?.readKeys).toStrictEqual([NotificationKeys.agentConversation(CONVERSATION_ID)]);
      expect(row?.redirectUrl).toBe(`${appUrl}/agents/${CONVERSATION_ID}`);
    }).pipe(Effect.provide(NotificationTestLayer(makePrismaLayer({ createManyAndReturn }))));
  });

  it.effect("says the run could not finish and why", () => {
    const createManyAndReturn = makeCreateManyAndReturn();

    return Effect.gen(function* () {
      yield* notification.run({ conversationId: CONVERSATION_ID }, {});

      const [row] = rowsOf(createManyAndReturn);
      expect(row?.subject).toBe("Couldn't finish: Execute: Rename the Boards tab");
      expect(row?.body).toBe("The Linear workspace has no Platform team.");
    }).pipe(
      Effect.provide(
        NotificationTestLayer(
          makePrismaLayer({
            createManyAndReturn,
            message: messageWithParts([
              outcomePart("tool-TaskFailed", {
                reason: "The Linear workspace has no Platform team.",
              }),
            ]),
          }),
        ),
      ),
    );
  });

  it.effect("routes to whoever triggered the turn instead of the owner", () => {
    const createManyAndReturn = makeCreateManyAndReturn();

    return Effect.gen(function* () {
      yield* notification.run({ conversationId: CONVERSATION_ID }, {});

      expect(rowsOf(createManyAndReturn).map(({ memberId }) => memberId)).toStrictEqual([
        PARTICIPANT_ID,
        OWNER_ID,
      ]);
    }).pipe(
      Effect.provide(
        NotificationTestLayer(
          makePrismaLayer({
            createManyAndReturn,
            triggeredById: PARTICIPANT_ID,
            conversation: {
              ...defaultConversation,
              participants: [{ memberId: PARTICIPANT_ID }, { memberId: OWNER_ID }],
            },
          }),
        ),
      ),
    );
  });

  it.effect("stays quiet when the newest message never declared an outcome", () => {
    const createManyAndReturn = makeCreateManyAndReturn();

    return Effect.gen(function* () {
      yield* notification.run({ conversationId: CONVERSATION_ID }, {});

      expect(createManyAndReturn).not.toHaveBeenCalled();
    }).pipe(
      Effect.provide(
        NotificationTestLayer(
          makePrismaLayer({
            createManyAndReturn,
            message: messageWithParts([{ type: "text", text: "Still thinking." }]),
          }),
        ),
      ),
    );
  });

  it.effect("stays quiet while a newer turn is already streaming", () => {
    const createManyAndReturn = makeCreateManyAndReturn();

    return Effect.gen(function* () {
      yield* notification.run({ conversationId: CONVERSATION_ID }, {});

      expect(createManyAndReturn).not.toHaveBeenCalled();
    }).pipe(
      Effect.provide(
        NotificationTestLayer(makePrismaLayer({ createManyAndReturn, conversation: null })),
      ),
    );
  });

  it.effect("skips the person who is already reading the conversation", () => {
    const createManyAndReturn = makeCreateManyAndReturn();

    return Effect.gen(function* () {
      yield* addViewingPresence(OWNER_ID);
      yield* notification.run({ conversationId: CONVERSATION_ID }, {});

      expect(rowsOf(createManyAndReturn).map(({ memberId }) => memberId)).toStrictEqual([
        PARTICIPANT_ID,
      ]);
    }).pipe(Effect.provide(NotificationTestLayer(makePrismaLayer({ createManyAndReturn }))));
  });

  it.effect("skips a muted recipient", () => {
    const createManyAndReturn = makeCreateManyAndReturn();

    return Effect.gen(function* () {
      yield* notification.run({ conversationId: CONVERSATION_ID }, {});

      expect(rowsOf(createManyAndReturn).map(({ memberId }) => memberId)).toStrictEqual([OWNER_ID]);
    }).pipe(
      Effect.provide(
        NotificationTestLayer(
          makePrismaLayer({ createManyAndReturn, mutes: [{ memberId: PARTICIPANT_ID }] }),
        ),
      ),
    );
  });
});

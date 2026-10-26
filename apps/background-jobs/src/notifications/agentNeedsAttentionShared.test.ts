import type { TranscriptPart } from "@reintersect/database/agentTranscript";
import type { RedisClientService, S3Service, WebPush } from "@reintersect/effect/services";
import { KeyValueStore } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  foldAssistantTranscript,
  summarizeTranscript,
} from "@reintersect/database/agentTranscript";
import { agentConversationViewingRedisKey } from "@reintersect/effect/schema";
import { Composio, RedisClientService as RedisClient } from "@reintersect/effect/services";
import {
  AnalyticsTestLayer,
  RedisTestLayer,
  S3TestLayer,
  WebPushTestLayer,
} from "@reintersect/effect/test";
import { Clock, Effect, Layer } from "effect";
import { vi } from "vitest";
import { AgentNeedsAttentionSharedNotification } from "#notifications/agentNeedsAttentionShared";

vi.mock("#activity/signals/agents", async (importOriginal) =>
  (await import("#testFixtures/activitySignals")).withoutActivitySignals(await importOriginal()),
);

const CONVERSATION_ID = "conversation-1";
const OWNER_ID = "owner-1";
const FABIA_ID = "member-fabia";
const AUSTIN_ID = "member-austin";
const ORG_ID = "org-1";

interface RunnableNotification {
  run: (
    payload: { conversationId: string },
    context: { actorId?: string },
  ) => Effect.Effect<
    void,
    unknown,
    | Composio
    | KeyValueStore.KeyValueStore
    | PrismaService
    | RedisClientService
    | S3Service
    | WebPush
  >;
}

const notification = AgentNeedsAttentionSharedNotification as unknown as RunnableNotification;

const multiChoiceMessage = {
  id: "assistant-1",
  role: "assistant",
  parts: [
    {
      type: "tool-multiChoice",
      toolCallId: "call-1",
      state: "input-available",
      input: { questions: [{ title: "Ship it?" }] },
    },
  ],
};

const connectionMessage = (toolkitSlug: string) => ({
  id: "assistant-1",
  role: "assistant",
  parts: [
    {
      type: "tool-createConnection",
      toolCallId: "call-1",
      state: "input-available",
      input: { toolkitSlug, purpose: "read the latest issues" },
    },
  ],
});

interface StoredReply {
  readonly parts: ReadonlyArray<unknown>;
}

const transcriptSummaryOf = ({ parts }: StoredReply) =>
  summarizeTranscript({ fold: foldAssistantTranscript(parts as ReadonlyArray<TranscriptPart>) });

const makeCreateManyAndReturn = () =>
  vi.fn((_args: { data: ReadonlyArray<{ memberId: string; subject: string }> }) =>
    Effect.succeed([]),
  );

const notifiedMemberIds = (createManyAndReturn: ReturnType<typeof makeCreateManyAndReturn>) =>
  (createManyAndReturn.mock.calls[0]?.[0]?.data ?? []).map(({ memberId }) => memberId);

interface PrismaLayerOptions {
  readonly message?: StoredReply | null;
  readonly triggeredById?: string | null;
  readonly participants?: ReadonlyArray<{ memberId: string }>;
  readonly sharedWithMembers?: ReadonlyArray<{ memberId: string }>;
  readonly circleMemberIds?: ReadonlyArray<string>;
  readonly mutes?: ReadonlyArray<{ memberId: string }>;
  readonly integrationConnections?: ReadonlyArray<{ memberId: string }>;
  readonly existingNotifications?: ReadonlyArray<{ memberId: string }>;
  readonly createManyAndReturn?: ReturnType<typeof makeCreateManyAndReturn>;
}

const makePrismaLayer = ({
  message = multiChoiceMessage,
  triggeredById = FABIA_ID,
  participants = [{ memberId: OWNER_ID }, { memberId: FABIA_ID }, { memberId: AUSTIN_ID }],
  sharedWithMembers = [{ memberId: FABIA_ID }, { memberId: AUSTIN_ID }],
  circleMemberIds = [],
  mutes = [],
  integrationConnections = [],
  existingNotifications = [],
  createManyAndReturn = makeCreateManyAndReturn(),
}: PrismaLayerOptions = {}) =>
  Layer.succeed(PrismaService, {
    memberAgentConversation: {
      findFirst: () =>
        Effect.succeed({
          memberId: OWNER_ID,
          organizationId: ORG_ID,
          title: "Ship the thing",
          state: { ongoingStreamId: null },
          participants,
          sharedWithMembers,
          sharedWithCircles:
            circleMemberIds.length === 0
              ? []
              : [
                  {
                    team: {
                      teamMembers: circleMemberIds.map((memberId) => ({ memberId })),
                    },
                  },
                ],
        }),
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
    integrationConnection: { findMany: () => Effect.succeed(integrationConnections) },
    member: {
      findMany: () => Effect.succeed([]),
      findFirst: () => Effect.succeed({ user: { firstName: "Fabia" } }),
    },
    notification: { findMany: () => Effect.succeed(existingNotifications), createManyAndReturn },
  } as never);

type ComposioAccount = { status: string; toolkit: { slug: string } };

const makeComposioLayer = (
  accountsByUserId: Record<string, ReadonlyArray<ComposioAccount>> = {},
  listOverride?: () => Effect.Effect<never, Error>,
) =>
  Layer.succeed(Composio, {
    toolkits: { getBySlug: () => Effect.succeed({ name: "Gmail" }) },
    connectedAccounts: {
      list:
        listOverride ??
        ((query: { userIds: ReadonlyArray<string> }) =>
          Effect.succeed({ items: accountsByUserId[query.userIds[0] ?? ""] ?? [] })),
    },
  } as never);

const NotificationTestLayer = (
  prismaLayer: Layer.Layer<PrismaService>,
  composioLayer: Layer.Layer<Composio> = makeComposioLayer(),
) =>
  Layer.mergeAll(
    AnalyticsTestLayer,
    prismaLayer,
    composioLayer,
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

describe("AgentNeedsAttentionSharedNotification", () => {
  it.effect("notifies every accessible participant except the turn-starter", () => {
    const createManyAndReturn = makeCreateManyAndReturn();

    return Effect.gen(function* () {
      yield* notification.run({ conversationId: CONVERSATION_ID }, {});

      expect(notifiedMemberIds(createManyAndReturn).sort()).toStrictEqual(
        [OWNER_ID, AUSTIN_ID].sort(),
      );

      const [row] = createManyAndReturn.mock.calls[0]?.[0]?.data ?? [];

      expect(row?.subject).toBe("Fabia's agent has a question for you.");
    }).pipe(Effect.provide(NotificationTestLayer(makePrismaLayer({ createManyAndReturn }))));
  });

  it.effect("skips a participant whose access was revoked", () => {
    const createManyAndReturn = makeCreateManyAndReturn();

    return Effect.gen(function* () {
      yield* notification.run({ conversationId: CONVERSATION_ID }, {});

      expect(notifiedMemberIds(createManyAndReturn)).toStrictEqual([OWNER_ID]);
    }).pipe(
      Effect.provide(
        NotificationTestLayer(
          makePrismaLayer({
            sharedWithMembers: [{ memberId: FABIA_ID }],
            createManyAndReturn,
          }),
        ),
      ),
    );
  });

  it.effect("keeps a participant whose access comes through a circle", () => {
    const createManyAndReturn = makeCreateManyAndReturn();

    return Effect.gen(function* () {
      yield* notification.run({ conversationId: CONVERSATION_ID }, {});

      expect(notifiedMemberIds(createManyAndReturn).sort()).toStrictEqual(
        [OWNER_ID, AUSTIN_ID].sort(),
      );
    }).pipe(
      Effect.provide(
        NotificationTestLayer(
          makePrismaLayer({
            sharedWithMembers: [{ memberId: FABIA_ID }],
            circleMemberIds: [AUSTIN_ID],
            createManyAndReturn,
          }),
        ),
      ),
    );
  });

  it.effect("skips everyone currently viewing the conversation", () => {
    const createManyAndReturn = makeCreateManyAndReturn();

    return Effect.gen(function* () {
      yield* addViewingPresence(AUSTIN_ID);
      yield* notification.run({ conversationId: CONVERSATION_ID }, {});

      expect(notifiedMemberIds(createManyAndReturn)).toStrictEqual([OWNER_ID]);
    }).pipe(Effect.provide(NotificationTestLayer(makePrismaLayer({ createManyAndReturn }))));
  });

  it.effect("skips participants who muted the conversation", () => {
    const createManyAndReturn = makeCreateManyAndReturn();

    return Effect.gen(function* () {
      yield* notification.run({ conversationId: CONVERSATION_ID }, {});

      expect(notifiedMemberIds(createManyAndReturn)).toStrictEqual([OWNER_ID]);
    }).pipe(
      Effect.provide(
        NotificationTestLayer(
          makePrismaLayer({ mutes: [{ memberId: AUSTIN_ID }], createManyAndReturn }),
        ),
      ),
    );
  });

  it.effect("stays quiet when the question was already answered", () => {
    const createManyAndReturn = makeCreateManyAndReturn();

    return Effect.gen(function* () {
      yield* notification.run({ conversationId: CONVERSATION_ID }, {});

      expect(createManyAndReturn).not.toHaveBeenCalled();
    }).pipe(
      Effect.provide(
        NotificationTestLayer(
          makePrismaLayer({
            message: {
              ...multiChoiceMessage,
              parts: [{ ...multiChoiceMessage.parts[0], state: "output-available" }],
            },
            createManyAndReturn,
          }),
        ),
      ),
    );
  });

  it.effect("routes an access request only to first-party-credentialed participants", () => {
    const createManyAndReturn = makeCreateManyAndReturn();

    return Effect.gen(function* () {
      yield* notification.run({ conversationId: CONVERSATION_ID }, {});

      expect(notifiedMemberIds(createManyAndReturn)).toStrictEqual([AUSTIN_ID]);

      const [row] = createManyAndReturn.mock.calls[0]?.[0]?.data ?? [];

      expect(row?.subject).toBe("Fabia's agent needs access to Gmail.");
    }).pipe(
      Effect.provide(
        NotificationTestLayer(
          makePrismaLayer({
            message: connectionMessage("github"),
            integrationConnections: [{ memberId: AUSTIN_ID }],
            createManyAndReturn,
          }),
        ),
      ),
    );
  });

  it.effect("routes an access request only to composio-connected participants", () => {
    const createManyAndReturn = makeCreateManyAndReturn();

    return Effect.gen(function* () {
      yield* notification.run({ conversationId: CONVERSATION_ID }, {});

      expect(notifiedMemberIds(createManyAndReturn)).toStrictEqual([AUSTIN_ID]);
    }).pipe(
      Effect.provide(
        NotificationTestLayer(
          makePrismaLayer({ message: connectionMessage("gmail"), createManyAndReturn }),
          makeComposioLayer({
            [AUSTIN_ID]: [{ status: "ACTIVE", toolkit: { slug: "gmail" } }],
            [OWNER_ID]: [{ status: "INACTIVE", toolkit: { slug: "gmail" } }],
          }),
        ),
      ),
    );
  });

  it.effect("treats a workspace-scoped connection as covering every participant", () => {
    const createManyAndReturn = makeCreateManyAndReturn();

    return Effect.gen(function* () {
      yield* notification.run({ conversationId: CONVERSATION_ID }, {});

      expect(notifiedMemberIds(createManyAndReturn).sort()).toStrictEqual(
        [OWNER_ID, AUSTIN_ID].sort(),
      );
    }).pipe(
      Effect.provide(
        NotificationTestLayer(
          makePrismaLayer({ message: connectionMessage("gmail"), createManyAndReturn }),
          makeComposioLayer({
            [`workspace-${ORG_ID}`]: [{ status: "ACTIVE", toolkit: { slug: "gmail" } }],
          }),
        ),
      ),
    );
  });

  it.effect("falls back to notifying every participant when composio cannot be reached", () => {
    const createManyAndReturn = makeCreateManyAndReturn();

    return Effect.gen(function* () {
      yield* notification.run({ conversationId: CONVERSATION_ID }, {});

      expect(notifiedMemberIds(createManyAndReturn).sort()).toStrictEqual(
        [OWNER_ID, AUSTIN_ID].sort(),
      );
    }).pipe(
      Effect.provide(
        NotificationTestLayer(
          makePrismaLayer({ message: connectionMessage("gmail"), createManyAndReturn }),
          makeComposioLayer({}, () => Effect.fail(new Error("composio down"))),
        ),
      ),
    );
  });

  it.effect("skips participants who already hold a live shared attention row", () => {
    const createManyAndReturn = makeCreateManyAndReturn();

    return Effect.gen(function* () {
      yield* notification.run({ conversationId: CONVERSATION_ID }, {});

      expect(notifiedMemberIds(createManyAndReturn)).toStrictEqual([OWNER_ID]);
    }).pipe(
      Effect.provide(
        NotificationTestLayer(
          makePrismaLayer({
            createManyAndReturn,
            existingNotifications: [{ memberId: AUSTIN_ID }],
          }),
        ),
      ),
    );
  });
});

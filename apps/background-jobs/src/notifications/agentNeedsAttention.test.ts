import type { TranscriptPart } from "@reintersect/database/agentTranscript";
import type { RedisClientService, S3Service, WebPush } from "@reintersect/effect/services";
import { KeyValueStore } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  foldAssistantTranscript,
  summarizeTranscript,
} from "@reintersect/database/agentTranscript";
import { ComposioError, ComposioToolkitsCause } from "@reintersect/effect/errors";
import { agentConversationViewingRedisKey, NotificationKeys } from "@reintersect/effect/schema";
import { Composio, RedisClientService as RedisClient } from "@reintersect/effect/services";
import {
  AnalyticsTestLayer,
  RedisTestLayer,
  S3TestLayer,
  WebPushTestLayer,
} from "@reintersect/effect/test";
import { appUrl } from "@reintersect/effect/utils";
import { Clock, Effect, Layer, Option } from "effect";
import { vi } from "vitest";
import { AgentNeedsAttentionNotification } from "#notifications/agentNeedsAttention";

vi.mock("#activity/signals/agentRequests", async (importOriginal) =>
  (await import("#testFixtures/activitySignals")).withoutActivitySignals(await importOriginal()),
);

const CONVERSATION_ID = "conversation-1";
const OWNER_ID = "owner-1";

interface RunnableAgentNeedsAttentionNotification {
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

const notification =
  AgentNeedsAttentionNotification as unknown as RunnableAgentNeedsAttentionNotification;

interface QuestionFixture {
  readonly title: string;
  readonly subtitle?: string;
}

const multiChoicePart = (
  state: "input-available" | "output-available",
  question: QuestionFixture = { title: "Ship   it?" },
) => ({
  type: "tool-multiChoice",
  toolCallId: "call-1",
  state,
  input: { questions: [{ ...question, replies: ["yes", "no"] }] },
});

const createConnectionPart = (input: { toolkitSlug: string; purpose: string }) => ({
  type: "tool-createConnection",
  toolCallId: "call-1",
  state: "input-available",
  input,
});

const messageWithPart = (part: unknown) => ({
  id: "assistant-1",
  role: "assistant",
  parts: [part],
});

const assistantMessage = (state: "input-available" | "output-available") =>
  messageWithPart(multiChoicePart(state));

const IDLE_TURN = { ongoingStreamId: null };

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
  readonly conversation?: {
    memberId: string;
    organizationId?: string;
    title: string | null;
  } | null;
  readonly message?: StoredReply | null;
  readonly triggeredById?: string | null;
  readonly mutes?: ReadonlyArray<{ memberId: string }>;
  readonly existingNotifications?: ReadonlyArray<{ memberId: string }>;
  readonly createManyAndReturn?: ReturnType<typeof makeCreateManyAndReturn>;
}

const makePrismaLayer = ({
  conversation = { memberId: OWNER_ID, organizationId: "org-1", title: "Ship the thing" },
  message = assistantMessage("input-available"),
  triggeredById = null,
  mutes = [],
  existingNotifications = [],
  createManyAndReturn = makeCreateManyAndReturn(),
}: PrismaLayerOptions = {}) =>
  Layer.succeed(PrismaService, {
    memberAgentConversation: {
      findFirst: () =>
        Effect.succeed(conversation === null ? null : { ...conversation, state: IDLE_TURN }),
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

const makeComposioLayer = (getBySlug: () => Effect.Effect<{ name: string }, unknown>) =>
  Layer.succeed(Composio, { toolkits: { getBySlug } } as never);

const NotificationTestLayer = (
  prismaLayer: Layer.Layer<PrismaService>,
  composioLayer: Layer.Layer<Composio> = makeComposioLayer(() =>
    Effect.succeed({ name: "GitHub" }),
  ),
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

describe("AgentNeedsAttentionNotification", () => {
  it.effect("notifies the owner when the agent is waiting and nobody is watching", () => {
    const createManyAndReturn = makeCreateManyAndReturn();

    return Effect.gen(function* () {
      yield* notification.run({ conversationId: CONVERSATION_ID }, {});

      expect(createManyAndReturn).toHaveBeenCalledTimes(1);
      const [row] = createManyAndReturn.mock.calls[0]?.[0]?.data ?? [];
      expect(row?.memberId).toBe(OWNER_ID);
      expect(row?.subject).toBe("Your agent has a question for you.");
      expect(row?.body).toBe("Ship it?");
      expect(row?.deleteKeys).toStrictEqual([NotificationKeys.agentConversation(CONVERSATION_ID)]);
      expect(row?.readKeys).toStrictEqual([NotificationKeys.agentConversation(CONVERSATION_ID)]);
      expect(row?.redirectUrl).toBe(`${appUrl}/agents/${CONVERSATION_ID}`);
    }).pipe(Effect.provide(NotificationTestLayer(makePrismaLayer({ createManyAndReturn }))));
  });

  it.effect("stays quiet while the owner is looking at the conversation", () => {
    const createManyAndReturn = makeCreateManyAndReturn();

    return Effect.gen(function* () {
      yield* addViewingPresence(OWNER_ID);
      yield* notification.run({ conversationId: CONVERSATION_ID }, {});

      expect(createManyAndReturn).not.toHaveBeenCalled();
    }).pipe(Effect.provide(NotificationTestLayer(makePrismaLayer({ createManyAndReturn }))));
  });

  it.effect("still notifies when only somebody else is looking", () => {
    const createManyAndReturn = makeCreateManyAndReturn();

    return Effect.gen(function* () {
      yield* addViewingPresence("someone-else");
      yield* notification.run({ conversationId: CONVERSATION_ID }, {});

      expect(createManyAndReturn).toHaveBeenCalledTimes(1);
    }).pipe(Effect.provide(NotificationTestLayer(makePrismaLayer({ createManyAndReturn }))));
  });

  it.effect("routes to whoever triggered the waiting run instead of the owner", () => {
    const createManyAndReturn = makeCreateManyAndReturn();

    return Effect.gen(function* () {
      yield* notification.run({ conversationId: CONVERSATION_ID }, {});

      expect(createManyAndReturn).toHaveBeenCalledTimes(1);
      const [row] = createManyAndReturn.mock.calls[0]?.[0]?.data ?? [];
      expect(row?.memberId).toBe("member-trigger");
    }).pipe(
      Effect.provide(
        NotificationTestLayer(
          makePrismaLayer({ triggeredById: "member-trigger", createManyAndReturn }),
        ),
      ),
    );
  });

  it.effect("stays quiet while the triggerer is watching, even if the owner is away", () => {
    const createManyAndReturn = makeCreateManyAndReturn();

    return Effect.gen(function* () {
      yield* addViewingPresence("member-trigger");
      yield* notification.run({ conversationId: CONVERSATION_ID }, {});

      expect(createManyAndReturn).not.toHaveBeenCalled();
    }).pipe(
      Effect.provide(
        NotificationTestLayer(
          makePrismaLayer({ triggeredById: "member-trigger", createManyAndReturn }),
        ),
      ),
    );
  });

  it.effect("stays quiet when the recipient muted the conversation", () => {
    const createManyAndReturn = makeCreateManyAndReturn();

    return Effect.gen(function* () {
      yield* notification.run({ conversationId: CONVERSATION_ID }, {});

      expect(createManyAndReturn).not.toHaveBeenCalled();
    }).pipe(
      Effect.provide(
        NotificationTestLayer(
          makePrismaLayer({ mutes: [{ memberId: OWNER_ID }], createManyAndReturn }),
        ),
      ),
    );
  });

  it.effect("stays quiet once the question has been answered", () => {
    const createManyAndReturn = makeCreateManyAndReturn();

    return Effect.gen(function* () {
      yield* notification.run({ conversationId: CONVERSATION_ID }, {});

      expect(createManyAndReturn).not.toHaveBeenCalled();
    }).pipe(
      Effect.provide(
        NotificationTestLayer(
          makePrismaLayer({
            createManyAndReturn,
            message: assistantMessage("output-available"),
          }),
        ),
      ),
    );
  });

  it.effect("skips creation when the question is answered between selection and creation", () => {
    const createManyAndReturn = makeCreateManyAndReturn();
    const remaining = [assistantMessage("input-available"), assistantMessage("output-available")];
    const nextReply = (message: StoredReply | undefined) =>
      message === undefined ? null : { transcriptSummary: transcriptSummaryOf(message) };

    const prismaLayer = Layer.succeed(PrismaService, {
      memberAgentConversation: {
        findFirst: () =>
          Effect.succeed({ memberId: OWNER_ID, title: "Ship the thing", state: IDLE_TURN }),
      },
      memberAgentConversationEvent: {
        findFirst: () => Effect.succeed({ assistantMessage: nextReply(remaining.shift()) }),
      },
      memberAgentConversationMute: { findMany: () => Effect.succeed([]) },
      member: { findMany: () => Effect.succeed([]) },
      notification: { findMany: () => Effect.succeed([]), createManyAndReturn },
    } as never);

    return Effect.gen(function* () {
      yield* notification.run({ conversationId: CONVERSATION_ID }, {});

      expect(createManyAndReturn).not.toHaveBeenCalled();
    }).pipe(Effect.provide(NotificationTestLayer(prismaLayer)));
  });

  it.effect("stays quiet while a newer generation is running", () => {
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
  it.effect("names the app the agent needs and says what the access is for", () => {
    const createManyAndReturn = makeCreateManyAndReturn();

    return Effect.gen(function* () {
      yield* notification.run({ conversationId: CONVERSATION_ID }, {});

      const [row] = createManyAndReturn.mock.calls[0]?.[0]?.data ?? [];
      expect(row?.subject).toBe("Your agent needs access to GitHub.");
      expect(row?.body).toBe("To read the issues assigned to you this sprint.");
    }).pipe(
      Effect.provide(
        NotificationTestLayer(
          makePrismaLayer({
            createManyAndReturn,
            message: messageWithPart(
              createConnectionPart({
                toolkitSlug: "github",
                purpose: "read the issues assigned to you this sprint",
              }),
            ),
          }),
        ),
      ),
    );
  });

  it.effect("still notifies with the slug when the app's name cannot be read", () => {
    const createManyAndReturn = makeCreateManyAndReturn();

    return Effect.gen(function* () {
      yield* notification.run({ conversationId: CONVERSATION_ID }, {});

      const [row] = createManyAndReturn.mock.calls[0]?.[0]?.data ?? [];
      expect(row?.subject).toBe("Your agent needs access to github.");
      expect(row?.body).toBe("To post the summary to your design channel.");
    }).pipe(
      Effect.provide(
        NotificationTestLayer(
          makePrismaLayer({
            createManyAndReturn,
            message: messageWithPart(
              createConnectionPart({
                toolkitSlug: "github",
                purpose: "post the summary to your design channel",
              }),
            ),
          }),
          makeComposioLayer(() =>
            Effect.fail(
              new ComposioError({
                cause: new ComposioToolkitsCause({
                  message: "composio unavailable",
                  operation: "toolkits.getBySlug",
                  originalError: Option.none(),
                }),
              }),
            ),
          ),
        ),
      ),
    );
  });

  it.effect("names the account when the agent asked for access without a purpose", () => {
    const createManyAndReturn = makeCreateManyAndReturn();

    return Effect.gen(function* () {
      yield* notification.run({ conversationId: CONVERSATION_ID }, {});

      const [row] = createManyAndReturn.mock.calls[0]?.[0]?.data ?? [];
      expect(row?.body).toBe("To use your GitHub account.");
    }).pipe(
      Effect.provide(
        NotificationTestLayer(
          makePrismaLayer({
            createManyAndReturn,
            message: messageWithPart(createConnectionPart({ toolkitSlug: "github", purpose: "" })),
          }),
        ),
      ),
    );
  });

  it.effect("carries the question and the context behind it", () => {
    const createManyAndReturn = makeCreateManyAndReturn();

    return Effect.gen(function* () {
      yield* notification.run({ conversationId: CONVERSATION_ID }, {});

      const [row] = createManyAndReturn.mock.calls[0]?.[0]?.data ?? [];
      expect(row?.subject).toBe("Your agent has a question for you.");
      expect(row?.body).toBe("Ship it? The release train leaves at 5.");
    }).pipe(
      Effect.provide(
        NotificationTestLayer(
          makePrismaLayer({
            createManyAndReturn,
            message: messageWithPart(
              multiChoicePart("input-available", {
                title: "Ship   it?",
                subtitle: "The release train leaves at 5.",
              }),
            ),
          }),
        ),
      ),
    );
  });

  it.effect("does not renotify a recipient who still has a live attention row", () => {
    const createManyAndReturn = makeCreateManyAndReturn();

    return Effect.gen(function* () {
      yield* notification.run({ conversationId: CONVERSATION_ID }, {});

      expect(createManyAndReturn).not.toHaveBeenCalled();
    }).pipe(
      Effect.provide(
        NotificationTestLayer(
          makePrismaLayer({
            createManyAndReturn,
            existingNotifications: [{ memberId: OWNER_ID }],
          }),
        ),
      ),
    );
  });
});

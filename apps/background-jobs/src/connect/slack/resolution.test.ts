import type { ConnectDelivery } from "@reintersect/database/generatedClient";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService, PrismaTransactionClientService } from "@reintersect/database";
import {
  SlackApiError,
  type SlackError,
  SlackPlatformCause,
  SlackRateLimitedError,
  SlackRequestCause,
} from "@reintersect/effect/errors";
import { AgentEnvironmentEncryption, Slack } from "@reintersect/effect/services";
import { makeSlackStub, PosthogTest } from "@reintersect/effect/test";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { BRUNO_MEMBER_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import {
  Array,
  ConfigProvider,
  Context,
  Effect,
  Layer,
  Option,
  Redacted,
  Ref,
  TestClock,
} from "effect";
import { CircleTimelineWriter } from "#circleTimeline/writer";
import { SlackApplier } from "#connect/slack/deliverSlack";
import { ApplyOutcome, CONNECT_PARENT_NOT_SHARED_CODE } from "#connect/types";

const NOW = Date.parse("2026-10-03T12:00:00.000Z");
const CONNECTION_ID = "slack-resolution-connection";
const HOST_PEER_ID = "slack-resolution-host";
const SLACK_PEER_ID = "slack-resolution-peer";
const HOST_TEAM_ID = "slack-resolution-team";
const INSTALLATION_ID = "slack-resolution-installation";
const CHANNEL_ID = "C123";
const ECHO_TS = "1790000000.000777";
const SLACK_ANCHOR_TS = "1789999000.000100";

const slackTs = (index: number) => `1790000000.${String(index).padStart(6, "0")}`;

interface SlackCall {
  readonly method: string;
  readonly options: Readonly<Record<string, unknown>>;
}

interface PlannedFailure {
  readonly method: string;
  readonly error: SlackError;
}

interface DecisionFields {
  readonly title: string;
  readonly summary: string;
  readonly crossable?: boolean;
}

class SlackCalls extends Context.Tag("test/slackResolution/SlackCalls")<
  SlackCalls,
  Ref.Ref<ReadonlyArray<SlackCall>>
>() {}

class SlackFailure extends Context.Tag("test/slackResolution/SlackFailure")<
  SlackFailure,
  Ref.Ref<Option.Option<PlannedFailure>>
>() {}

const SlackStubLayer = Layer.effect(
  Slack,
  Effect.gen(function* () {
    const calls = yield* SlackCalls;
    const failure = yield* SlackFailure;

    const record = (method: string, options: Readonly<Record<string, unknown>>) =>
      Ref.updateAndGet(calls, Array.append({ method, options })).pipe(
        Effect.tap(() =>
          Effect.flatMap(
            Ref.modify(failure, (planned) =>
              Option.exists(planned, (next) => next.method === method)
                ? [planned, Option.none<PlannedFailure>()]
                : [Option.none<PlannedFailure>(), planned],
            ),
            (due) =>
              Option.match(due, {
                onNone: () => Effect.void,
                onSome: ({ error }) => Effect.fail(error),
              }),
          ),
        ),
      );

    return Slack.make({
      ...makeSlackStub(),
      postBotMessage: (options) =>
        record("postBotMessage", { ...options }).pipe(
          Effect.map((recorded) => ({ ts: slackTs(recorded.length), channel: options.channelId })),
        ),
      updateMessage: (options) =>
        record("updateMessage", { ...options }).pipe(Effect.as({ ts: options.ts })),
      reactionsAdd: (options) => record("reactionsAdd", { ...options }).pipe(Effect.asVoid),
      reactionsRemove: (options) => record("reactionsRemove", { ...options }).pipe(Effect.asVoid),
    });
  }),
);

const EncryptionLayer = AgentEnvironmentEncryption.Default.pipe(
  Layer.provide(
    Layer.setConfigProvider(
      ConfigProvider.fromMap(
        new Map([["AGENT_ENV_VARIABLE_ENCRYPTION_KEY", Buffer.alloc(32, 7).toString("base64")]]),
      ),
    ),
  ),
);

const testLayer = SlackApplier.Default.pipe(
  Layer.provideMerge(Layer.mergeAll(SlackStubLayer, EncryptionLayer)),
  Layer.provideMerge(CircleTimelineWriter.DefaultWithoutDependencies),
  Layer.provideMerge(
    Layer.mergeAll(
      Layer.effect(SlackCalls, Ref.make<ReadonlyArray<SlackCall>>([])),
      Layer.effect(SlackFailure, Ref.make(Option.none<PlannedFailure>())),
    ),
  ),
  Layer.provideMerge(createAllDbsLayer({ seed: true })),
);

const setup = Effect.gen(function* () {
  const db = yield* PrismaService;
  const encryption = yield* AgentEnvironmentEncryption;

  yield* TestClock.setTime(NOW);
  yield* db.team.create({
    data: {
      id: HOST_TEAM_ID,
      name: "Launch",
      emoji: "🚀",
      slug: HOST_TEAM_ID,
      orgId: REINTERSECT_ORG_ID,
      head: { create: { createdAt: new Date() } },
    },
  });

  const bruno = yield* db.teamMember.create({
    data: { teamId: HOST_TEAM_ID, memberId: BRUNO_MEMBER_ID, role: "owner" },
  });

  yield* db.connectChatInstallation.create({
    data: {
      provider: "slack",
      id: INSTALLATION_ID,
      organizationId: REINTERSECT_ORG_ID,
      externalWorkspaceId: "T123",
      externalWorkspaceName: "Acme",
      appId: "A123",
      botId: "B123",
      botUserId: "U_BOT",
      installedByExternalUserId: "U123",
      status: "active",
    },
  });

  const tokenEnvelope = yield* encryption.encryptSlackConnectBotToken({
    installationId: INSTALLATION_ID,
    token: Redacted.make("xoxb-test"),
  });

  yield* db.connectChatInstallationSecret.create({
    data: { installationId: INSTALLATION_ID, tokenEnvelope },
  });
  yield* db.teamConnection.create({
    data: {
      id: CONNECTION_ID,
      status: "active",
      hostPeerId: HOST_PEER_ID,
      createdByMemberId: BRUNO_MEMBER_ID,
      secret: { create: { linkNonce: "nonce" } },
    },
  });
  yield* db.teamConnectionPeer.createMany({
    data: [
      {
        id: HOST_PEER_ID,
        connectionId: CONNECTION_ID,
        kind: "reintersect",
        role: "host",
        status: "active",
        teamId: HOST_TEAM_ID,
        organizationId: REINTERSECT_ORG_ID,
        displayName: "Reintersect",
      },
      {
        id: SLACK_PEER_ID,
        connectionId: CONNECTION_ID,
        kind: "slack",
        role: "peer",
        status: "active",
        chatInstallationId: INSTALLATION_ID,
        chatChannelId: CHANNEL_ID,
        displayName: "#launch",
      },
    ],
  });

  return { brunoTeamMemberId: bruno.id };
});

const createHostPost = (authorActorId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;
    const writer = yield* CircleTimelineWriter;

    return yield* db.$transaction(
      Effect.serviceOptional(PrismaTransactionClientService).pipe(
        Effect.orDie,
        Effect.flatMap((tx) =>
          writer.createConversation({
            tx,
            teamId: HOST_TEAM_ID,
            authorActorId,
            title: textDocument("Launch plan"),
            content: textDocument("Shipping on Thursday."),
            createdAt: new Date(NOW - 60 * 60_000),
          }),
        ),
      ),
    );
  });

const apply = (delivery: ConnectDelivery) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;
    const applier = yield* SlackApplier;

    const sourcePeer = yield* db.teamConnectionPeer.findUniqueOrThrow({
      where: { id: delivery.sourcePeerId },
    });
    const targetPeer = yield* db.teamConnectionPeer.findUniqueOrThrow({
      where: { id: delivery.targetPeerId },
    });

    return yield* applier.apply({ delivery, sourcePeer, targetPeer });
  });

const pendingResolution = Effect.flatMap(PrismaService, (db) =>
  db.connectDelivery.findFirstOrThrow({
    where: { objectKind: "decision", targetPeerId: SLACK_PEER_ID, state: "pending" },
    orderBy: { id: "desc" },
  }),
);

const finish = (delivery: ConnectDelivery) =>
  Effect.flatMap(PrismaService, (db) =>
    db.connectDelivery.update({
      where: { id: delivery.id },
      data: { state: "delivered" },
      select: { id: true },
    }),
  );

const applyResolution = Effect.gen(function* () {
  const delivery = yield* pendingResolution;
  const outcome = yield* apply(delivery);

  yield* finish(delivery);

  return outcome;
});

const sharedConversation = Effect.gen(function* () {
  const db = yield* PrismaService;

  const members = yield* setup;
  const source = yield* createHostPost(BRUNO_MEMBER_ID);
  const insert = yield* db.connectDelivery.findFirstOrThrow({
    where: { sourceRowId: source.postId, objectKind: "post", targetPeerId: SLACK_PEER_ID },
  });

  expect(yield* apply(insert)).toEqual(ApplyOutcome.delivered());

  return { postId: source.postId, ...members };
});

const decide = (postId: string, decisionId: string, fields: DecisionFields) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    yield* db.teamMessageBoardPostDecisionRun.create({
      data: { id: `${decisionId}-run`, postId, status: "published" },
    });
    yield* db.teamMessageBoardPostDecision.create({
      data: {
        id: decisionId,
        postId,
        sourceRunId: `${decisionId}-run`,
        titleText: fields.title,
        summaryText: fields.summary,
        document: textDocument(fields.summary),
        resolvedById: BRUNO_MEMBER_ID,
        crossable: fields.crossable ?? true,
      },
    });
    yield* db.teamMessageBoardPost.update({
      where: { id: postId },
      data: { currentDecisionId: decisionId },
    });
  });

const reopen = (postId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.teamMessageBoardPost.update({
      where: { id: postId },
      data: { currentDecisionId: null, latestDecisionRunId: null },
      select: { id: true },
    }),
  );

const SHIP = { title: "Ship the digest on Thursday", summary: "The beta cohort is ready." };

const slackCalls = Effect.flatMap(SlackCalls, Ref.get);

const callsTo = (method: string) =>
  Effect.map(
    slackCalls,
    Array.filter((call) => call.method === method),
  );

const failNext = (method: string, error: SlackError) =>
  Effect.flatMap(SlackFailure, (failure) => Ref.set(failure, Option.some({ method, error })));

const resolutionReplica = (postId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.connectReplica.findFirstOrThrow({
      where: { peerId: SLACK_PEER_ID, object: { originRowId: `${postId}:resolution` } },
      select: {
        chatMessageId: true,
        chatAnchorId: true,
        object: { select: { kind: true, originPeerId: true } },
      },
    }),
  );

const cardEvents = Effect.map(
  Effect.flatMap(PosthogTest, (posthog) => posthog.getCapturedEvents),
  Array.filter(({ event }) => event === "connect_decision_card_posted"),
);

describe("applyResolutionToSlack", () => {
  it.effect("posts one resolution reply as the app and checks the conversation", () =>
    Effect.gen(function* () {
      const { postId } = yield* sharedConversation;

      yield* decide(postId, "decision-one", {
        title: "Ship the digest on Thursday",
        summary: "The <beta> cohort is ready.\n  Support signed off.",
      });

      const delivery = yield* pendingResolution;
      const outcome = yield* apply(delivery);
      const posts = yield* callsTo("postBotMessage");
      const reply = Option.getOrThrow(Array.get(posts, 1));
      const reactions = yield* callsTo("reactionsAdd");
      const events = yield* cardEvents;

      expect(delivery).toMatchObject({ sourcePeerId: HOST_PEER_ID, op: "update" });
      expect(outcome).toEqual(ApplyOutcome.delivered());
      expect(posts).toHaveLength(2);
      expect(reply.options).toMatchObject({
        channelId: CHANNEL_ID,
        threadTs: slackTs(1),
        text: "Resolved: Ship the digest on Thursday",
        blocks: [
          {
            type: "header",
            block_id: `rei_mirror_${delivery.id}`,
            text: { type: "plain_text", text: "Resolved" },
          },
          {
            type: "section",
            text: {
              type: "mrkdwn",
              text: "*Ship the digest on Thursday*\nThe &lt;beta&gt; cohort is ready. Support signed off.",
            },
          },
          {
            type: "section",
            text: {
              type: "mrkdwn",
              text: expect.stringContaining(`${postId}#decision|View in full>`),
            },
          },
        ],
        unfurl: false,
      });
      expect(reply.options.username).toBeUndefined();
      expect(reply.options.iconUrl).toBeUndefined();
      expect(reply.options.replyBroadcast).toBeUndefined();
      expect(Array.map(reactions, ({ options }) => options)).toMatchObject([
        { channelId: CHANNEL_ID, ts: slackTs(1), name: "white_check_mark" },
      ]);
      expect(yield* resolutionReplica(postId)).toEqual({
        chatMessageId: slackTs(2),
        chatAnchorId: slackTs(1),
        object: { kind: "decision", originPeerId: HOST_PEER_ID },
      });
      expect(Array.map(events, ({ properties }) => properties)).toMatchObject([
        {
          $insert_id: `connect-decision-card-posted-decision-one-${SLACK_PEER_ID}`,
          target_connection_id: CONNECTION_ID,
          peer_kind: "slack",
        },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("edits the same reply when the decision changes, reopens and resolves again", () =>
    Effect.gen(function* () {
      const { postId } = yield* sharedConversation;

      yield* decide(postId, "decision-first", SHIP);
      yield* applyResolution;
      yield* decide(postId, "decision-second", {
        title: "Ship the digest on Friday",
        summary: "Support needs one more day.",
      });

      const changed = yield* applyResolution;

      yield* reopen(postId);

      const reopened = yield* applyResolution;

      yield* decide(postId, "decision-third", SHIP);

      const resolvedAgain = yield* applyResolution;
      const updates = yield* callsTo("updateMessage");
      const methods = Array.map(yield* slackCalls, ({ method }) => method);
      const events = yield* cardEvents;

      expect([changed, reopened, resolvedAgain]).toEqual([
        ApplyOutcome.delivered(),
        ApplyOutcome.delivered(),
        ApplyOutcome.delivered(),
      ]);
      expect(methods).toEqual([
        "postBotMessage",
        "postBotMessage",
        "reactionsAdd",
        "updateMessage",
        "reactionsAdd",
        "updateMessage",
        "reactionsRemove",
        "updateMessage",
        "reactionsAdd",
      ]);
      expect(Array.map(updates, ({ options }) => options.ts)).toEqual([
        slackTs(2),
        slackTs(2),
        slackTs(2),
      ]);
      expect(updates[0]?.options).toMatchObject({
        text: "Resolved: Ship the digest on Friday",
        blocks: [
          { type: "header" },
          {
            type: "section",
            text: { text: "*Ship the digest on Friday*\nSupport needs one more day." },
          },
          { type: "section" },
        ],
      });
      expect(updates[1]?.options).toMatchObject({
        text: "Reopened",
        blocks: [
          {
            type: "context",
            elements: [
              {
                type: "mrkdwn",
                text: expect.stringMatching(
                  new RegExp(`^Reopened · <.*${postId}\\|View in full>$`),
                ),
              },
            ],
          },
        ],
      });
      expect(updates[2]?.options).toMatchObject({ text: "Resolved: Ship the digest on Thursday" });
      expect(Array.map(events, ({ properties }) => properties?.$insert_id)).toEqual([
        `connect-decision-card-posted-decision-first-${SLACK_PEER_ID}`,
        `connect-decision-card-posted-decision-second-${SLACK_PEER_ID}`,
        `connect-decision-card-posted-decision-third-${SLACK_PEER_ID}`,
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps the check on reopen while a member's own check still carries it", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { postId, brunoTeamMemberId } = yield* sharedConversation;

      yield* db.teamMessageBoardPostReaction.create({
        data: { postId, emoji: "✅", createdByTeamMemberId: brunoTeamMemberId },
      });
      yield* decide(postId, "decision-carried", SHIP);
      yield* applyResolution;
      yield* reopen(postId);

      const outcome = yield* applyResolution;

      expect(outcome).toEqual(ApplyOutcome.delivered());
      expect(yield* callsTo("updateMessage")).toHaveLength(1);
      expect(yield* callsTo("reactionsRemove")).toEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("checks the Slack anchor of a conversation that started in Slack", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* setup;

      const slackPerson = yield* db.actor.create({
        data: {
          kind: "external",
          sourcePeerId: SLACK_PEER_ID,
          externalUserId: "U_AARON",
          displayName: "Aaron",
        },
      });
      const object = yield* db.connectObject.create({
        data: {
          connectionId: CONNECTION_ID,
          originPeerId: SLACK_PEER_ID,
          originRowId: SLACK_ANCHOR_TS,
          kind: "post",
        },
      });
      const { postId } = yield* createHostPost(slackPerson.id);

      yield* db.connectReplica.createMany({
        data: [
          {
            objectId: object.id,
            peerId: SLACK_PEER_ID,
            chatMessageId: SLACK_ANCHOR_TS,
            chatAnchorId: SLACK_ANCHOR_TS,
          },
          { objectId: object.id, peerId: HOST_PEER_ID, postId },
        ],
      });
      yield* decide(postId, "decision-slack", SHIP);

      const outcome = yield* applyResolution;
      const posts = yield* callsTo("postBotMessage");
      const reactions = yield* callsTo("reactionsAdd");

      expect(outcome).toEqual(ApplyOutcome.delivered());
      expect(Array.map(posts, ({ options }) => options.threadTs)).toEqual([SLACK_ANCHOR_TS]);
      expect(Array.map(reactions, ({ options }) => options.ts)).toEqual([SLACK_ANCHOR_TS]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("leaves Slack alone while the conversation has no Slack anchor", () =>
    Effect.gen(function* () {
      yield* setup;

      const { postId } = yield* createHostPost(BRUNO_MEMBER_ID);

      yield* decide(postId, "decision-unshared", SHIP);

      const outcome = yield* applyResolution;

      expect(outcome).toEqual(ApplyOutcome.skipped({ reason: CONNECT_PARENT_NOT_SHARED_CODE }));
      expect(yield* slackCalls).toEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps a decision that was not gathered for the connection out of Slack", () =>
    Effect.gen(function* () {
      const { postId } = yield* sharedConversation;

      yield* decide(postId, "decision-local", { ...SHIP, crossable: false });

      const outcome = yield* applyResolution;

      expect(outcome).toEqual(ApplyOutcome.skipped({ reason: "not_crossable" }));
      expect(Array.map(yield* slackCalls, ({ method }) => method)).toEqual(["postBotMessage"]);
      expect(yield* cardEvents).toEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("skips a reopen when no resolution was posted", () =>
    Effect.gen(function* () {
      const { postId } = yield* sharedConversation;

      yield* decide(postId, "decision-withdrawn", SHIP);
      yield* reopen(postId);

      const outcome = yield* applyResolution;

      expect(outcome).toEqual(ApplyOutcome.skipped({ reason: "not_mirrored" }));
      expect(Array.map(yield* slackCalls, ({ method }) => method)).toEqual(["postBotMessage"]);
      expect(yield* cardEvents).toEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("still delivers the reply when Slack refuses the check", () =>
    Effect.gen(function* () {
      const { postId } = yield* sharedConversation;

      yield* decide(postId, "decision-refused", SHIP);
      yield* failNext(
        "reactionsAdd",
        new SlackApiError({
          operation: "reactionsAdd",
          cause: new SlackPlatformCause({ code: "missing_scope" }),
        }),
      );

      expect(yield* applyResolution).toEqual(ApplyOutcome.delivered());
      expect(yield* callsTo("postBotMessage")).toHaveLength(2);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("pauses for a rate limit on the check and never posts twice", () =>
    Effect.gen(function* () {
      const { postId } = yield* sharedConversation;

      yield* decide(postId, "decision-limited", SHIP);
      yield* failNext(
        "reactionsAdd",
        new SlackRateLimitedError({ operation: "reactionsAdd", retryAfterMs: 30_000 }),
      );

      const delivery = yield* pendingResolution;
      const limited = yield* Effect.flip(apply(delivery));
      const retried = yield* apply(delivery);

      expect(limited).toMatchObject({
        _tag: "ConnectApplyRateLimitedError",
        retryAfterMs: 30_000,
      });
      expect(retried).toEqual(ApplyOutcome.skipped({ reason: "unchanged" }));
      expect(yield* callsTo("postBotMessage")).toHaveLength(2);
      expect(yield* callsTo("reactionsAdd")).toHaveLength(2);
      expect(yield* cardEvents).toHaveLength(1);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("adopts the stored echo of a reply whose first attempt may have posted", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { postId } = yield* sharedConversation;

      yield* decide(postId, "decision-echo", SHIP);
      yield* failNext(
        "postBotMessage",
        new SlackApiError({
          operation: "chatPostMessage",
          cause: new SlackRequestCause({ message: "socket hang up" }),
        }),
      );

      const delivery = yield* pendingResolution;
      const interrupted = yield* Effect.flip(apply(delivery));
      const attempt = Option.getOrThrow(Array.last(yield* callsTo("postBotMessage")));

      yield* db.connectChatEvent.create({
        data: {
          provider: "slack",
          id: "Ev0RESOLUTIONECHO",
          installationId: INSTALLATION_ID,
          payload: {
            type: "event_callback",
            team_id: "T123",
            api_app_id: "A123",
            event_id: "Ev0RESOLUTIONECHO",
            event_time: NOW / 1000,
            event: {
              type: "message",
              subtype: "bot_message",
              channel: CHANNEL_ID,
              ts: ECHO_TS,
              thread_ts: slackTs(1),
              bot_id: "B123",
              app_id: "A123",
              text: "Resolved: Ship the digest on Thursday",
              blocks: attempt.options.blocks,
            },
          },
        },
      });

      const retried = yield* apply({
        ...delivery,
        attempts: 1,
        attemptStartedAt: new Date(NOW - 6 * 60_000),
      });

      expect(interrupted).toMatchObject({
        _tag: "ConnectApplyRetryableError",
        code: "request_failed",
      });
      expect(retried).toEqual(ApplyOutcome.delivered());
      expect(yield* callsTo("postBotMessage")).toHaveLength(2);
      expect(yield* resolutionReplica(postId)).toMatchObject({
        chatMessageId: ECHO_TS,
        chatAnchorId: slackTs(1),
      });
      expect(yield* cardEvents).toHaveLength(1);
    }).pipe(Effect.provide(testLayer)),
  );
});

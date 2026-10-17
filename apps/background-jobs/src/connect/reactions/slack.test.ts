import type { ConnectOp, Prisma } from "@reintersect/database/generatedClient";
import type { SlackMessageReaction } from "@reintersect/effect/services";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService, PrismaTransactionClientService } from "@reintersect/database";
import { AUSTIN_MEMBER_ID } from "@reintersect/database/seedIds";
import { SlackApiError, type SlackError, SlackPlatformCause } from "@reintersect/effect/errors";
import { AgentEnvironmentEncryption, Slack } from "@reintersect/effect/services";
import { makeSlackStub } from "@reintersect/effect/test";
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
import { ApplyOutcome } from "#connect/types";

const NOW = Date.parse("2026-09-28T12:00:00.000Z");
const CONNECTION_ID = "slack-react-connection";
const HOST_PEER_ID = "slack-react-host";
const SLACK_PEER_ID = "slack-react-peer";
const HOST_TEAM_ID = "slack-react-team";
const INSTALLATION_ID = "slack-react-installation";
const CHANNEL_ID = "C123";
const BOT_USER_ID = "U_BOT";
const POSTED_TS = "1790000000.000001";
const SLACK_ANCHOR_TS = "1789999000.000100";

interface SlackCall {
  readonly method: string;
  readonly options: Readonly<Record<string, unknown>>;
}

class SlackCalls extends Context.Tag("test/reactions/SlackCalls")<
  SlackCalls,
  Ref.Ref<ReadonlyArray<SlackCall>>
>() {}

class SlackState extends Context.Tag("test/reactions/SlackState")<
  SlackState,
  {
    readonly reactions: Ref.Ref<SlackMessageReaction[]>;
    readonly failure: Ref.Ref<Option.Option<SlackError>>;
  }
>() {}

const SlackStubLayer = Layer.effect(
  Slack,
  Effect.gen(function* () {
    const calls = yield* SlackCalls;
    const state = yield* SlackState;

    const record = (method: string, options: Readonly<Record<string, unknown>>) =>
      Ref.update(calls, Array.append({ method, options })).pipe(
        Effect.zipRight(Ref.getAndSet(state.failure, Option.none())),
        Effect.flatMap(Option.match({ onNone: () => Effect.void, onSome: Effect.fail })),
      );

    return Slack.make({
      ...makeSlackStub(),
      postBotMessage: (options) =>
        record("postBotMessage", { ...options }).pipe(
          Effect.as({ ts: POSTED_TS, channel: options.channelId }),
        ),
      reactionsAdd: (options) => record("reactionsAdd", { ...options }),
      reactionsRemove: (options) => record("reactionsRemove", { ...options }),
      reactionsGet: (options) =>
        record("reactionsGet", { ...options }).pipe(Effect.zipRight(Ref.get(state.reactions))),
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
      Layer.effect(
        SlackState,
        Effect.all({
          reactions: Ref.make<SlackMessageReaction[]>([]),
          failure: Ref.make(Option.none<SlackError>()),
        }),
      ),
    ),
  ),
  Layer.provideMerge(createAllDbsLayer({ seed: true })),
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

const deliver = (sourceRowId: string, op: ConnectOp) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;
    const applier = yield* SlackApplier;

    const delivery = yield* db.connectDelivery.findFirstOrThrow({
      where: { sourceRowId, op, targetPeerId: SLACK_PEER_ID },
      orderBy: { id: "desc" },
    });
    const sourcePeer = yield* db.teamConnectionPeer.findUniqueOrThrow({
      where: { id: delivery.sourcePeerId },
    });
    const targetPeer = yield* db.teamConnectionPeer.findUniqueOrThrow({
      where: { id: SLACK_PEER_ID },
    });

    return yield* applier.apply({ delivery, sourcePeer, targetPeer });
  });

const reactionCalls = Effect.map(
  Effect.flatMap(SlackCalls, Ref.get),
  Array.filter(({ method }) => method.startsWith("reactions")),
);

const setSlackReactions = (reactions: SlackMessageReaction[]) =>
  Effect.flatMap(SlackState, (state) => Ref.set(state.reactions, reactions));

const failNext = (error: SlackError) =>
  Effect.flatMap(SlackState, (state) => Ref.set(state.failure, Option.some(error)));

const seedSlackConnection = Effect.gen(function* () {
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
  const austin = yield* db.teamMember.create({
    data: { teamId: HOST_TEAM_ID, memberId: AUSTIN_MEMBER_ID, role: "member" },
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
      botUserId: BOT_USER_ID,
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

  return { brunoTeamMemberId: bruno.id, austinTeamMemberId: austin.id };
});

const postedConversation = Effect.gen(function* () {
  const writer = yield* CircleTimelineWriter;

  const members = yield* seedSlackConnection;
  const { postId } = yield* inTransaction((tx) =>
    writer.createConversation({
      tx,
      teamId: HOST_TEAM_ID,
      authorActorId: BRUNO_MEMBER_ID,
      title: textDocument("Launch plan"),
      content: textDocument("Shipping on Thursday."),
      createdAt: new Date(NOW - 30 * 60_000),
    }),
  );

  yield* deliver(postId, "insert");

  return { postId, ...members };
});

const acknowledgedSlackConversation = Effect.gen(function* () {
  const db = yield* PrismaService;
  const writer = yield* CircleTimelineWriter;

  const members = yield* seedSlackConnection;
  const aaron = yield* db.actor.create({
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
  const { postId } = yield* inTransaction((tx) =>
    writer.createConversation({
      tx,
      teamId: HOST_TEAM_ID,
      authorActorId: aaron.id,
      title: textDocument("Shipping on Thursday."),
      content: textDocument("Shipping on Thursday."),
      createdAt: new Date(NOW - 20 * 60_000),
    }),
  );

  yield* db.connectReplica.createMany({
    data: [
      {
        objectId: object.id,
        peerId: SLACK_PEER_ID,
        chatMessageId: SLACK_ANCHOR_TS,
        chatAnchorId: SLACK_ANCHOR_TS,
        burstState: {
          anchorId: SLACK_ANCHOR_TS,
          memberIds: [SLACK_ANCHOR_TS],
          openUntil: new Date(NOW - 10 * 60_000).toISOString(),
          title: "Shipping on Thursday.",
          acknowledged: true,
        },
      },
      { objectId: object.id, peerId: HOST_PEER_ID, postId },
    ],
  });

  return { postId, ...members };
});

type ReactionFields = Partial<Prisma.TeamMessageBoardPostReactionUncheckedCreateInput>;

const reactOnPost = (postId: string, fields: ReactionFields) =>
  Effect.flatMap(PrismaService, (db) =>
    db.teamMessageBoardPostReaction.create({ data: { postId, emoji: "👍", ...fields } }),
  );

describe("applyReactionToSlack", () => {
  it.effect("reacts as the bot with Slack's name for the emoji", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { postId, brunoTeamMemberId } = yield* postedConversation;
      const reaction = yield* reactOnPost(postId, { createdByTeamMemberId: brunoTeamMemberId });

      const outcome = yield* deliver(reaction.id, "insert");
      const registered = yield* db.connectObject.findUniqueOrThrow({
        where: {
          originPeerId_originRowId: { originPeerId: HOST_PEER_ID, originRowId: reaction.id },
        },
        select: { kind: true, parentObjectId: true },
      });
      const conversation = yield* db.connectObject.findUniqueOrThrow({
        where: { originPeerId_originRowId: { originPeerId: HOST_PEER_ID, originRowId: postId } },
        select: { id: true },
      });

      expect(outcome).toEqual(ApplyOutcome.delivered());
      expect(yield* reactionCalls).toEqual([
        {
          method: "reactionsAdd",
          options: expect.objectContaining({ channelId: CHANNEL_ID, ts: POSTED_TS, name: "+1" }),
        },
      ]);
      expect(registered).toEqual({ kind: "reaction", parentObjectId: conversation.id });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("removes the bot's reaction only once no Reintersect reaction keeps it", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { postId, brunoTeamMemberId, austinTeamMemberId } = yield* postedConversation;
      const fromBruno = yield* reactOnPost(postId, { createdByTeamMemberId: brunoTeamMemberId });
      const fromAustin = yield* reactOnPost(postId, { createdByTeamMemberId: austinTeamMemberId });

      yield* deliver(fromBruno.id, "insert");
      yield* deliver(fromAustin.id, "insert");
      yield* setSlackReactions([
        { name: "+1", users: [BOT_USER_ID, "U9"], count: 2 },
        { name: "tada", users: ["U9"], count: 1 },
      ]);
      yield* db.teamMessageBoardPostReaction.delete({ where: { id: fromBruno.id } });

      const kept = yield* deliver(fromBruno.id, "delete");

      yield* db.teamMessageBoardPostReaction.delete({ where: { id: fromAustin.id } });

      const removed = yield* deliver(fromAustin.id, "delete");
      const calls = yield* reactionCalls;

      expect(kept).toEqual(ApplyOutcome.skipped({ reason: "unchanged" }));
      expect(removed).toEqual(ApplyOutcome.delivered());
      expect(Array.map(calls, ({ method }) => method)).toEqual([
        "reactionsAdd",
        "reactionsAdd",
        "reactionsGet",
        "reactionsGet",
        "reactionsRemove",
      ]);
      expect(calls[4]?.options).toMatchObject({ ts: POSTED_TS, name: "+1" });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("skips anchored, agent and custom reactions and emoji Slack has no name for", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { postId, brunoTeamMemberId } = yield* postedConversation;
      const agent = yield* db.actor.create({ data: { kind: "agent", displayName: "Reintersect" } });
      const anchored = yield* reactOnPost(postId, {
        createdByTeamMemberId: brunoTeamMemberId,
        anchor: { exact: "Thursday", prefix: "on ", suffix: ".", start: 12 },
      });
      const byAgent = yield* reactOnPost(postId, { actorId: agent.id, emoji: "👀" });
      const custom = yield* reactOnPost(postId, {
        createdByTeamMemberId: brunoTeamMemberId,
        emoji: "custom:emoji-party",
      });
      const unnamed = yield* reactOnPost(postId, {
        createdByTeamMemberId: brunoTeamMemberId,
        emoji: "not an emoji",
      });

      expect(yield* deliver(anchored.id, "insert")).toEqual(
        ApplyOutcome.skipped({ reason: "anchored" }),
      );
      expect(yield* deliver(byAgent.id, "insert")).toEqual(
        ApplyOutcome.skipped({ reason: "local_author" }),
      );
      expect(yield* deliver(custom.id, "insert")).toEqual(
        ApplyOutcome.skipped({ reason: "custom_emoji" }),
      );
      expect(yield* deliver(unnamed.id, "insert")).toEqual(
        ApplyOutcome.skipped({ reason: "no_slack_emoji" }),
      );
      expect(yield* reactionCalls).toEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("skips the row instead of pausing the channel when the scope is missing", () =>
    Effect.gen(function* () {
      const { postId, brunoTeamMemberId } = yield* postedConversation;
      const reaction = yield* reactOnPost(postId, { createdByTeamMemberId: brunoTeamMemberId });

      yield* failNext(
        new SlackApiError({
          operation: "reactionsAdd",
          cause: new SlackPlatformCause({ code: "missing_scope" }),
        }),
      );

      expect(yield* deliver(reaction.id, "insert")).toEqual(
        ApplyOutcome.skipped({ reason: "missing_scope" }),
      );
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps the bot's acknowledgement when a member takes back the same emoji", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { postId, brunoTeamMemberId } = yield* acknowledgedSlackConversation;
      const eyes = yield* reactOnPost(postId, {
        createdByTeamMemberId: brunoTeamMemberId,
        emoji: "👀",
      });
      const added = yield* deliver(eyes.id, "insert");

      yield* setSlackReactions([{ name: "eyes", users: [BOT_USER_ID], count: 1 }]);
      yield* db.teamMessageBoardPostReaction.delete({ where: { id: eyes.id } });

      const removed = yield* deliver(eyes.id, "delete");
      const calls = yield* reactionCalls;

      expect(added).toEqual(ApplyOutcome.delivered());
      expect(removed).toEqual(ApplyOutcome.skipped({ reason: "unchanged" }));
      expect(Array.map(calls, ({ method }) => method)).toEqual(["reactionsAdd", "reactionsGet"]);
      expect(calls[0]?.options).toMatchObject({ ts: SLACK_ANCHOR_TS, name: "eyes" });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps the bot's check while the host's copy of the conversation is resolved", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { postId, brunoTeamMemberId } = yield* postedConversation;
      const check = yield* reactOnPost(postId, {
        createdByTeamMemberId: brunoTeamMemberId,
        emoji: "✅",
      });
      const added = yield* deliver(check.id, "insert");

      yield* db.teamMessageBoardPostDecisionRun.create({
        data: { id: "react-resolved-run", postId, status: "published" },
      });
      yield* db.teamMessageBoardPostDecision.create({
        data: {
          id: "react-resolved",
          postId,
          sourceRunId: "react-resolved-run",
          titleText: "Ship on Thursday",
          summaryText: "The beta cohort is ready.",
          document: textDocument("The beta cohort is ready."),
          crossable: true,
        },
      });
      yield* db.teamMessageBoardPost.update({
        where: { id: postId },
        data: { currentDecisionId: "react-resolved" },
      });
      yield* setSlackReactions([{ name: "white_check_mark", users: [BOT_USER_ID], count: 1 }]);
      yield* db.teamMessageBoardPostReaction.delete({ where: { id: check.id } });

      const removed = yield* deliver(check.id, "delete");
      const calls = yield* reactionCalls;

      expect(added).toEqual(ApplyOutcome.delivered());
      expect(removed).toEqual(ApplyOutcome.skipped({ reason: "unchanged" }));
      expect(Array.map(calls, ({ method }) => method)).toEqual(["reactionsAdd", "reactionsGet"]);
      expect(calls[0]?.options).toMatchObject({ ts: POSTED_TS, name: "white_check_mark" });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("never touches Slack when a circle admin removes a mirrored reaction locally", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { postId } = yield* postedConversation;
      const slackPerson = yield* db.actor.create({
        data: {
          kind: "external",
          sourcePeerId: SLACK_PEER_ID,
          externalUserId: "U5",
          displayName: "Aaron Boodman",
        },
      });
      const mirrored = yield* reactOnPost(postId, { actorId: slackPerson.id, emoji: "🎉" });

      yield* db.teamMessageBoardPostReaction.delete({ where: { id: mirrored.id } });

      expect(yield* deliver(mirrored.id, "delete")).toEqual(
        ApplyOutcome.skipped({ reason: "not_mirrored" }),
      );
      expect(yield* reactionCalls).toEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );
});

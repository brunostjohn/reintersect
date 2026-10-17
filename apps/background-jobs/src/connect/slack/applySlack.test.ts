import type {
  ConnectDelivery,
  ConnectObjectKind,
  ConnectOp,
  Prisma,
} from "@reintersect/database/generatedClient";
import type { SlackBotUser, SlackFileInfo } from "@reintersect/effect/services";
import { BunFileSystem } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService, PrismaTransactionClientService } from "@reintersect/database";
import {
  SlackApiError,
  type SlackError,
  SlackPlatformCause,
  SlackRateLimitedError,
} from "@reintersect/effect/errors";
import { AgentEnvironmentEncryption, Slack } from "@reintersect/effect/services";
import { makeSlackStub, PosthogTest, S3TestLayer } from "@reintersect/effect/test";
import {
  documentNode,
  paragraphNode,
  textDocument,
  textNode,
} from "@reintersect/tiptap/isomorphic";
import { CircleChatFlag } from "@reintersect/zero/mutations";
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
  Stream,
  TestClock,
} from "effect";
import { CircleTimelineWriter } from "#circleTimeline/writer";
import { fileLine, noticeLine } from "#connect/chat/standInInbound";
import { reactionCopyId, slackReactionKey } from "#connect/reactions/copies";
import { SlackOriginApplier } from "#connect/slack/applySlack";
import {
  ApplyOutcome,
  ConnectApplyRateLimitedError,
  ConnectApplyRowTerminalError,
} from "#connect/types";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";

const NOW = Date.parse("2026-09-28T12:00:00.000Z");
const CONNECTION_ID = "slack-apply-connection";
const HOST_PEER_ID = "slack-apply-host";
const SLACK_PEER_ID = "slack-apply-slack";
const HOST_TEAM_ID = "slack-apply-team";
const INSTALLATION_ID = "slack-apply-installation";
const CHANNEL_ID = "C123";
const BOT_USER_ID = "UBOT";
const AARON = "U1";
const SLACK_DOMAIN = "acme";

interface SlackCall {
  readonly method: string;
  readonly options: unknown;
}

class SlackCalls extends Context.Tag("test/SlackCalls")<
  SlackCalls,
  Ref.Ref<ReadonlyArray<SlackCall>>
>() {}

class ReactionFailure extends Context.Tag("test/ReactionFailure")<
  ReactionFailure,
  Ref.Ref<Option.Option<SlackError>>
>() {}

class FileOverride extends Context.Tag("test/FileOverride")<
  FileOverride,
  Ref.Ref<Partial<SlackFileInfo>>
>() {}

const slackUser = (id: string): SlackBotUser => ({
  id,
  teamId: "T1",
  name: "aaron",
  realName: "Aaron Boodman",
  displayName: "Aaron",
  avatarUrl: Option.some("https://avatars.slack-edge.com/aaron.png"),
  email: Option.none(),
  isBot: false,
  isDeleted: false,
  isStranger: false,
  isAdmin: false,
  isOwner: false,
  isPrimaryOwner: false,
});

const slackLayer = Layer.effect(
  Slack,
  Effect.gen(function* () {
    const calls = yield* SlackCalls;
    const reactionFailure = yield* ReactionFailure;
    const fileOverride = yield* FileOverride;

    const record = (method: string, options: unknown) =>
      Ref.update(calls, Array.append({ method, options }));

    return Slack.make({
      ...makeSlackStub(),
      userInfo: (options) => record("userInfo", options).pipe(Effect.as(slackUser(options.userId))),
      reactionsAdd: (options) =>
        record("reactionsAdd", options).pipe(
          Effect.zipRight(Ref.getAndSet(reactionFailure, Option.none())),
          Effect.flatMap(Option.match({ onNone: () => Effect.void, onSome: Effect.fail })),
        ),
      fileInfo: (options) =>
        record("fileInfo", options).pipe(
          Effect.zipRight(Ref.get(fileOverride)),
          Effect.map(
            (override): SlackFileInfo => ({
              id: options.fileId,
              name: "plan.png",
              mimetype: "image/png",
              size: 4,
              urlPrivateDownload: Option.some(`https://files.slack.com/${options.fileId}`),
              isExternal: false,
              mode: Option.none(),
              ...override,
            }),
          ),
        ),
      downloadPrivateFile: (options) =>
        record("downloadPrivateFile", options).pipe(
          Effect.as({
            contentType: "image/png",
            contentLength: Option.some(4),
            body: Stream.make(new Uint8Array(4)),
          }),
        ),
    });
  }),
).pipe(
  Layer.provideMerge(
    Layer.mergeAll(
      Layer.effect(SlackCalls, Ref.make<ReadonlyArray<SlackCall>>([])),
      Layer.effect(ReactionFailure, Ref.make(Option.none<SlackError>())),
      Layer.effect(FileOverride, Ref.make<Partial<SlackFileInfo>>({})),
    ),
  ),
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

const originLayer = <Hooks>(hooks: Layer.Layer<Hooks>) =>
  SlackOriginApplier.DefaultWithoutDependencies.pipe(
    Layer.provideMerge(CircleTimelineWriter.DefaultWithoutDependencies),
    Layer.provideMerge(
      Layer.mergeAll(
        BackgroundJobsTestLayer,
        slackLayer,
        EncryptionLayer,
        S3TestLayer,
        BunFileSystem.layer,
        hooks,
      ),
    ),
    Layer.provideMerge(createAllDbsLayer({ seed: true })),
  );

const testLayer = originLayer(Layer.empty);

const chatTestLayer = originLayer(
  Layer.succeed(CircleChatFlag, CircleChatFlag.of({ isEnabled: () => Effect.succeed(true) })),
);

const BASE_SECONDS = Math.floor((NOW - 30 * 60_000) / 1000);

const tsAt = (minutes: number) => `${BASE_SECONDS + minutes * 60}.000100`;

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
  yield* db.teamMember.create({
    data: { teamId: HOST_TEAM_ID, memberId: BRUNO_MEMBER_ID, role: "owner" },
  });
  yield* db.connectChatInstallation.create({
    data: {
      provider: "slack",
      id: INSTALLATION_ID,
      organizationId: REINTERSECT_ORG_ID,
      externalWorkspaceId: "T1",
      externalWorkspaceName: "Acme",
      appId: "A1",
      botId: "B1",
      botUserId: BOT_USER_ID,
      installedByExternalUserId: AARON,
      status: "active",
    },
  });

  const tokenEnvelope = yield* encryption.encryptSlackConnectBotToken({
    installationId: INSTALLATION_ID,
    token: Redacted.make("xoxb-connect"),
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
        chatChannelName: "launch",
        displayName: "Acme",
      },
    ],
  });
});

interface MessageOptions {
  readonly ts: string;
  readonly text: string;
  readonly user?: string;
  readonly threadTs?: string;
  readonly channel?: string;
  readonly botId?: string;
  readonly files?: ReadonlyArray<string>;
}

const messageEvent = ({
  ts,
  text,
  user = AARON,
  threadTs,
  channel = CHANNEL_ID,
  botId,
  files,
}: MessageOptions) => ({
  type: "message",
  channel,
  ts,
  user,
  text,
  ...(threadTs === undefined ? {} : { thread_ts: threadTs }),
  ...(botId === undefined ? {} : { bot_id: botId }),
  ...(files === undefined
    ? {}
    : { subtype: "file_share", files: Array.map(files, (id) => ({ id })) }),
});

const applyStored = (delivery: ConnectDelivery) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;
    const applier = yield* SlackOriginApplier;

    const sourcePeer = yield* db.teamConnectionPeer.findUniqueOrThrow({
      where: { id: SLACK_PEER_ID },
    });
    const targetPeer = yield* db.teamConnectionPeer.findUniqueOrThrow({
      where: { id: HOST_PEER_ID },
    });

    return yield* applier.apply({ delivery, sourcePeer, targetPeer });
  });

interface DeliverOptions {
  readonly eventId: string;
  readonly event: { readonly type: string; readonly [field: string]: unknown };
  readonly sourceRowId: string;
  readonly objectKind?: ConnectObjectKind;
  readonly op?: ConnectOp;
}

const deliver = ({
  eventId,
  event,
  sourceRowId,
  objectKind = "post",
  op = "insert",
}: DeliverOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    yield* db.connectChatEvent.create({
      data: {
        provider: "slack",
        id: eventId,
        installationId: INSTALLATION_ID,
        payload: {
          type: "event_callback",
          team_id: "T1",
          api_app_id: "A1",
          event_id: eventId,
          event_time: BASE_SECONDS,
          event,
        },
      },
    });

    const delivery = yield* db.connectDelivery.create({
      data: {
        connectionId: CONNECTION_ID,
        sourcePeerId: SLACK_PEER_ID,
        targetPeerId: HOST_PEER_ID,
        objectKind,
        op,
        sourceRowId,
        sourceRootId: sourceRowId,
        externalEventId: eventId,
      },
    });

    return yield* applyStored(delivery);
  });

const post = (options: MessageOptions) =>
  deliver({ eventId: `Ev-${options.ts}`, event: messageEvent(options), sourceRowId: options.ts });

const replicasFor = (ts: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const object = yield* db.connectObject.findUniqueOrThrow({
      where: { originPeerId_originRowId: { originPeerId: SLACK_PEER_ID, originRowId: ts } },
      select: {
        id: true,
        kind: true,
        rootObjectId: true,
        retractedAt: true,
        replicas: true,
      },
    });
    const slack = Array.findFirst(object.replicas, ({ peerId }) => peerId === SLACK_PEER_ID);
    const host = Array.findFirst(object.replicas, ({ peerId }) => peerId === HOST_PEER_ID);

    return { object, slack: Option.getOrThrow(slack), host: Option.getOrThrow(host) };
  });

const slackCalls = (method: string) =>
  Effect.map(
    Effect.flatMap(SlackCalls, Ref.get),
    Array.filter((call) => call.method === method),
  );

const titleJobs = Effect.map(
  Effect.flatMap(BackgroundJobsTest, ({ getScheduledJobs }) => getScheduledJobs),
  Array.filter(({ jobId }) => jobId === "connect-slack-title"),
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

describe("SlackOriginApplier", () => {
  it.effect("opens a conversation, reacts to its anchor and schedules its title", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      yield* setup;

      const ts = tsAt(0);
      const outcome = yield* post({ ts, text: "Shipping on Thursday. Anyone around?" });
      const { object, slack, host } = yield* replicasFor(ts);
      const conversation = yield* db.teamMessageBoardPost.findUniqueOrThrow({
        where: { id: host.postId ?? "" },
        select: {
          teamId: true,
          title: true,
          content: true,
          author: {
            select: {
              kind: true,
              sourcePeerId: true,
              externalUserId: true,
              externalWorkspaceName: true,
              displayName: true,
              avatarUrl: true,
            },
          },
        },
      });
      const reactions = yield* slackCalls("reactionsAdd");
      const events = (yield* posthog.getCapturedEvents).filter(
        ({ event }) => event === "connect_conversation_mirrored",
      );

      expect(outcome).toEqual(ApplyOutcome.delivered());
      expect(object).toMatchObject({ kind: "post", rootObjectId: null, retractedAt: null });
      expect(slack).toMatchObject({
        chatMessageId: ts,
        chatAnchorId: ts,
        burstState: {
          anchorId: ts,
          memberIds: [ts],
          title: "Shipping on Thursday.",
          acknowledged: true,
        },
      });
      expect(conversation).toMatchObject({
        teamId: HOST_TEAM_ID,
        title: textDocument("Shipping on Thursday."),
        content: textDocument("Shipping on Thursday. Anyone around?"),
        author: {
          kind: "external",
          sourcePeerId: SLACK_PEER_ID,
          externalUserId: AARON,
          externalWorkspaceName: "Acme",
          displayName: "Aaron",
          avatarUrl: "https://avatars.slack-edge.com/aaron.png",
        },
      });
      expect(Array.map(reactions, ({ options }) => options)).toMatchObject([
        { channelId: CHANNEL_ID, ts, name: "eyes" },
      ]);
      expect(Array.map(yield* Effect.flatMap(SlackCalls, Ref.get), ({ method }) => method)).toEqual(
        ["userInfo", "reactionsAdd"],
      );
      expect(yield* titleJobs).toEqual([
        {
          jobId: "connect-slack-title",
          payload: { objectId: object.id },
          idempotencyKey: undefined,
          options: {
            attempts: 2,
            backoff: { type: "exponential", delay: 5000, jitter: 0.2 },
            delay: 120_000,
            deduplication: {
              id: `connect-slack-title:${object.id}`,
              ttl: 119_000,
              extend: true,
              replace: true,
            },
          },
        },
      ]);
      expect(Array.map(events, ({ properties }) => properties)).toMatchObject([
        { target_connection_id: CONNECTION_ID, direction: "inbound", peer_kind: "slack" },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("reacts again on the retry after Slack rate-limited the reaction", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const reactionFailure = yield* ReactionFailure;

      yield* setup;

      const ts = tsAt(0);

      yield* Ref.set(
        reactionFailure,
        Option.some(new SlackRateLimitedError({ operation: "reactionsAdd", retryAfterMs: 7000 })),
      );

      const limited = yield* Effect.flip(post({ ts, text: "Shipping on Thursday." }));
      const delivery = yield* db.connectDelivery.findFirstOrThrow({
        where: { externalEventId: `Ev-${ts}` },
      });
      const acknowledgedBefore = (yield* replicasFor(ts)).slack.burstState?.acknowledged;
      const retried = yield* applyStored(delivery);
      const reactions = yield* slackCalls("reactionsAdd");
      const acknowledgedAfter = (yield* replicasFor(ts)).slack.burstState?.acknowledged;
      const conversations = yield* db.teamMessageBoardPost.count({
        where: { teamId: HOST_TEAM_ID },
      });

      expect(limited).toEqual(new ConnectApplyRateLimitedError({ retryAfterMs: 7000 }));
      expect(retried).toEqual(ApplyOutcome.skipped({ reason: "already_applied" }));
      expect(conversations).toBe(1);
      expect([acknowledgedBefore, acknowledgedAfter]).toEqual([false, true]);
      expect(Array.map(reactions, ({ options }) => options)).toMatchObject([
        { ts, name: "eyes" },
        { ts, name: "eyes" },
      ]);
      expect(yield* titleJobs).toHaveLength(1);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps the conversation when Slack refuses the reaction", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const reactionFailure = yield* ReactionFailure;

      yield* setup;

      const ts = tsAt(0);

      yield* Ref.set(
        reactionFailure,
        Option.some(
          new SlackApiError({
            operation: "reactionsAdd",
            cause: new SlackPlatformCause({ code: "missing_scope" }),
          }),
        ),
      );

      const outcome = yield* post({ ts, text: "Shipping on Thursday." });
      const conversations = yield* db.teamMessageBoardPost.count({
        where: { teamId: HOST_TEAM_ID },
      });
      const { slack } = yield* replicasFor(ts);

      expect(outcome).toEqual(ApplyOutcome.delivered());
      expect(conversations).toBe(1);
      expect(slack.burstState).toMatchObject({ acknowledged: false });
      expect(yield* slackCalls("reactionsAdd")).toHaveLength(1);
      expect(yield* titleJobs).toHaveLength(1);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("appends a burst message as a reply and debounces the title without a reaction", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* setup;

      const anchorTs = tsAt(0);
      const memberTs = tsAt(4);

      yield* post({ ts: anchorTs, text: "Shipping on Thursday." });

      const outcome = yield* post({ ts: memberTs, text: "Also, the docs are ready.", user: "U2" });
      const anchor = yield* replicasFor(anchorTs);
      const member = yield* replicasFor(memberTs);
      const reply = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
        where: { id: member.host.commentId ?? "" },
        select: { postId: true, content: true },
      });
      const jobs = yield* titleJobs;

      expect(outcome).toEqual(ApplyOutcome.delivered());
      expect(member.object).toMatchObject({ kind: "reply", rootObjectId: anchor.object.id });
      expect(member.slack).toMatchObject({ chatMessageId: memberTs, chatAnchorId: anchorTs });
      expect(reply).toEqual({
        postId: anchor.host.postId,
        content: textDocument("Also, the docs are ready."),
      });
      expect(anchor.slack.burstState).toMatchObject({
        memberIds: [anchorTs, memberTs],
        title: "Shipping on Thursday.",
      });
      expect(yield* slackCalls("reactionsAdd")).toHaveLength(1);
      expect(Array.map(jobs, ({ payload }) => payload)).toEqual([
        { objectId: anchor.object.id },
        { objectId: anchor.object.id },
      ]);
      expect(Array.map(jobs, ({ options }) => options.deduplication?.id)).toEqual([
        `connect-slack-title:${anchor.object.id}`,
        `connect-slack-title:${anchor.object.id}`,
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("schedules the title again only when the burst grows", () =>
    Effect.gen(function* () {
      yield* setup;

      const anchorTs = tsAt(0);
      const memberTs = tsAt(4);

      yield* post({ ts: anchorTs, text: "Shipping on Thursday." });
      yield* post({ ts: memberTs, text: "Also, the docs are ready.", user: "U2" });

      const replayed = yield* deliver({
        eventId: `Ev-replayed-${memberTs}`,
        event: messageEvent({ ts: memberTs, text: "Also, the docs are ready.", user: "U2" }),
        sourceRowId: memberTs,
      });

      expect(replayed).toEqual(ApplyOutcome.skipped({ reason: "already_applied" }));
      expect(yield* titleJobs).toHaveLength(2);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("opens a new conversation once a Reintersect reply exists", () =>
    Effect.gen(function* () {
      const writer = yield* CircleTimelineWriter;

      yield* setup;

      const anchorTs = tsAt(0);
      const laterTs = tsAt(3);

      yield* post({ ts: anchorTs, text: "Shipping on Thursday." });

      const anchor = yield* replicasFor(anchorTs);

      yield* inTransaction((tx) =>
        writer.appendReply({
          tx,
          postId: anchor.host.postId ?? "",
          authorActorId: BRUNO_MEMBER_ID,
          content: textDocument("Sounds good."),
          createdAt: new Date(NOW - 28 * 60_000),
        }),
      );

      yield* post({ ts: laterTs, text: "New topic: pricing." });

      const later = yield* replicasFor(laterTs);

      expect(later.object.kind).toBe("post");
      expect(later.host.postId).not.toBe(anchor.host.postId);
      expect(Array.map(yield* slackCalls("reactionsAdd"), ({ options }) => options)).toMatchObject([
        { ts: anchorTs },
        { ts: laterTs },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps the burst open while only replies Slack never sees exist", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const writer = yield* CircleTimelineWriter;

      yield* setup;

      const anchorTs = tsAt(0);
      const laterTs = tsAt(3);

      yield* post({ ts: anchorTs, text: "Shipping on Thursday." });

      const anchor = yield* replicasFor(anchorTs);
      const agent = yield* db.actor.create({
        data: { kind: "agent", displayName: "Reintersect" },
        select: { id: true },
      });
      const reply = (authorActorId: string, internal: boolean) =>
        inTransaction((tx) =>
          writer.appendReply({
            tx,
            postId: anchor.host.postId ?? "",
            authorActorId,
            content: textDocument("Noted."),
            createdAt: new Date(NOW - 28 * 60_000),
            internal,
          }),
        );

      yield* reply(agent.id, false);
      yield* reply(BRUNO_MEMBER_ID, true);
      yield* post({ ts: laterTs, text: "Also, the docs are ready." });

      const later = yield* replicasFor(laterTs);

      expect(later.object).toMatchObject({ kind: "reply", rootObjectId: anchor.object.id });
      expect(later.host.postId).toBeNull();
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("opens a new conversation after the burst window closes", () =>
    Effect.gen(function* () {
      yield* setup;

      yield* post({ ts: tsAt(0), text: "Shipping on Thursday." });
      yield* post({ ts: tsAt(11), text: "Separate question." });

      const later = yield* replicasFor(tsAt(11));

      expect(later.object.kind).toBe("post");
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("lands a thread reply under a burst member on the anchor conversation", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* setup;

      const anchorTs = tsAt(0);
      const memberTs = tsAt(2);
      const threadTs = tsAt(5);

      yield* post({ ts: anchorTs, text: "Shipping on Thursday." });
      yield* post({ ts: memberTs, text: "Docs are ready." });

      const outcome = yield* post({ ts: threadTs, text: "Thanks!", threadTs: memberTs });
      const anchor = yield* replicasFor(anchorTs);
      const thread = yield* replicasFor(threadTs);
      const reply = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
        where: { id: thread.host.commentId ?? "" },
        select: { postId: true, repliesToId: true },
      });

      expect(outcome).toEqual(ApplyOutcome.delivered());
      expect(thread.object).toMatchObject({ kind: "reply", rootObjectId: anchor.object.id });
      expect(thread.slack.chatAnchorId).toBe(anchorTs);
      expect(reply).toEqual({ postId: anchor.host.postId, repliesToId: null });
      expect(anchor.slack.burstState?.memberIds).toEqual([anchorTs, memberTs]);
      expect(yield* titleJobs).toHaveLength(2);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("applies message_changed as an edit", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* setup;

      const ts = tsAt(0);

      yield* post({ ts, text: "Shipping on Thursday." });

      const outcome = yield* deliver({
        eventId: "Ev-edit",
        sourceRowId: ts,
        op: "update",
        event: {
          type: "message",
          subtype: "message_changed",
          channel: CHANNEL_ID,
          ts: tsAt(1),
          message: {
            ts,
            user: AARON,
            text: "Shipping on Friday.",
            edited: { user: AARON, ts: tsAt(1) },
          },
        },
      });
      const { host } = yield* replicasFor(ts);
      const conversation = yield* db.teamMessageBoardPost.findUniqueOrThrow({
        where: { id: host.postId ?? "" },
        select: { content: true, editedAt: true },
      });

      expect(outcome).toEqual(ApplyOutcome.delivered());
      expect(conversation.content).toEqual(textDocument("Shipping on Friday."));
      expect(conversation.editedAt).not.toBeNull();
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("applies message_deleted as a retraction", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* setup;

      const anchorTs = tsAt(0);
      const memberTs = tsAt(1);

      yield* post({ ts: anchorTs, text: "Shipping on Thursday." });
      yield* post({ ts: memberTs, text: "Typo." });

      const before = yield* replicasFor(memberTs);
      const outcome = yield* deliver({
        eventId: "Ev-delete",
        sourceRowId: memberTs,
        objectKind: "reply",
        op: "delete",
        event: {
          type: "message",
          subtype: "message_deleted",
          channel: CHANNEL_ID,
          ts: tsAt(2),
          deleted_ts: memberTs,
          previous_message: { ts: memberTs, user: AARON, text: "Typo." },
        },
      });
      const after = yield* replicasFor(memberTs);
      const comment = yield* db.teamMessageBoardPostComment.findUnique({
        where: { id: before.host.commentId ?? "" },
      });

      expect(outcome).toEqual(ApplyOutcome.delivered());
      expect(after.object.retractedAt).not.toBeNull();
      expect(after.host.state).toBe("retracted");
      expect(comment).toBeNull();
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("mirrors Slack reactions as reaction rows by each Slack person", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* setup;

      const ts = tsAt(0);
      const react = (eventId: string, type: string, user: string, reaction = "thumbsup") =>
        deliver({
          eventId,
          sourceRowId: ts,
          op: "update",
          event: {
            type,
            user,
            reaction,
            item: { type: "message", channel: CHANNEL_ID, ts },
            event_ts: tsAt(1),
          },
        });
      const copyId = (user: string) =>
        reactionCopyId({
          originKey: slackReactionKey({
            sourcePeerId: SLACK_PEER_ID,
            ts,
            user,
            reaction: "thumbsup",
          }),
          targetPeerId: HOST_PEER_ID,
        });

      yield* post({ ts, text: "Shipping on Thursday." });

      const added = yield* react("Ev-r1", "reaction_added", "U1");

      yield* react("Ev-r2", "reaction_added", "U2");

      const removed = yield* react("Ev-r3", "reaction_removed", "U1");
      const fromBot = yield* react("Ev-r4", "reaction_added", BOT_USER_ID);
      const custom = yield* react("Ev-r5", "reaction_added", "U2", "partyparrot");
      const { host } = yield* replicasFor(ts);
      const reactions = yield* db.teamMessageBoardPostReaction.findMany({
        where: { postId: host.postId ?? "" },
        select: {
          id: true,
          emoji: true,
          anchor: true,
          createdAt: true,
          actor: { select: { externalUserId: true, sourcePeerId: true } },
        },
      });
      const echoes = yield* db.connectDelivery.count({ where: { objectKind: "reaction" } });

      expect(added).toEqual(ApplyOutcome.delivered());
      expect(removed).toEqual(ApplyOutcome.delivered());
      expect(fromBot).toEqual(ApplyOutcome.skipped({ reason: "bot_reaction" }));
      expect(custom).toEqual(ApplyOutcome.skipped({ reason: "custom_emoji" }));
      expect(reactions).toEqual([
        {
          id: copyId("U2"),
          emoji: "👍",
          anchor: null,
          createdAt: new Date((BASE_SECONDS + 60) * 1000),
          actor: { externalUserId: "U2", sourcePeerId: SLACK_PEER_ID },
        },
      ]);
      expect(echoes, "Slack reactions never echo back out").toBe(0);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("skips Slack reactions on call cards and call summaries", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* setup;

      const cardTs = tsAt(1);
      const summaryTs = tsAt(2);

      yield* db.connectObject.create({
        data: {
          connectionId: CONNECTION_ID,
          originPeerId: HOST_PEER_ID,
          kind: "call",
          originRowId: "slack-apply-call",
          replicas: {
            create: [
              { peerId: HOST_PEER_ID, state: "live" },
              { peerId: SLACK_PEER_ID, chatMessageId: cardTs, state: "live" },
            ],
          },
        },
      });
      yield* db.connectObject.create({
        data: {
          connectionId: CONNECTION_ID,
          originPeerId: HOST_PEER_ID,
          kind: "callSummary",
          originRowId: "slack-apply-call:summary",
          replicas: {
            create: [
              { peerId: HOST_PEER_ID, state: "live" },
              { peerId: SLACK_PEER_ID, chatMessageId: summaryTs, state: "live" },
            ],
          },
        },
      });

      const react = (ts: string) =>
        deliver({
          eventId: `Ev-react-${ts}`,
          sourceRowId: ts,
          op: "update",
          event: {
            type: "reaction_added",
            user: AARON,
            reaction: "thumbsup",
            item: { type: "message", channel: CHANNEL_ID, ts },
          },
        });

      const onCard = yield* react(cardTs);
      const onSummary = yield* react(summaryTs);
      const userInfo = yield* slackCalls("userInfo");

      expect(onCard).toEqual(ApplyOutcome.skipped({ reason: "unsupported_kind" }));
      expect(onSummary).toEqual(ApplyOutcome.skipped({ reason: "unsupported_kind" }));
      expect(userInfo, "a skipped reaction never looks its author up").toEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("skips bot-authored, self-authored and other-channel messages", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* setup;

      const fromBot = yield* post({ ts: tsAt(0), text: "Deploy done", botId: "B9" });
      const fromSelf = yield* post({ ts: tsAt(1), text: "Echo", user: BOT_USER_ID });
      const elsewhere = yield* post({ ts: tsAt(2), text: "Hi", channel: "C999" });

      expect(fromBot).toEqual(ApplyOutcome.skipped({ reason: "bot_message" }));
      expect(fromSelf).toEqual(ApplyOutcome.skipped({ reason: "bot_message" }));
      expect(elsewhere).toEqual(ApplyOutcome.skipped({ reason: "other_channel" }));
      expect(yield* db.connectObject.count({ where: { originPeerId: SLACK_PEER_ID } })).toBe(0);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("dead-letters the message, not the circle's lane, when the bot token is gone", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* setup;
      yield* db.connectChatInstallationSecret.delete({
        where: { installationId: INSTALLATION_ID },
      });

      const error = yield* Effect.flip(post({ ts: tsAt(0), text: "Shipping on Thursday." }));

      expect(error).toEqual(new ConnectApplyRowTerminalError({ code: "slack_token_missing" }));
      expect(yield* db.connectObject.count({ where: { originPeerId: SLACK_PEER_ID } })).toBe(0);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("downloads a shared file and attaches it to the conversation", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* setup;

      const ts = tsAt(0);
      const outcome = yield* post({ ts, text: "The plan", files: ["F1"] });
      const { host } = yield* replicasFor(ts);
      const conversation = yield* db.teamMessageBoardPost.findUniqueOrThrow({
        where: { id: host.postId ?? "" },
        select: { content: true },
      });
      const upload = yield* db.fileUpload.findFirstOrThrow({
        where: { fileName: "plan.png" },
        select: {
          id: true,
          status: true,
          uploadLocation: true,
          locationId: true,
          memberId: true,
          fileSize: true,
        },
      });
      const downloads = yield* slackCalls("downloadPrivateFile");

      expect(outcome).toEqual(ApplyOutcome.delivered());
      expect(downloads).toHaveLength(1);
      expect(upload).toMatchObject({
        status: "Uploaded",
        uploadLocation: "Post",
        locationId: host.postId,
        memberId: BRUNO_MEMBER_ID,
        fileSize: 4,
      });
      expect(conversation.content.content).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            type: "image",
            attrs: expect.objectContaining({ id: upload.id }),
          }),
        ]),
      );
    }).pipe(Effect.provide(testLayer)),
  );
});

const knowDomain = Effect.flatMap(PrismaService, (db) =>
  db.connectChatInstallation.update({
    where: { id: INSTALLATION_ID },
    data: { externalWorkspaceDomain: SLACK_DOMAIN },
  }),
);

const permalink = (ts: string) =>
  `https://${SLACK_DOMAIN}.slack.com/archives/${CHANNEL_ID}/p${ts.replace(".", "")}`;

const standIn = (href: Option.Option<string>) =>
  noticeLine({
    sentence: "A Slack message Reintersect can't show.",
    action: "Open it in Slack.",
    href,
  });

const hostContent = (ts: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const { host } = yield* replicasFor(ts);
    const conversation = yield* Effect.transposeMapOption(Option.fromNullable(host.postId), (id) =>
      db.teamMessageBoardPost.findUniqueOrThrow({ where: { id }, select: { content: true } }),
    );
    const reply = yield* Effect.transposeMapOption(Option.fromNullable(host.commentId), (id) =>
      db.teamMessageBoardPostComment.findUniqueOrThrow({
        where: { id },
        select: { content: true },
      }),
    );

    return Option.getOrThrow(Option.orElse(conversation, () => reply)).content;
  });

interface ChangedOptions {
  readonly eventId: string;
  readonly ts: string;
  readonly message: { readonly [field: string]: unknown };
}

const change = ({ eventId, ts, message }: ChangedOptions) =>
  deliver({
    eventId,
    sourceRowId: ts,
    op: "update",
    event: {
      type: "message",
      subtype: "message_changed",
      channel: CHANNEL_ID,
      ts: tsAt(20),
      message: { ts, ...message },
    },
  });

const TOMBSTONE = {
  user: "USLACKBOT",
  subtype: "tombstone",
  text: "This message was deleted.",
};

describe("SlackOriginApplier readable messages", () => {
  it.effect("stands in for a message with nothing Reintersect can show, linked to Slack", () =>
    Effect.gen(function* () {
      yield* setup;
      yield* knowDomain;

      const blocksOnly = tsAt(0);
      const unfurlOnly = tsAt(1);
      const forwardOnly = tsAt(2);
      const base = { type: "message", channel: CHANNEL_ID, user: AARON, text: "" };

      const outcomes = yield* Effect.forEach(
        [
          {
            ...base,
            ts: blocksOnly,
            blocks: [{ type: "section", text: { type: "mrkdwn", text: "*Deploy finished*" } }],
          },
          {
            ...base,
            ts: unfurlOnly,
            attachments: [{ title: "Launch plan", title_link: "https://example.com/plan" }],
          },
          {
            ...base,
            ts: forwardOnly,
            attachments: [{ is_share: true, author_name: "Mara", text: "Shipping on Thursday." }],
          },
        ],
        (event) => deliver({ eventId: `Ev-${event.ts}`, event, sourceRowId: event.ts }),
      );

      expect(outcomes).toEqual(Array.replicate(ApplyOutcome.delivered(), 3));
      expect(yield* hostContent(blocksOnly)).toEqual(
        documentNode([standIn(Option.some(permalink(blocksOnly)))]),
      );
      expect(yield* hostContent(unfurlOnly)).toEqual(
        documentNode([standIn(Option.some(permalink(unfurlOnly)))]),
      );
      expect(yield* hostContent(forwardOnly)).toEqual(
        documentNode([standIn(Option.some(permalink(forwardOnly)))]),
      );
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("stands in without a link when the workspace's Slack address is unknown", () =>
    Effect.gen(function* () {
      yield* setup;

      const ts = tsAt(0);

      yield* post({ ts, text: "" });

      expect(yield* hostContent(ts)).toEqual(
        textDocument("A Slack message Reintersect can't show."),
      );
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("stands in for an edit that empties a message and steps aside for the next", () =>
    Effect.gen(function* () {
      yield* setup;
      yield* knowDomain;

      const ts = tsAt(0);

      yield* post({ ts, text: "Shipping on Thursday." });
      yield* change({
        eventId: "Ev-emptied",
        ts,
        message: { user: AARON, text: "", edited: { user: AARON, ts: tsAt(1) } },
      });

      expect(yield* hostContent(ts)).toEqual(documentNode([standIn(Option.some(permalink(ts)))]));

      yield* change({
        eventId: "Ev-refilled",
        ts,
        message: { user: AARON, text: "Shipping on Friday.", edited: { user: AARON, ts: tsAt(2) } },
      });

      expect(yield* hostContent(ts)).toEqual(textDocument("Shipping on Friday."));
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("names a file Slack will not hand over and keeps its line through an edit", () =>
    Effect.gen(function* () {
      const fileOverride = yield* FileOverride;

      yield* setup;
      yield* knowDomain;
      yield* Ref.set(fileOverride, { name: "roadmap.gdoc", isExternal: true });

      const ts = tsAt(0);
      const line = fileLine(
        "roadmap.gdoc is a file Reintersect can't copy. Open it in Slack.",
        Option.some(permalink(ts)),
      );

      yield* post({ ts, text: "The plan", files: ["F1"] });

      expect(yield* hostContent(ts)).toEqual(
        documentNode([paragraphNode([textNode("The plan")]), line]),
      );

      yield* change({
        eventId: "Ev-file-edit",
        ts,
        message: {
          user: AARON,
          text: "The plan, revised",
          subtype: "file_share",
          files: [{ id: "F1" }],
          edited: { user: AARON, ts: tsAt(1) },
        },
      });

      expect(yield* hostContent(ts)).toEqual(
        documentNode([paragraphNode([textNode("The plan, revised")]), line]),
      );
      expect(yield* slackCalls("downloadPrivateFile")).toEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps a copied file when the text beside it is edited", () =>
    Effect.gen(function* () {
      yield* setup;
      yield* knowDomain;

      const ts = tsAt(0);

      yield* post({ ts, text: "The plan", files: ["F1"] });

      const before = yield* hostContent(ts);

      yield* change({
        eventId: "Ev-upload-edit",
        ts,
        message: {
          user: AARON,
          text: "The plan, revised",
          subtype: "file_share",
          files: [{ id: "F1" }],
          edited: { user: AARON, ts: tsAt(1) },
        },
      });

      const after = yield* hostContent(ts);

      expect(Array.map(after.content ?? [], ({ type }) => type)).toEqual(["paragraph", "image"]);
      expect(Array.last(after.content ?? [])).toEqual(Array.last(before.content ?? []));
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps the replies of a thread parent that Slack replaced with a tombstone", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* setup;

      const parentTs = tsAt(0);
      const replyTs = tsAt(3);
      const laterTs = tsAt(6);

      yield* post({ ts: parentTs, text: "Shipping on Thursday." });
      yield* post({ ts: replyTs, text: "Thanks!", threadTs: parentTs });

      const before = yield* replicasFor(parentTs);
      const outcome = yield* change({ eventId: "Ev-tombstone", ts: parentTs, message: TOMBSTONE });
      const after = yield* replicasFor(parentTs);
      const later = yield* post({ ts: laterTs, text: "Still here.", threadTs: parentTs });
      const conversation = yield* db.teamMessageBoardPost.findUniqueOrThrow({
        where: { id: before.host.postId ?? "" },
        select: { title: true, content: true, comments: { select: { id: true } } },
      });
      const reply = yield* replicasFor(replyTs);
      const laterReply = yield* replicasFor(laterTs);

      expect(outcome).toEqual(ApplyOutcome.delivered());
      expect(after.object.retractedAt).toBeNull();
      expect(after.host.state).toBe("live");
      expect(conversation.title).toEqual(textDocument("Deleted by Acme"));
      expect(conversation.content).toEqual(textDocument("Deleted by Acme"));
      expect(later).toEqual(ApplyOutcome.delivered());
      expect(conversation.comments).toHaveLength(2);
      expect(Array.map(conversation.comments, ({ id }) => id)).toEqual(
        expect.arrayContaining([reply.host.commentId, laterReply.host.commentId]),
      );
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("removes the conversation when Slack reports the parent itself as deleted", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* setup;

      const parentTs = tsAt(0);

      yield* post({ ts: parentTs, text: "Shipping on Thursday." });
      yield* post({ ts: tsAt(3), text: "Thanks!", threadTs: parentTs });

      const before = yield* replicasFor(parentTs);
      const outcome = yield* deliver({
        eventId: "Ev-parent-delete",
        sourceRowId: parentTs,
        op: "delete",
        event: {
          type: "message",
          subtype: "message_deleted",
          channel: CHANNEL_ID,
          ts: tsAt(5),
          deleted_ts: parentTs,
          previous_message: { ts: parentTs, user: AARON, text: "Shipping on Thursday." },
        },
      });
      const after = yield* replicasFor(parentTs);
      const conversation = yield* db.teamMessageBoardPost.findUnique({
        where: { id: before.host.postId ?? "" },
      });

      expect(outcome).toEqual(ApplyOutcome.delivered());
      expect(after.object.retractedAt).not.toBeNull();
      expect(after.host.state).toBe("retracted");
      expect(conversation).toBeNull();
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("deletes a tombstoned parent that has no replies in Reintersect", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* setup;

      const parentTs = tsAt(0);

      yield* post({ ts: parentTs, text: "Shipping on Thursday." });

      const before = yield* replicasFor(parentTs);
      const outcome = yield* change({ eventId: "Ev-tombstone", ts: parentTs, message: TOMBSTONE });
      const after = yield* replicasFor(parentTs);
      const conversation = yield* db.teamMessageBoardPost.findUnique({
        where: { id: before.host.postId ?? "" },
      });

      expect(outcome).toEqual(ApplyOutcome.delivered());
      expect(after.object.retractedAt).not.toBeNull();
      expect(after.host.state).toBe("retracted");
      expect(conversation).toBeNull();
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("deletes a tombstoned chat message and leaves its replies as loose messages", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* setup;

      const parentTs = tsAt(0);
      const replyTs = tsAt(3);

      yield* post({ ts: parentTs, text: "Shipping on Thursday." });
      yield* post({ ts: replyTs, text: "Thanks!", threadTs: parentTs });

      const before = yield* replicasFor(parentTs);
      const reply = yield* replicasFor(replyTs);
      const threaded = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
        where: { id: reply.host.commentId ?? "" },
        select: { replyToMessageId: true },
      });
      const outcome = yield* change({ eventId: "Ev-tombstone", ts: parentTs, message: TOMBSTONE });
      const after = yield* replicasFor(parentTs);
      const parent = yield* db.teamMessageBoardPostComment.findUnique({
        where: { id: before.host.commentId ?? "" },
      });
      const loose = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
        where: { id: reply.host.commentId ?? "" },
        select: { content: true, replyToMessageId: true },
      });

      expect(threaded.replyToMessageId).toBe(before.host.commentId);
      expect(outcome).toEqual(ApplyOutcome.delivered());
      expect(after.object.retractedAt).not.toBeNull();
      expect(after.host.state).toBe("retracted");
      expect(parent).toBeNull();
      expect(loose).toEqual({ content: textDocument("Thanks!"), replyToMessageId: null });
    }).pipe(Effect.provide(chatTestLayer)),
  );
});

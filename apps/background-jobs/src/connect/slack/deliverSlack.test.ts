import type { ConnectDelivery, ConnectOp, Prisma } from "@reintersect/database/generatedClient";
import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import {
  ACTOR_IDENTITY_SELECT,
  PrismaService,
  PrismaTransactionClientService,
} from "@reintersect/database";
import {
  SlackApiError,
  type SlackError,
  SlackPlatformCause,
  SlackRateLimitedError,
  SlackRequestCause,
} from "@reintersect/effect/errors";
import { AgentEnvironmentEncryption, Slack } from "@reintersect/effect/services";
import { makeSlackStub, PosthogTest } from "@reintersect/effect/test";
import {
  actorIdentity,
  backendUrl,
  connectAvatarUrl,
  deriveAvatarKey,
} from "@reintersect/effect/utils";
import {
  documentNode,
  paragraphNode,
  textDocument,
  textNode,
} from "@reintersect/tiptap/isomorphic";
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
  Schema,
  TestClock,
} from "effect";
import { CircleTimelineWriter } from "#circleTimeline/writer";
import {
  connectBlockNode,
  renderConnectBlock,
  SLOT_TEXT,
  seedConnectBlock,
  seedConnectBlockApp,
} from "#connect/blocks/testFixtures";
import { createOriginUpload } from "#connect/copies/testFixtures";
import { SlackApplier } from "#connect/slack/deliverSlack";
import {
  CROSS_CIRCLE_SECRETS,
  crossCircleDocument,
  UNSHARED_QUOTE_TEXT,
} from "#connect/testFixtures";
import {
  ApplyOutcome,
  CONNECT_PARENT_NOT_SHARED_CODE,
  CONNECT_PARENT_PENDING_CODE,
  CONNECT_PARENT_UNAVAILABLE_CODE,
  ConnectApplyPeerTerminalError,
  ConnectApplyRetryableError,
  ConnectApplyRowTerminalError,
} from "#connect/types";

const NOW = Date.parse("2026-09-28T12:00:00.000Z");
const CONNECTION_ID = "deliver-slack-connection";
const HOST_PEER_ID = "deliver-slack-host";
const SLACK_PEER_ID = "deliver-slack-peer";
const HOST_TEAM_ID = "deliver-slack-team";
const PRIVATE_TEAM_ID = "deliver-slack-private-team";
const INSTALLATION_ID = "deliver-slack-installation";
const CHANNEL_ID = "C123";
const ECHO_TS = "1790000000.000777";

const minutesAgo = (minutes: number) => new Date(NOW - minutes * 60_000);

const slackTs = (index: number) => `1790000000.${String(index).padStart(6, "0")}`;

interface SlackCall {
  readonly method: string;
  readonly options: Readonly<Record<string, unknown>>;
}

class SlackCalls extends Context.Tag("test/deliverSlack/SlackCalls")<
  SlackCalls,
  Ref.Ref<ReadonlyArray<SlackCall>>
>() {}

class SlackFailure extends Context.Tag("test/deliverSlack/SlackFailure")<
  SlackFailure,
  Ref.Ref<Option.Option<SlackError>>
>() {}

const SlackStubLayer = Layer.effect(
  Slack,
  Effect.gen(function* () {
    const calls = yield* SlackCalls;
    const failure = yield* SlackFailure;

    const record = (method: string, options: Readonly<Record<string, unknown>>) =>
      Ref.getAndSet(failure, Option.none()).pipe(
        Effect.tap(() => Ref.update(calls, Array.append({ method, options }))),
        Effect.flatMap(
          Option.match({
            onNone: () => Effect.map(Ref.get(calls), Array.length),
            onSome: Effect.fail,
          }),
        ),
      );

    return Slack.make({
      ...makeSlackStub(),
      postBotMessage: (options) =>
        record("postBotMessage", { ...options }).pipe(
          Effect.map((count) => ({ ts: slackTs(count), channel: options.channelId })),
        ),
      updateMessage: (options) =>
        record("updateMessage", { ...options }).pipe(Effect.as({ ts: options.ts })),
      deleteMessage: (options) => record("deleteMessage", { ...options }).pipe(Effect.asVoid),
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
      Layer.effect(SlackFailure, Ref.make(Option.none<SlackError>())),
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

  const bruno = yield* db.member.findUniqueOrThrow({
    where: { id: BRUNO_MEMBER_ID },
    select: { userId: true },
  });

  yield* db.user.update({ where: { id: bruno.userId }, data: { image: "avatars/bruno.png" } });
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
});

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

const createSourcePost = (text: string, content: JSONContent = textDocument(text)) =>
  Effect.gen(function* () {
    const writer = yield* CircleTimelineWriter;

    return yield* inTransaction((tx) =>
      writer.createConversation({
        tx,
        teamId: HOST_TEAM_ID,
        authorActorId: BRUNO_MEMBER_ID,
        title: textDocument("Launch plan"),
        content,
        createdAt: minutesAgo(30),
      }),
    );
  });

interface SourceReplyOptions {
  readonly postId: string;
  readonly text: string;
  readonly authorActorId?: string;
  readonly repliesToId?: string;
  readonly internal?: boolean;
}

const appendSourceReply = ({
  text,
  authorActorId = BRUNO_MEMBER_ID,
  ...options
}: SourceReplyOptions) =>
  Effect.gen(function* () {
    const writer = yield* CircleTimelineWriter;

    return yield* inTransaction((tx) =>
      writer.appendReply({
        tx,
        authorActorId,
        content: textDocument(text),
        createdAt: minutesAgo(10),
        ...options,
      }),
    );
  });

const deliveryFor = (sourceRowId: string, op: ConnectOp) =>
  Effect.flatMap(PrismaService, (db) =>
    db.connectDelivery.findFirstOrThrow({
      where: { sourceRowId, op, targetPeerId: SLACK_PEER_ID },
      orderBy: { id: "desc" },
    }),
  );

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

const deliver = (sourceRowId: string, op: ConnectOp) =>
  Effect.flatMap(deliveryFor(sourceRowId, op), apply);

const slackCalls = Effect.flatMap(SlackCalls, Ref.get);

const failNext = (error: SlackError) =>
  Effect.flatMap(SlackFailure, (failure) => Ref.set(failure, Option.some(error)));

const replicaFor = (originRowId: string, peerId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const object = yield* db.connectObject.findUniqueOrThrow({
      where: { originPeerId_originRowId: { originPeerId: HOST_PEER_ID, originRowId } },
      select: { id: true, retractedAt: true, rootObjectId: true, parentObjectId: true },
    });
    const replica = yield* db.connectReplica.findUniqueOrThrow({
      where: { objectId_peerId: { objectId: object.id, peerId } },
    });

    return { object, replica };
  });

const platformError = (code: string) =>
  new SlackApiError({ operation: "chatPostMessage", cause: new SlackPlatformCause({ code }) });

const requestFailure = new SlackApiError({
  operation: "chatPostMessage",
  cause: new SlackRequestCause({ message: "socket hang up" }),
});

const MarkedCall = Schema.Struct({
  blocks: Schema.Tuple([Schema.Struct({ block_id: Schema.String })], Schema.Unknown),
});

const firstBlockId = ({ options }: SlackCall) =>
  Schema.decodeUnknownSync(MarkedCall)(options).blocks[0].block_id;

const markerFor = (sourceRowId: string) =>
  Effect.map(deliveryFor(sourceRowId, "insert"), ({ id }) => `rei_mirror_${id}`);

interface EchoOptions {
  readonly eventId: string;
  readonly ts: string;
  readonly blocks: unknown;
  readonly threadTs?: string;
  readonly channel?: string;
}

const storeEcho = ({ eventId, ts, blocks, threadTs, channel = CHANNEL_ID }: EchoOptions) =>
  Effect.flatMap(PrismaService, (db) =>
    db.connectChatEvent.create({
      data: {
        provider: "slack",
        id: eventId,
        installationId: INSTALLATION_ID,
        payload: {
          type: "event_callback",
          team_id: "T123",
          api_app_id: "A123",
          event_id: eventId,
          event_time: NOW / 1000,
          event: {
            type: "message",
            subtype: "bot_message",
            channel,
            ts,
            bot_id: "B123",
            app_id: "A123",
            text: "Mirrored message",
            blocks,
            ...(threadTs === undefined ? {} : { thread_ts: threadTs }),
          },
        },
      },
    }),
  );

const mirroredEvents = Effect.map(
  Effect.flatMap(PosthogTest, (posthog) => posthog.getCapturedEvents),
  Array.filter(({ event }) => event === "connect_conversation_mirrored"),
);

describe("SlackApplier", () => {
  it.effect("posts a new conversation as its author and records the replicas", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      yield* setup;

      const source = yield* createSourcePost("Shipping on Thursday.");
      const delivery = yield* deliveryFor(source.postId, "insert");
      const outcome = yield* apply(delivery);
      const calls = yield* slackCalls;
      const origin = yield* replicaFor(source.postId, HOST_PEER_ID);
      const target = yield* replicaFor(source.postId, SLACK_PEER_ID);
      const author = yield* db.actor.findUniqueOrThrow({
        where: { id: BRUNO_MEMBER_ID },
        select: ACTOR_IDENTITY_SELECT,
      });
      const events = (yield* posthog.getCapturedEvents).filter(
        ({ event }) => event === "connect_conversation_mirrored",
      );
      const posted = Option.getOrThrow(Array.head(calls));

      expect(outcome).toEqual(ApplyOutcome.delivered());
      expect(calls).toHaveLength(1);
      expect(posted).toMatchObject({
        method: "postBotMessage",
        options: {
          channelId: CHANNEL_ID,
          username: actorIdentity(author).name,
          iconUrl: connectAvatarUrl({
            backendUrl,
            actorId: BRUNO_MEMBER_ID,
            key: deriveAvatarKey({ nonce: "nonce", actorId: BRUNO_MEMBER_ID }),
          }),
          threadTs: undefined,
          unfurl: false,
        },
      });
      expect(posted.options.text).toContain("Shipping on Thursday.");
      expect(posted.options.blocks).toEqual(
        expect.arrayContaining([expect.objectContaining({ type: "rich_text" })]),
      );
      expect(JSON.stringify(posted.options.blocks)).not.toContain(
        "Some of this only renders in Reintersect",
      );
      expect(firstBlockId(posted)).toBe(`rei_mirror_${delivery.id}`);
      expect(origin.replica).toMatchObject({ postId: source.postId, state: "live" });
      expect(target.replica).toMatchObject({
        chatMessageId: slackTs(1),
        chatAnchorId: slackTs(1),
        state: "live",
        contentHash: expect.any(String),
      });
      expect(Array.map(events, ({ properties }) => properties)).toMatchObject([
        { target_connection_id: CONNECTION_ID, direction: "outbound", peer_kind: "slack" },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("threads every reply under the anchor and never sends one to the channel", () =>
    Effect.gen(function* () {
      yield* setup;

      const source = yield* createSourcePost("Plan");

      yield* deliver(source.postId, "insert");

      const first = yield* appendSourceReply({ postId: source.postId, text: "First" });
      const firstOutcome = yield* deliver(first.commentId, "insert");
      const nested = yield* appendSourceReply({
        postId: source.postId,
        text: "Nested",
        repliesToId: first.commentId,
      });
      const nestedOutcome = yield* deliver(nested.commentId, "insert");
      const calls = yield* slackCalls;
      const nestedReplica = yield* replicaFor(nested.commentId, SLACK_PEER_ID);
      const firstReplica = yield* replicaFor(first.commentId, SLACK_PEER_ID);
      const postReplica = yield* replicaFor(source.postId, SLACK_PEER_ID);

      expect(firstOutcome).toEqual(ApplyOutcome.delivered());
      expect(nestedOutcome).toEqual(ApplyOutcome.delivered());
      expect(Array.map(calls, ({ options }) => options.threadTs)).toEqual([
        undefined,
        slackTs(1),
        slackTs(1),
      ]);
      expect(calls[2]?.options.text).toContain("Replying to");
      expect(Array.map(calls, firstBlockId)).toEqual(
        yield* Effect.forEach([source.postId, first.commentId, nested.commentId], markerFor),
      );
      expect(nestedReplica.object).toMatchObject({
        rootObjectId: postReplica.object.id,
        parentObjectId: firstReplica.object.id,
      });
      expect(nestedReplica.replica).toMatchObject({
        chatMessageId: slackTs(3),
        chatAnchorId: slackTs(1),
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("links the conversation from the first reply under a Slack message", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const writer = yield* CircleTimelineWriter;

      yield* setup;

      const anchorTs = slackTs(50);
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
          originRowId: anchorTs,
          kind: "post",
        },
      });
      const copy = yield* inTransaction((tx) =>
        writer.createConversation({
          tx,
          teamId: HOST_TEAM_ID,
          authorActorId: aaron.id,
          title: textDocument("Shipping on Thursday."),
          content: textDocument("Shipping on Thursday."),
          createdAt: minutesAgo(20),
        }),
      );

      yield* db.connectReplica.createMany({
        data: [
          {
            objectId: object.id,
            peerId: SLACK_PEER_ID,
            chatMessageId: anchorTs,
            chatAnchorId: anchorTs,
          },
          { objectId: object.id, peerId: HOST_PEER_ID, postId: copy.postId },
        ],
      });

      const reply = yield* appendSourceReply({ postId: copy.postId, text: "On it." });
      const outcome = yield* deliver(reply.commentId, "insert");
      const posted = Option.getOrThrow(Array.last(yield* slackCalls));

      expect(outcome).toEqual(ApplyOutcome.delivered());
      expect(posted.options).toMatchObject({ threadTs: anchorTs });
      expect(JSON.stringify(posted.options.blocks)).not.toContain(
        "Some of this only renders in Reintersect",
      );
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps conversations from outside the connected circle out of Slack", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const writer = yield* CircleTimelineWriter;

      yield* setup;
      yield* db.team.create({
        data: {
          id: PRIVATE_TEAM_ID,
          name: "Secret board",
          emoji: "🔒",
          slug: PRIVATE_TEAM_ID,
          orgId: REINTERSECT_ORG_ID,
          head: { create: { createdAt: new Date() } },
        },
      });

      const secret = yield* inTransaction((tx) =>
        writer.createConversation({
          tx,
          teamId: PRIVATE_TEAM_ID,
          authorActorId: BRUNO_MEMBER_ID,
          title: textDocument("Acquisition shortlist"),
          content: textDocument("The acquisition price is 40M"),
          createdAt: minutesAgo(40),
        }),
      );
      const shared = yield* createSourcePost("Plan");

      yield* deliver(shared.postId, "insert");

      const source = yield* createSourcePost(
        "Compare",
        crossCircleDocument({
          privatePostId: secret.postId,
          privateTeamId: PRIVATE_TEAM_ID,
          sharedPostId: shared.postId,
        }),
      );
      const outcome = yield* deliver(source.postId, "insert");
      const posted = Option.getOrThrow(Array.last(yield* slackCalls));
      const rendered = JSON.stringify(posted.options);

      expect(outcome).toEqual(ApplyOutcome.delivered());
      expect(rendered).not.toMatch(CROSS_CIRCLE_SECRETS);
      expect(rendered).toContain("a conversation");
      expect(rendered).toContain("a circle");
      expect(rendered).toContain(UNSHARED_QUOTE_TEXT);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps files pasted from outside the connected circle out of Slack cards", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const writer = yield* CircleTimelineWriter;

      yield* setup;
      yield* db.team.create({
        data: {
          id: PRIVATE_TEAM_ID,
          name: "Secret board",
          emoji: "🔒",
          slug: PRIVATE_TEAM_ID,
          orgId: REINTERSECT_ORG_ID,
          head: { create: { createdAt: new Date() } },
        },
      });

      const pastedFile = { type: "file", attrs: { id: "secretfile" } };
      const ownImage = { type: "image", attrs: { id: "ownimage", src: "ownimage" } };
      const secret = yield* inTransaction((tx) =>
        writer.createConversation({
          tx,
          teamId: PRIVATE_TEAM_ID,
          authorActorId: BRUNO_MEMBER_ID,
          title: textDocument("Acquisition shortlist"),
          content: documentNode([pastedFile]),
          createdAt: minutesAgo(40),
        }),
      );

      yield* createOriginUpload({
        id: "secretfile",
        kind: "file",
        location: { uploadLocation: "Post", locationId: secret.postId },
      });

      const source = yield* createSourcePost(
        "Terms",
        documentNode([paragraphNode([textNode("Terms attached")]), pastedFile, ownImage]),
      );

      yield* createOriginUpload({
        id: "ownimage",
        kind: "image",
        location: { uploadLocation: "Post", locationId: source.postId },
      });

      const outcome = yield* deliver(source.postId, "insert");
      const rendered = JSON.stringify(Option.getOrThrow(Array.last(yield* slackCalls)).options);

      expect(outcome).toEqual(ApplyOutcome.delivered());
      expect(rendered).not.toContain("plan.pdf");
      expect(rendered).not.toContain("secretfile");
      expect(rendered).toContain("diagram.png");
      expect(rendered).toContain("ownimage");
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("names only decisions gathered for the connection in Slack", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* setup;

      const shared = yield* createSourcePost("Plan");

      yield* deliver(shared.postId, "insert");

      const decide = (id: string, title: string, crossable: boolean) =>
        db.teamMessageBoardPostDecisionRun
          .create({ data: { id: `${id}-run`, postId: shared.postId, status: "published" } })
          .pipe(
            Effect.zipRight(
              db.teamMessageBoardPostDecision.create({
                data: {
                  id,
                  postId: shared.postId,
                  sourceRunId: `${id}-run`,
                  titleText: title,
                  summaryText: "Summary",
                  document: textDocument("Summary"),
                  crossable,
                },
              }),
            ),
          );
      const decisionReference = (id: string, title: string): JSONContent => ({
        type: "externalReference",
        attrs: {
          provider: "reintersect",
          identifier: `decision:${id}`,
          url: `https://app.reintersect.com/circles/launch/conversation/${shared.postId}#decision-${id}`,
          title,
        },
      });

      yield* decide("decision-crossable", "Ship the digest on Thursday", true);
      yield* decide("decision-local", "Acquire Northwind", false);

      const source = yield* createSourcePost(
        "Decisions",
        documentNode([
          paragraphNode([
            decisionReference("decision-crossable", "Decision"),
            textNode(" and "),
            decisionReference("decision-local", "Acquire Northwind"),
          ]),
        ]),
      );
      const outcome = yield* deliver(source.postId, "insert");
      const rendered = JSON.stringify(Option.getOrThrow(Array.last(yield* slackCalls)).options);
      expect(outcome).toEqual(ApplyOutcome.delivered());
      expect(rendered).toContain("Ship the digest on Thursday");
      expect(rendered).not.toContain("Acquire Northwind");
      expect(rendered).not.toContain("decision-local");
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps internal replies out of Slack", () =>
    Effect.gen(function* () {
      yield* setup;

      const source = yield* createSourcePost("Plan");

      yield* deliver(source.postId, "insert");

      const internal = yield* appendSourceReply({
        postId: source.postId,
        text: "Members only",
        internal: true,
      });
      const outcome = yield* deliver(internal.commentId, "insert");

      expect(outcome).toEqual(ApplyOutcome.skipped({ reason: "internal" }));
      expect(yield* slackCalls).toHaveLength(1);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("updates the Slack message once per content change", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* setup;

      const source = yield* createSourcePost("Thursday");

      yield* deliver(source.postId, "insert");
      yield* db.teamMessageBoardPost.update({
        where: { id: source.postId },
        data: { content: textDocument("Friday"), editedAt: minutesAgo(1) },
      });

      const edit = yield* deliveryFor(source.postId, "update");
      const first = yield* apply(edit);
      const second = yield* apply(edit);
      const calls = yield* slackCalls;

      expect(first).toEqual(ApplyOutcome.delivered());
      expect(second).toEqual(ApplyOutcome.skipped({ reason: "unchanged" }));
      expect(calls).toHaveLength(2);
      expect(calls[1]).toMatchObject({
        method: "updateMessage",
        options: { channelId: CHANNEL_ID, ts: slackTs(1) },
      });
      expect(calls[1]?.options.text).toContain("Friday");
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("posts an integration block as its summary with a link to the conversation", () =>
    Effect.gen(function* () {
      yield* setup;

      const app = yield* seedConnectBlockApp(REINTERSECT_ORG_ID);
      const blockId = "deliver-slack-block";
      const source = yield* createSourcePost(
        "Vote",
        documentNode([
          paragraphNode([textNode("Vote by Thursday")]),
          connectBlockNode(app, blockId),
        ]),
      );

      yield* seedConnectBlock({
        app,
        id: blockId,
        teamId: HOST_TEAM_ID,
        postId: source.postId,
        summary: "Ship web? Two of three voted.",
      });
      yield* deliver(source.postId, "insert");

      const posted = Option.getOrThrow(Array.last(yield* slackCalls));
      const blocks = JSON.stringify(posted.options.blocks);

      expect(blocks).toContain("Ship web? Two of three voted.");
      expect(blocks).toContain(`/c/${source.postId}|Go or no go`);
      expect(blocks).not.toContain(blockId);
      expect(blocks).not.toContain(SLOT_TEXT);
      expect(posted.options.text).toContain("Go or no go: Ship web? Two of three voted.");
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("updates the Slack message when its block shows a new summary", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* setup;

      const app = yield* seedConnectBlockApp(REINTERSECT_ORG_ID);
      const blockId = "deliver-slack-block";
      const source = yield* createSourcePost(
        "Vote",
        documentNode([connectBlockNode(app, blockId)]),
      );

      yield* seedConnectBlock({
        app,
        id: blockId,
        teamId: HOST_TEAM_ID,
        postId: source.postId,
        summary: "Ship web? Two of three voted.",
      });
      yield* deliver(source.postId, "insert");
      yield* renderConnectBlock({ id: blockId, summary: "Ship web? Approved." });

      const refresh = yield* db.connectDelivery.create({
        data: {
          connectionId: CONNECTION_ID,
          sourcePeerId: HOST_PEER_ID,
          targetPeerId: SLACK_PEER_ID,
          objectKind: "post",
          op: "update",
          sourceRowId: source.postId,
          sourceRootId: source.postId,
        },
      });
      const outcome = yield* apply(refresh);
      const updated = Option.getOrThrow(Array.last(yield* slackCalls));

      expect(outcome).toEqual(ApplyOutcome.delivered());
      expect(updated).toMatchObject({
        method: "updateMessage",
        options: { channelId: CHANNEL_ID, ts: slackTs(1) },
      });
      expect(JSON.stringify(updated.options.blocks)).toContain("Ship web? Approved.");
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("deletes a conversation and the replies mirrored under it", () =>
    Effect.gen(function* () {
      const writer = yield* CircleTimelineWriter;

      yield* setup;

      const source = yield* createSourcePost("Plan");

      yield* deliver(source.postId, "insert");

      const reply = yield* appendSourceReply({ postId: source.postId, text: "First" });

      yield* deliver(reply.commentId, "insert");
      yield* inTransaction((tx) => writer.deleteConversation({ tx, postId: source.postId }));

      const outcome = yield* deliver(source.postId, "delete");
      const calls = yield* slackCalls;
      const post = yield* replicaFor(source.postId, SLACK_PEER_ID);
      const replyMirror = yield* replicaFor(reply.commentId, SLACK_PEER_ID);

      expect(outcome).toEqual(ApplyOutcome.delivered());
      expect(
        Array.filterMap(calls, ({ method, options }) =>
          method === "deleteMessage" ? Option.some(options.ts) : Option.none(),
        ),
      ).toEqual([slackTs(2), slackTs(1)]);
      expect(post.object.retractedAt).toEqual(new Date(NOW));
      expect(post.replica.state).toBe("retracted");
      expect(replyMirror.replica.state).toBe("retracted");
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("maps Slack failures onto lane outcomes", () =>
    Effect.gen(function* () {
      yield* setup;

      const limited = yield* createSourcePost("Rate limited");

      yield* failNext(
        new SlackRateLimitedError({ operation: "chatPostMessage", retryAfterMs: 30_000 }),
      );

      const rateLimited = yield* Effect.flip(deliver(limited.postId, "insert"));
      const missing = yield* createSourcePost("Channel gone");

      yield* failNext(platformError("channel_not_found"));

      const peerTerminal = yield* Effect.flip(deliver(missing.postId, "insert"));
      const long = yield* createSourcePost("Locked down");

      yield* failNext(platformError("restricted_action"));

      const rowTerminal = yield* Effect.flip(deliver(long.postId, "insert"));

      expect(rateLimited).toMatchObject({
        _tag: "ConnectApplyRateLimitedError",
        retryAfterMs: 30_000,
      });
      expect(peerTerminal).toMatchObject({
        _tag: "ConnectApplyPeerTerminalError",
        code: "channel_not_found",
      });
      expect(rowTerminal).toMatchObject({
        _tag: "ConnectApplyRowTerminalError",
        code: "restricted_action",
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("skips a reply under an internal reply", () =>
    Effect.gen(function* () {
      yield* setup;

      const source = yield* createSourcePost("Plan");

      yield* deliver(source.postId, "insert");

      const internal = yield* appendSourceReply({
        postId: source.postId,
        text: "Members only",
        internal: true,
      });
      const answer = yield* appendSourceReply({
        postId: source.postId,
        text: "Shipping on Friday.",
        repliesToId: internal.commentId,
      });
      const outcome = yield* deliver(answer.commentId, "insert");

      expect(outcome).toEqual(ApplyOutcome.skipped({ reason: CONNECT_PARENT_NOT_SHARED_CODE }));
      expect(yield* slackCalls).toHaveLength(1);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("skips a reply under an agent reply instead of threading it under the root", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* setup;

      const source = yield* createSourcePost("Plan");

      yield* deliver(source.postId, "insert");

      const agent = yield* db.actor.create({
        data: { kind: "agent", displayName: "Reintersect" },
        select: { id: true },
      });
      const agentReply = yield* appendSourceReply({
        postId: source.postId,
        text: "Here is the summary.",
        authorActorId: agent.id,
      });
      const agentOutcome = yield* deliver(agentReply.commentId, "insert");
      const answer = yield* appendSourceReply({
        postId: source.postId,
        text: "Thanks, that helps.",
        repliesToId: agentReply.commentId,
      });
      const outcome = yield* deliver(answer.commentId, "insert");
      const calls = yield* slackCalls;

      expect(agentOutcome).toEqual(ApplyOutcome.skipped({ reason: "local_author" }));
      expect(outcome).toEqual(ApplyOutcome.skipped({ reason: CONNECT_PARENT_NOT_SHARED_CODE }));
      expect(calls).toHaveLength(1);
      expect(JSON.stringify(calls)).not.toContain("Replying to");
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("holds replies while their conversation is still being posted", () =>
    Effect.gen(function* () {
      yield* setup;

      const source = yield* createSourcePost("Plan");

      yield* failNext(requestFailure);
      yield* Effect.flip(deliver(source.postId, "insert"));

      const reply = yield* appendSourceReply({ postId: source.postId, text: "First" });
      const held = yield* Effect.flip(deliver(reply.commentId, "insert"));
      const root = yield* replicaFor(source.postId, SLACK_PEER_ID);

      expect(held).toEqual(new ConnectApplyRetryableError({ code: CONNECT_PARENT_PENDING_CODE }));
      expect(root.replica).toMatchObject({ chatMessageId: null, state: "live" });
      expect(yield* slackCalls).toHaveLength(1);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("threads replies under a conversation retried after its delivery died", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* setup;

      const source = yield* createSourcePost("Plan");
      const rootDelivery = yield* deliveryFor(source.postId, "insert");

      yield* failNext(platformError("restricted_action"));
      yield* Effect.flip(apply(rootDelivery));
      yield* db.connectDelivery.update({
        where: { id: rootDelivery.id },
        data: { state: "dead", lastErrorCode: "restricted_action" },
      });

      const reply = yield* appendSourceReply({ postId: source.postId, text: "First" });
      const replyDelivery = yield* deliveryFor(reply.commentId, "insert");
      const dead = yield* Effect.flip(apply(replyDelivery));

      yield* db.connectDelivery.updateMany({
        where: { id: { in: [rootDelivery.id, replyDelivery.id] } },
        data: { state: "pending", attempts: 0, attemptStartedAt: null, lastErrorCode: null },
      });

      const rootOutcome = yield* apply(rootDelivery);
      const replyOutcome = yield* apply(replyDelivery);
      const calls = yield* slackCalls;
      const root = yield* replicaFor(source.postId, SLACK_PEER_ID);

      expect(dead).toEqual(
        new ConnectApplyRowTerminalError({ code: CONNECT_PARENT_UNAVAILABLE_CODE }),
      );
      expect(rootOutcome).toEqual(ApplyOutcome.delivered());
      expect(replyOutcome).toEqual(ApplyOutcome.delivered());
      expect(root.replica).toMatchObject({ chatMessageId: slackTs(2), state: "live" });
      expect(Array.map(calls, ({ options }) => options.threadTs)).toEqual([
        undefined,
        undefined,
        slackTs(2),
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("fails the whole Slack lane, not the row, when its bot token is gone", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* setup;
      yield* db.connectChatInstallationSecret.delete({
        where: { installationId: INSTALLATION_ID },
      });

      const source = yield* createSourcePost("Plan");
      const error = yield* Effect.flip(deliver(source.postId, "insert"));

      expect(error).toEqual(new ConnectApplyPeerTerminalError({ code: "slack_token_missing" }));
      expect(yield* slackCalls).toEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("dead-letters a delivery whose connection lost its secret", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* setup;

      const source = yield* createSourcePost("Plan");

      yield* db.teamConnectionSecret.delete({ where: { connectionId: CONNECTION_ID } });

      const error = yield* Effect.flip(deliver(source.postId, "insert"));

      expect(error).toEqual(
        new ConnectApplyRowTerminalError({ code: "connection_secret_missing" }),
      );
      expect(yield* slackCalls).toEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("records the object and both replicas before calling Slack", () =>
    Effect.gen(function* () {
      yield* setup;

      const source = yield* createSourcePost("Plan");

      yield* failNext(
        new SlackRateLimitedError({ operation: "chatPostMessage", retryAfterMs: 1000 }),
      );

      const failure = yield* Effect.flip(deliver(source.postId, "insert"));
      const origin = yield* replicaFor(source.postId, HOST_PEER_ID);
      const target = yield* replicaFor(source.postId, SLACK_PEER_ID);

      expect(failure).toMatchObject({ _tag: "ConnectApplyRateLimitedError" });
      expect(yield* slackCalls).toHaveLength(1);
      expect(origin.object).toMatchObject({ retractedAt: null, rootObjectId: null });
      expect(origin.replica).toMatchObject({ postId: source.postId, state: "live" });
      expect(target.replica).toMatchObject({
        chatMessageId: null,
        chatAnchorId: null,
        state: "live",
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("adopts the stored echo instead of posting a conversation twice", () =>
    Effect.gen(function* () {
      yield* setup;

      const source = yield* createSourcePost("Postmortem notes will follow tomorrow.");
      const delivery = yield* deliveryFor(source.postId, "insert");

      yield* failNext(requestFailure);

      const interrupted = yield* Effect.flip(apply(delivery));
      const [attempt] = yield* slackCalls;

      yield* storeEcho({ eventId: "Ev0ECHO", ts: ECHO_TS, blocks: attempt?.options.blocks });

      const retried = yield* apply({ ...delivery, attempts: 1, attemptStartedAt: minutesAgo(6) });
      const again = yield* apply(delivery);
      const target = yield* replicaFor(source.postId, SLACK_PEER_ID);

      expect(interrupted).toMatchObject({
        _tag: "ConnectApplyRetryableError",
        code: "request_failed",
      });
      expect(retried).toEqual(ApplyOutcome.delivered());
      expect(again).toEqual(ApplyOutcome.skipped({ reason: "already_applied" }));
      expect(yield* slackCalls).toHaveLength(1);
      expect(target.replica).toMatchObject({
        chatMessageId: ECHO_TS,
        chatAnchorId: ECHO_TS,
        state: "live",
      });
      expect(yield* mirroredEvents).toHaveLength(1);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("adopts a reply echo under its thread anchor", () =>
    Effect.gen(function* () {
      yield* setup;

      const source = yield* createSourcePost("Plan");

      yield* deliver(source.postId, "insert");

      const reply = yield* appendSourceReply({
        postId: source.postId,
        text: "Postmortem notes will follow tomorrow.",
      });
      const delivery = yield* deliveryFor(reply.commentId, "insert");

      yield* failNext(requestFailure);
      yield* Effect.flip(apply(delivery));

      const [, attempt] = yield* slackCalls;

      yield* storeEcho({
        eventId: "Ev0REPLYECHO",
        ts: ECHO_TS,
        threadTs: slackTs(1),
        blocks: attempt?.options.blocks,
      });

      const retried = yield* apply({ ...delivery, attempts: 1, attemptStartedAt: minutesAgo(6) });
      const target = yield* replicaFor(reply.commentId, SLACK_PEER_ID);

      expect(attempt?.options.threadTs).toBe(slackTs(1));
      expect(retried).toEqual(ApplyOutcome.delivered());
      expect(yield* slackCalls).toHaveLength(2);
      expect(target.replica).toMatchObject({ chatMessageId: ECHO_TS, chatAnchorId: slackTs(1) });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("posts once more when no echo of the earlier attempt was stored", () =>
    Effect.gen(function* () {
      yield* setup;

      const source = yield* createSourcePost("Plan");
      const delivery = yield* deliveryFor(source.postId, "insert");

      yield* failNext(requestFailure);
      yield* Effect.flip(apply(delivery));

      const [attempt] = yield* slackCalls;

      yield* storeEcho({
        eventId: "Ev0ELSEWHERE",
        ts: ECHO_TS,
        channel: "C999",
        blocks: attempt?.options.blocks,
      });
      yield* storeEcho({
        eventId: "Ev0OTHERDELIVERY",
        ts: "1790000000.000778",
        blocks: [{ type: "rich_text", block_id: "rei_mirror_999999" }],
      });

      const reposted = yield* apply({ ...delivery, attempts: 1, attemptStartedAt: minutesAgo(6) });
      const again = yield* apply(delivery);
      const calls = yield* slackCalls;
      const target = yield* replicaFor(source.postId, SLACK_PEER_ID);

      expect(reposted).toEqual(ApplyOutcome.delivered());
      expect(again).toEqual(ApplyOutcome.skipped({ reason: "already_applied" }));
      expect(calls).toHaveLength(2);
      expect(Array.map(calls, firstBlockId)).toEqual([
        `rei_mirror_${delivery.id}`,
        `rei_mirror_${delivery.id}`,
      ]);
      expect(target.replica).toMatchObject({ chatMessageId: slackTs(2), chatAnchorId: slackTs(2) });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("names authors with their workspace once two Reintersect workspaces share", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* setup;
      yield* db.teamConnectionPeer.create({
        data: {
          connectionId: CONNECTION_ID,
          kind: "reintersect",
          role: "peer",
          status: "active",
          displayName: "Sandbox",
        },
      });

      const source = yield* createSourcePost("Shipping on Thursday.");

      yield* deliver(source.postId, "insert");

      const author = yield* db.actor.findUniqueOrThrow({
        where: { id: BRUNO_MEMBER_ID },
        select: ACTOR_IDENTITY_SELECT,
      });
      const host = yield* db.organization.findUniqueOrThrow({ where: { id: REINTERSECT_ORG_ID } });
      const posted = Option.getOrThrow(Array.head(yield* slackCalls));

      expect(posted.options.username).toBe(`${actorIdentity(author).name} · ${host.name}`);
    }).pipe(Effect.provide(testLayer)),
  );
});

const LINEAR_URL = "https://linear.app/acme/issue/PLT-482/lease-renewal-drops-under-load";

const linearBlock: JSONContent = {
  type: "referenceBlock",
  attrs: {
    provider: "linear",
    identifier: "PLT-482",
    url: LINEAR_URL,
    title: "Lease renewal drops under load",
  },
};

const conversationBlock = (postId: string): JSONContent => ({
  type: "referenceBlock",
  attrs: {
    provider: "reintersect",
    identifier: `post:${postId}`,
    url: `https://app.reintersect.com/circles/${HOST_TEAM_ID}/conversation/${postId}`,
    title: "Launch plan",
  },
});

const connectedSince = (joinedAt: Date) =>
  Effect.flatMap(PrismaService, (db) =>
    db.teamConnectionPeer.update({ where: { id: SLACK_PEER_ID }, data: { joinedAt } }),
  );

const referencedAfterDecision = (crossable: boolean) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    yield* setup;

    const shared = yield* createSourcePost("Shipping on Thursday.");

    yield* deliver(shared.postId, "insert");
    yield* db.teamMessageBoardPostDecisionRun.create({
      data: { id: "referenced-run", postId: shared.postId, status: "published" },
    });
    yield* db.teamMessageBoardPostDecision.create({
      data: {
        id: "referenced-decision",
        postId: shared.postId,
        sourceRunId: "referenced-run",
        titleText: "Ship on Thursday",
        summaryText: "The beta cohort is ready.",
        document: textDocument("The beta cohort is ready."),
        crossable,
      },
    });
    yield* db.teamMessageBoardPost.update({
      where: { id: shared.postId },
      data: { currentDecisionId: "referenced-decision" },
    });

    const source = yield* createSourcePost(
      "Follow-up",
      documentNode([paragraphNode([textNode("Following up")]), conversationBlock(shared.postId)]),
    );

    yield* deliver(source.postId, "insert");

    return JSON.stringify(Option.getOrThrow(Array.last(yield* slackCalls)).options.blocks);
  });

describe("SlackApplier stand-ins", () => {
  it.effect("posts one line that links back when Slack refuses a message, once per content", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* setup;

      const source = yield* createSourcePost("Far too long for Slack");

      yield* failNext(platformError("msg_too_long"));

      const outcome = yield* deliver(source.postId, "insert");
      const posted = yield* slackCalls;
      const target = yield* replicaFor(source.postId, SLACK_PEER_ID);

      yield* db.teamMessageBoardPost.update({
        where: { id: source.postId },
        data: { content: textDocument("Still far too long"), editedAt: minutesAgo(1) },
      });
      yield* failNext(platformError("msg_too_long"));

      const edit = yield* deliveryFor(source.postId, "update");
      const edited = yield* apply(edit);
      const again = yield* apply(edit);
      const calls = yield* slackCalls;
      const standIns = Array.filterMap(calls, ({ options }, index) =>
        Option.liftPredicate(options, () => index % 2 === 1),
      );

      expect(outcome).toEqual(ApplyOutcome.delivered());
      expect(target.replica).toMatchObject({ chatMessageId: slackTs(2), state: "live" });
      expect(posted).toHaveLength(2);
      expect(edited).toEqual(ApplyOutcome.delivered());
      expect(again).toEqual(ApplyOutcome.skipped({ reason: "unchanged" }));
      expect(Array.map(calls, ({ method }) => method)).toEqual([
        "postBotMessage",
        "postBotMessage",
        "updateMessage",
        "updateMessage",
      ]);
      expect(Array.map(standIns, ({ text }) => text)).toEqual([
        expect.stringContaining("A message that only shows in Reintersect."),
        expect.stringContaining("A message that only shows in Reintersect."),
      ]);
      expect(JSON.stringify(standIns)).toContain(`/c/${source.postId}?from=slack_card`);
      expect(JSON.stringify(standIns)).not.toContain("far too long");
    }).pipe(Effect.provide(testLayer)),
  );
});

describe("SlackApplier cards", () => {
  it.effect(
    "posts a reference card with glyph tiles and its plain form when Slack refuses them",
    () =>
      Effect.gen(function* () {
        yield* setup;

        const source = yield* createSourcePost(
          "See the issue",
          documentNode([paragraphNode([textNode("See the issue")]), linearBlock]),
        );

        yield* failNext(platformError("invalid_blocks"));

        const outcome = yield* deliver(source.postId, "insert");
        const calls = yield* slackCalls;
        const target = yield* replicaFor(source.postId, SLACK_PEER_ID);
        const [full, safe] = Array.map(calls, ({ options }) => JSON.stringify(options.blocks));

        expect(outcome).toEqual(ApplyOutcome.delivered());
        expect(Array.map(calls, ({ method }) => method)).toEqual([
          "postBotMessage",
          "postBotMessage",
        ]);
        expect(full).toContain("/slack/linear.png");
        expect(full).toContain("Linear issue · PLT-482");
        expect(safe).not.toContain("/slack/");
        expect(safe).toContain("Linear issue · PLT-482");
        expect(safe).toContain(`<${LINEAR_URL}|Lease renewal drops under load>`);
        expect(target.replica).toMatchObject({ chatMessageId: slackTs(2), state: "live" });
      }).pipe(Effect.provide(testLayer)),
  );

  it.effect("links a conversation the channel holds to its Slack message", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* setup;
      yield* db.connectChatInstallation.update({
        where: { id: INSTALLATION_ID },
        data: { externalWorkspaceDomain: "acme" },
      });

      const shared = yield* createSourcePost("Shipping on Thursday.");

      yield* deliver(shared.postId, "insert");

      const source = yield* createSourcePost(
        "Follow-up",
        documentNode([paragraphNode([textNode("Following up")]), conversationBlock(shared.postId)]),
      );

      yield* deliver(source.postId, "insert");

      const posted = Option.getOrThrow(Array.last(yield* slackCalls));
      const blocks = JSON.stringify(posted.options.blocks);

      expect(blocks).toContain(
        `<https://acme.slack.com/archives/${CHANNEL_ID}/p${slackTs(1).replace(".", "")}|Launch plan>`,
      );
      expect(blocks).toContain("/slack/conversation.png");
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("names and links a conversation written since the connection it never received", () =>
    Effect.gen(function* () {
      yield* setup;
      yield* connectedSince(minutesAgo(60));

      const earlier = yield* createSourcePost("Board prep");
      const source = yield* createSourcePost(
        "Follow-up",
        documentNode([
          paragraphNode([textNode("Following up")]),
          conversationBlock(earlier.postId),
        ]),
      );

      yield* deliver(source.postId, "insert");

      const posted = Option.getOrThrow(Array.last(yield* slackCalls));
      const blocks = JSON.stringify(posted.options.blocks);

      expect(blocks).toContain(`/c/${earlier.postId}?from=slack_card|Launch plan>`);
      expect(blocks).toContain("/slack/conversation.png");
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("names a conversation the channel never received neutrally", () =>
    Effect.gen(function* () {
      yield* setup;
      yield* connectedSince(new Date(NOW));

      const hidden = yield* createSourcePost("Board prep");
      const source = yield* createSourcePost(
        "Follow-up",
        documentNode([paragraphNode([textNode("Following up")]), conversationBlock(hidden.postId)]),
      );

      yield* deliver(source.postId, "insert");

      const posted = Option.getOrThrow(Array.last(yield* slackCalls));
      const blocks = JSON.stringify(posted.options.blocks);

      expect(blocks).toContain("a conversation");
      expect(blocks).not.toContain(hidden.postId);
      expect(blocks).not.toContain("/slack/conversation.png");
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("marks a referenced conversation as settled when its Decision may cross", () =>
    Effect.gen(function* () {
      expect(yield* referencedAfterDecision(true)).toContain("Conversation · Settled ");
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps a Decision that stays home off a referenced conversation's card", () =>
    Effect.gen(function* () {
      const blocks = yield* referencedAfterDecision(false);

      expect(blocks).toContain("/slack/conversation.png");
      expect(blocks).not.toContain("Settled");
    }).pipe(Effect.provide(testLayer)),
  );
});

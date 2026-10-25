import type { CallSummary } from "@reintersect/calls";
import type { ConnectOp, Prisma } from "@reintersect/database/generatedClient";
import { describe, expect, it } from "@effect/vitest";
import { CALL_SUMMARY_REINTERSECT_OWNER, CALL_SUMMARY_SCHEMA_VERSION } from "@reintersect/calls";
import {
  ACTOR_IDENTITY_SELECT,
  PrismaService,
  PrismaTransactionClientService,
} from "@reintersect/database";
import { AgentEnvironmentEncryption, DiscordConnect, Slack } from "@reintersect/effect/services";
import { makeSlackStub, PosthogTest } from "@reintersect/effect/test";
import { actorIdentity } from "@reintersect/effect/utils";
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
import { callSummaryOriginRowId } from "#connect/calls/ids";
import { retireOpenCallCards, retireOriginCallCards } from "#connect/calls/retireCards";
import { renderCallSummarySlackBlocks } from "#connect/calls/slackSummary";
import { SlackApplier } from "#connect/slack/deliverSlack";
import { ApplyOutcome } from "#connect/types";

const NOW = Date.parse("2026-09-28T12:00:00.000Z");
const CONNECTION_ID = "slack-call-connection";
const HOST_PEER_ID = "slack-call-host";
const SLACK_PEER_ID = "slack-call-peer";
const HOST_TEAM_ID = "slack-call-team";
const INSTALLATION_ID = "slack-call-installation";
const CHANNEL_ID = "C123";
const CALL_ID = "slack-call";

const minutesAgo = (minutes: number) => new Date(NOW - minutes * 60_000);

const slackTs = (index: number) => `1790000000.${String(index).padStart(6, "0")}`;

const SUMMARY: CallSummary = {
  schemaVersion: CALL_SUMMARY_SCHEMA_VERSION,
  headline: "Pricing ships on Thursday",
  overview: { text: "Both teams agreed the pricing page ships on Thursday.", cites: ["s1"] },
  purposes: ["decide"],
  counterpart: null,
  nextSteps: [{ text: "Send the final copy.", owner: "m1", due: "2026-10-02", cites: ["s1"] }],
  topics: [
    {
      title: "Ship date",
      purpose: "decide",
      items: [{ _tag: "agreement", text: "The page ships on Thursday.", cites: ["s1"] }],
    },
  ],
};

interface SlackCall {
  readonly method: "postBotMessage" | "updateMessage" | "deleteMessage";
  readonly options: Readonly<Record<string, unknown>>;
}

class SlackCalls extends Context.Tag("test/slackCalls/SlackCalls")<
  SlackCalls,
  Ref.Ref<ReadonlyArray<SlackCall>>
>() {}

const record = (method: SlackCall["method"], options: object) =>
  Effect.flatMap(SlackCalls, (calls) =>
    Ref.updateAndGet(calls, Array.append({ method, options: { ...options } })),
  );

const SlackStubLayer = Layer.effect(
  Slack,
  Effect.gen(function* () {
    const calls = yield* SlackCalls;

    const recorded = (method: SlackCall["method"], options: object) =>
      record(method, options).pipe(Effect.provideService(SlackCalls, calls));

    return Slack.make({
      ...makeSlackStub(),
      postBotMessage: (options) =>
        recorded("postBotMessage", options).pipe(
          Effect.map((all) => ({
            ts: slackTs(Array.filter(all, ({ method }) => method === "postBotMessage").length),
            channel: options.channelId,
          })),
        ),
      updateMessage: (options) => Effect.as(recorded("updateMessage", options), { ts: options.ts }),
      deleteMessage: (options) => Effect.asVoid(recorded("deleteMessage", options)),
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
  Layer.provideMerge(Layer.mergeAll(SlackStubLayer, EncryptionLayer, DiscordConnect.Default)),
  Layer.provideMerge(CircleTimelineWriter.DefaultWithoutDependencies),
  Layer.provideMerge(Layer.effect(SlackCalls, Ref.make<ReadonlyArray<SlackCall>>([]))),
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

const createSourcePost = Effect.gen(function* () {
  const db = yield* PrismaService;
  const writer = yield* CircleTimelineWriter;

  return yield* db.$transaction(
    Effect.serviceOptional(PrismaTransactionClientService).pipe(
      Effect.orDie,
      Effect.flatMap((tx) =>
        writer.createConversation({
          tx,
          teamId: HOST_TEAM_ID,
          authorActorId: BRUNO_MEMBER_ID,
          title: textDocument("Launch plan"),
          content: textDocument("Pricing page"),
          createdAt: minutesAgo(60),
        }),
      ),
    ),
  );
});

const createCall = (postId: string, data: Partial<Prisma.CallUncheckedCreateInput> = {}) =>
  Effect.flatMap(PrismaService, (db) =>
    db.call.create({
      data: {
        id: CALL_ID,
        organizationId: REINTERSECT_ORG_ID,
        teamId: HOST_TEAM_ID,
        postId,
        createdById: BRUNO_MEMBER_ID,
        status: "scheduled",
        title: "Pricing sync",
        shareToken: "slack-call-share",
        roomName: "call_slack-call",
        participants: {
          create: [
            {
              kind: "member",
              identity: `member:${BRUNO_MEMBER_ID}`,
              memberId: BRUNO_MEMBER_ID,
              firstJoinedAt: minutesAgo(45),
            },
            {
              kind: "guest",
              identity: "guest:dana",
              guestName: "Dana",
              firstJoinedAt: minutesAgo(44),
            },
          ],
        },
        ...data,
      },
    }),
  );

const apply = (sourceRowId: string, op: ConnectOp) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;
    const applier = yield* SlackApplier;

    const delivery = yield* db.connectDelivery.findFirstOrThrow({
      where: { sourceRowId, op, targetPeerId: SLACK_PEER_ID, state: "pending" },
      orderBy: { id: "asc" },
    });
    const sourcePeer = yield* db.teamConnectionPeer.findUniqueOrThrow({
      where: { id: delivery.sourcePeerId },
    });
    const targetPeer = yield* db.teamConnectionPeer.findUniqueOrThrow({
      where: { id: delivery.targetPeerId },
    });
    const outcome = yield* applier.apply({ delivery, sourcePeer, targetPeer });

    yield* db.connectDelivery.update({ where: { id: delivery.id }, data: { state: "delivered" } });

    return { delivery, outcome };
  });

const slackCalls = Effect.flatMap(SlackCalls, Ref.get);

const lastCall = Effect.map(slackCalls, (calls) => Option.getOrThrow(Array.last(calls)));

const blockTexts = (call: SlackCall) => JSON.stringify(call.options.blocks);

const replicaOf = (originRowId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.connectReplica.findFirst({
      where: { peerId: SLACK_PEER_ID, object: { originRowId } },
      select: { chatMessageId: true, chatAnchorId: true, state: true, contentHash: true },
    }),
  );

const sharedConversation = Effect.gen(function* () {
  yield* setup;

  const source = yield* createSourcePost;

  expect((yield* apply(source.postId, "insert")).outcome).toEqual(ApplyOutcome.delivered());

  return source;
});

const startCall = Effect.flatMap(PrismaService, (db) =>
  db.call.update({ where: { id: CALL_ID }, data: { status: "live", startedAt: minutesAgo(45) } }),
);

describe("applyCallToSlack", () => {
  it.effect("holds an unstarted call back and posts the card once it is live", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      const source = yield* sharedConversation;

      yield* createCall(source.postId);

      const unstarted = yield* apply(CALL_ID, "insert");

      yield* startCall;

      const live = yield* apply(CALL_ID, "update");
      const card = yield* lastCall;
      const mirrored = Array.filter(
        yield* posthog.getCapturedEvents,
        ({ event }) => event === "connect_call_mirrored",
      );

      expect(unstarted.outcome).toEqual(ApplyOutcome.skipped({ reason: "not_postable" }));
      expect(live.outcome).toEqual(ApplyOutcome.delivered());
      expect(card.method).toBe("postBotMessage");
      expect(card.options).toMatchObject({
        channelId: CHANNEL_ID,
        threadTs: slackTs(1),
        text: "Call: Pricing sync · Live now",
        unfurl: false,
        blocks: [
          {
            type: "header",
            block_id: `rei_mirror_${live.delivery.id}`,
            text: { type: "plain_text", text: "Call" },
          },
          { type: "section", text: { type: "mrkdwn", text: "*Pricing sync*\nLive now" } },
          { type: "section" },
        ],
      });
      expect(card.options.username).toBeUndefined();
      expect(card.options.iconUrl).toBeUndefined();
      expect(blockTexts(card)).toContain("/call/slack-call-share|Join the call>");
      expect(blockTexts(card)).toContain(`#call-${CALL_ID}|View in full>`);
      expect(yield* replicaOf(CALL_ID)).toMatchObject({
        chatMessageId: slackTs(2),
        chatAnchorId: slackTs(1),
        state: "live",
      });
      expect(Array.map(mirrored, ({ properties }) => properties)).toMatchObject([
        { target_connection_id: CONNECTION_ID, peer_kind: "slack", call_status: "live" },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("names an untitled call after its conversation, once, under the Call header", () =>
    Effect.gen(function* () {
      const source = yield* sharedConversation;

      yield* createCall(source.postId, { title: null, status: "live", startedAt: minutesAgo(45) });

      const live = yield* apply(CALL_ID, "insert");
      const card = yield* lastCall;

      expect(live.outcome).toEqual(ApplyOutcome.delivered());
      expect(card.options).toMatchObject({
        text: "Call: Launch plan · Live now",
        blocks: [
          { type: "header", text: { type: "plain_text", text: "Call" } },
          { type: "section", text: { type: "mrkdwn", text: "*Launch plan*\nLive now" } },
          { type: "section" },
        ],
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("updates the card when the call ends and skips an unchanged re-render", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const source = yield* sharedConversation;

      yield* createCall(source.postId, { status: "live", startedAt: minutesAgo(45) });
      yield* apply(CALL_ID, "insert");
      yield* db.call.update({
        where: { id: CALL_ID },
        data: { status: "ended", endedAt: minutesAgo(3), durationSeconds: 42 * 60 },
      });

      const ended = yield* apply(CALL_ID, "update");
      const update = yield* lastCall;

      expect(ended.outcome).toEqual(ApplyOutcome.delivered());
      expect(update).toMatchObject({
        method: "updateMessage",
        options: { ts: slackTs(2), text: "Call: Pricing sync · Ended · 42 min · 2 people" },
      });
      expect(blockTexts(update)).not.toContain("Join the call");

      const applier = yield* SlackApplier;
      const peers = yield* db.teamConnectionPeer.findMany({
        where: { id: { in: [HOST_PEER_ID, SLACK_PEER_ID] } },
      });
      const again = yield* applier.apply({
        delivery: ended.delivery,
        sourcePeer: Option.getOrThrow(Array.findFirst(peers, ({ id }) => id === HOST_PEER_ID)),
        targetPeer: Option.getOrThrow(Array.findFirst(peers, ({ id }) => id === SLACK_PEER_ID)),
      });

      expect(again).toEqual(ApplyOutcome.skipped({ reason: "unchanged" }));
      expect(yield* slackCalls).toHaveLength(3);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("posts the summary under the conversation and removes it with the recap", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      const source = yield* sharedConversation;

      yield* createCall(source.postId, {
        status: "ended",
        startedAt: minutesAgo(45),
        endedAt: minutesAgo(3),
      });
      yield* apply(CALL_ID, "insert");
      yield* db.call.update({
        where: { id: CALL_ID },
        data: { processingStatus: "ready", summary: SUMMARY, summaryAt: minutesAgo(1) },
      });

      const posted = yield* apply(CALL_ID, "update");
      const message = yield* lastCall;
      const bruno = yield* db.actor.findUniqueOrThrow({
        where: { id: BRUNO_MEMBER_ID },
        select: ACTOR_IDENTITY_SELECT,
      });
      const summaries = Array.filter(
        yield* posthog.getCapturedEvents,
        ({ event }) => event === "connect_call_summary_mirrored",
      );

      expect(posted.delivery.objectKind).toBe("callSummary");
      expect(posted.outcome).toEqual(ApplyOutcome.delivered());
      expect(message).toMatchObject({
        method: "postBotMessage",
        options: { threadTs: slackTs(1), text: "Call summary: Pricing ships on Thursday" },
      });
      expect(blockTexts(message)).toContain("*Agreed*\\n• The page ships on Thursday.");
      expect(blockTexts(message)).toContain(
        `• Send the final copy. · ${actorIdentity(bruno).name} · due Oct 2`,
      );
      expect(blockTexts(message)).toContain("1 agreed · 1 next step · 1 topic");
      expect(blockTexts(message)).toContain(`/call/${CALL_ID}|View in full>`);
      expect(yield* replicaOf(callSummaryOriginRowId(CALL_ID))).toMatchObject({
        chatMessageId: slackTs(3),
        state: "live",
      });
      expect(summaries).toHaveLength(1);

      yield* db.call.update({
        where: { id: CALL_ID },
        data: { recapDeletedAt: minutesAgo(0) },
      });

      const removed = yield* apply(CALL_ID, "update");

      expect(removed.delivery.objectKind).toBe("callSummary");
      expect(removed.outcome).toEqual(ApplyOutcome.delivered());
      expect(yield* lastCall).toMatchObject({
        method: "deleteMessage",
        options: { ts: slackTs(3) },
      });
      expect(yield* replicaOf(callSummaryOriginRowId(CALL_ID))).toBeNull();
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps call backfill local and deletes the card with the call", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const source = yield* sharedConversation;

      yield* createCall(source.postId, { status: "live", startedAt: minutesAgo(45) });
      yield* apply(CALL_ID, "insert");
      yield* db.connectDelivery.create({
        data: {
          connectionId: CONNECTION_ID,
          sourcePeerId: HOST_PEER_ID,
          targetPeerId: SLACK_PEER_ID,
          objectKind: "call",
          op: "backfill",
          sourceRowId: CALL_ID,
          sourceRootId: source.postId,
        },
      });

      expect((yield* apply(CALL_ID, "backfill")).outcome).toEqual(
        ApplyOutcome.skipped({ reason: "backfill_stays_local" }),
      );

      yield* db.call.delete({ where: { id: CALL_ID } });

      expect((yield* apply(CALL_ID, "delete")).outcome).toEqual(ApplyOutcome.delivered());
      expect(yield* lastCall).toMatchObject({
        method: "deleteMessage",
        options: { ts: slackTs(2) },
      });
      expect(yield* replicaOf(CALL_ID)).toMatchObject({ state: "retracted" });
    }).pipe(Effect.provide(testLayer)),
  );
});

describe("retireOpenCallCards", () => {
  it.effect("drops the join link from open cards", () =>
    Effect.gen(function* () {
      const source = yield* sharedConversation;

      yield* createCall(source.postId, { status: "live", startedAt: minutesAgo(45) });
      yield* apply(CALL_ID, "insert");
      yield* retireOpenCallCards({ slackPeerId: SLACK_PEER_ID });

      const update = yield* lastCall;

      expect(update).toMatchObject({ method: "updateMessage", options: { ts: slackTs(2) } });
      expect(blockTexts(update)).not.toContain("Join the call");
      expect(blockTexts(update)).toContain("View in full");
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("retires only the cards of calls the disconnected origin peer started", () =>
    Effect.gen(function* () {
      const source = yield* sharedConversation;

      yield* createCall(source.postId, { status: "live", startedAt: minutesAgo(45) });
      yield* apply(CALL_ID, "insert");

      const posted = yield* lastCall;

      yield* retireOpenCallCards({ slackPeerId: SLACK_PEER_ID, originPeerId: "another-peer" });

      expect(yield* lastCall).toStrictEqual(posted);

      yield* retireOpenCallCards({ slackPeerId: SLACK_PEER_ID, originPeerId: HOST_PEER_ID });

      const update = yield* lastCall;

      expect(update).toMatchObject({ method: "updateMessage", options: { ts: slackTs(2) } });
      expect(blockTexts(update)).not.toContain("Join the call");
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("retires a leaving peer's cards in every Slack channel of the connection", () =>
    Effect.gen(function* () {
      const source = yield* sharedConversation;

      yield* createCall(source.postId, { status: "live", startedAt: minutesAgo(45) });
      yield* apply(CALL_ID, "insert");

      const posted = yield* lastCall;

      yield* retireOriginCallCards({ connectionId: CONNECTION_ID, originPeerId: "another-peer" });

      expect(yield* lastCall).toStrictEqual(posted);

      yield* retireOriginCallCards({ connectionId: CONNECTION_ID, originPeerId: HOST_PEER_ID });

      const update = yield* lastCall;

      expect(update).toMatchObject({ method: "updateMessage", options: { ts: slackTs(2) } });
      expect(blockTexts(update)).not.toContain("Join the call");
    }).pipe(Effect.provide(testLayer)),
  );
});

describe("renderCallSummarySlackBlocks", () => {
  it("keeps five agreements and eight next steps", () => {
    const rendering = renderCallSummarySlackBlocks({
      summary: {
        ...SUMMARY,
        nextSteps: Array.makeBy(10, (index) => ({
          text: `Step ${index}`,
          owner: null,
          due: null,
          cites: ["s1"],
        })),
        topics: [
          {
            title: "Ship date",
            purpose: "decide",
            items: Array.makeBy(7, (index) => ({
              _tag: "agreement" as const,
              text: `Agreement ${index}`,
              cites: ["s1"],
            })),
          },
        ],
      },
      ownerNames: { names: new Map(), probableRefs: new Set() },
      recapUrl: "https://share.example.com/recap",
    });
    const text = JSON.stringify(rendering.blocks);

    expect(text).toContain("Agreement 4");
    expect(text).not.toContain("Agreement 5");
    expect(text).toContain("Step 7");
    expect(text).not.toContain("Step 8");
    expect(text).toContain("7 agreed · 10 next steps · 1 topic");
  });

  it("names a next step owner heard only as a guessed voice as probably them", () => {
    const rendering = renderCallSummarySlackBlocks({
      summary: {
        ...SUMMARY,
        nextSteps: [
          { text: "Send the deck", owner: "m1", due: null, cites: ["s1"] },
          { text: "Book the room", owner: "m1", due: null, cites: ["s2"] },
        ],
      },
      ownerNames: { names: new Map([["m1", "Bruno"]]), probableRefs: new Set(["n0"]) },
      recapUrl: "https://share.example.com/recap",
    });
    const text = JSON.stringify(rendering.blocks);

    expect(text).toContain("• Send the deck · Bruno (probably)");
    expect(text).toContain("• Book the room · Bruno");
    expect(text).not.toContain("Book the room · Bruno (probably)");
  });

  it("names Reintersect as the owner of a step the call gave it", () => {
    const rendering = renderCallSummarySlackBlocks({
      summary: {
        ...SUMMARY,
        nextSteps: [
          { text: "Send the deck", owner: "m1", due: null, cites: ["s1"] },
          {
            text: "Draft the pricing sheet",
            owner: CALL_SUMMARY_REINTERSECT_OWNER,
            due: null,
            cites: ["s1"],
          },
        ],
      },
      ownerNames: { names: new Map([["m1", "Bruno"]]), probableRefs: new Set(["n1"]) },
      recapUrl: "https://share.example.com/recap",
    });
    const text = JSON.stringify(rendering.blocks);

    expect(text).toContain("• Send the deck · Bruno");
    expect(text).toContain("• Draft the pricing sheet · Reintersect");
    expect(text).not.toContain("Reintersect (probably)");
  });
});

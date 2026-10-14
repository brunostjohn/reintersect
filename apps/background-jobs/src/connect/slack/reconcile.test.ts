import type {
  SlackRecentMessage,
  SlackRecentMessages,
  SlackRecentMessagesOptions,
} from "@reintersect/effect/services";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Slack } from "@reintersect/effect/services";
import { makeSlackStub } from "@reintersect/effect/test";
import { Array, Duration, Effect, Layer, Option, Redacted, Ref, TestClock } from "effect";
import { adoptLandedEcho } from "#connect/slack/reconcile";
import {
  CONNECTION_ID,
  connectTestLayer,
  HOST_PEER_ID,
  insertDeliveries,
  SLACK_PEER_ID,
  seedConnection,
} from "#connect/testFixtures";
import {
  CONNECT_ECHO_UNCONFIRMED_CODE,
  CONNECT_LANE_LEASE,
  ConnectApplyRetryableError,
} from "#connect/types";

const NOW = Date.parse("2026-09-28T12:00:00.000Z");
const CHANNEL_ID = "C123";
const TOKEN = Redacted.make("xoxb-test");
const ECHO_TS = "1790000000.000777";
const THREAD_TS = "1790000000.000111";
const ATTEMPTED_AT = new Date(NOW - 4000);

type RecentMessagesAsk = Omit<SlackRecentMessagesOptions, "token">;

const slackAnswering = (
  answer: SlackRecentMessages,
  asks: Ref.Ref<ReadonlyArray<RecentMessagesAsk>>,
) =>
  Layer.succeed(
    Slack,
    Slack.make(
      makeSlackStub({
        recentMessages: ({ channelId, threadTs, since }: SlackRecentMessagesOptions) =>
          Ref.update(asks, Array.append({ channelId, threadTs, since })).pipe(Effect.as(answer)),
      }),
    ),
  );

const someoneElse: SlackRecentMessage = {
  ts: "1790000000.000500",
  threadTs: Option.none(),
  blockIds: ["rei_mirror_999999"],
};

const seedRetry = (attemptStartedAt: Date | null) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    yield* TestClock.setTime(NOW);
    yield* seedConnection;

    const [seeded] = yield* insertDeliveries(SLACK_PEER_ID, [
      { sourceRowId: "message-1", objectKind: "message", attempts: 1 },
    ]);
    const delivery = yield* Effect.fromNullable(seeded);
    const object = yield* db.connectObject.create({
      data: {
        connectionId: CONNECTION_ID,
        originPeerId: HOST_PEER_ID,
        originRowId: "message-1",
        kind: "message",
      },
    });
    const replica = yield* db.connectReplica.create({
      data: { objectId: object.id, peerId: SLACK_PEER_ID },
    });

    return {
      replicaId: replica.id,
      marker: `rei_mirror_${delivery.id}`,
      context: {
        delivery: { ...delivery, attemptStartedAt },
        token: TOKEN,
        channelId: CHANNEL_ID,
      },
    };
  });

const replicaRow = (id: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.connectReplica.findUniqueOrThrow({
      where: { id },
      select: { chatMessageId: true, chatAnchorId: true, state: true },
    }),
  );

describe("adoptLandedEcho", () => {
  it.effect("adopts the message Slack already holds instead of posting it again", () =>
    Effect.gen(function* () {
      const asks = yield* Ref.make<ReadonlyArray<RecentMessagesAsk>>([]);
      const { replicaId, marker, context } = yield* seedRetry(ATTEMPTED_AT);

      const landed = yield* adoptLandedEcho({
        context,
        replicaId,
        threadTs: Option.none(),
      }).pipe(
        Effect.provide(
          slackAnswering(
            {
              messages: [
                someoneElse,
                { ts: ECHO_TS, threadTs: Option.none(), blockIds: [marker, "body"] },
              ],
              hasMore: false,
            },
            asks,
          ),
        ),
      );

      expect(landed).toBe(true);
      expect(yield* replicaRow(replicaId)).toEqual({
        chatMessageId: ECHO_TS,
        chatAnchorId: ECHO_TS,
        state: "live",
      });
      expect(yield* Ref.get(asks)).toEqual([
        {
          channelId: CHANNEL_ID,
          threadTs: Option.none(),
          since: new Date(ATTEMPTED_AT.getTime() - Duration.toMillis(Duration.minutes(1))),
        },
      ]);
    }).pipe(Effect.provide(connectTestLayer)),
  );

  it.effect("looks inside the thread for a reply and anchors it to the thread", () =>
    Effect.gen(function* () {
      const asks = yield* Ref.make<ReadonlyArray<RecentMessagesAsk>>([]);
      const { replicaId, marker, context } = yield* seedRetry(ATTEMPTED_AT);

      const landed = yield* adoptLandedEcho({
        context,
        replicaId,
        threadTs: Option.some(THREAD_TS),
      }).pipe(
        Effect.provide(
          slackAnswering(
            {
              messages: [{ ts: ECHO_TS, threadTs: Option.some(THREAD_TS), blockIds: [marker] }],
              hasMore: false,
            },
            asks,
          ),
        ),
      );
      const [ask] = yield* Ref.get(asks);

      expect(landed).toBe(true);
      expect(ask?.threadTs).toEqual(Option.some(THREAD_TS));
      expect(yield* replicaRow(replicaId)).toMatchObject({
        chatMessageId: ECHO_TS,
        chatAnchorId: THREAD_TS,
      });
    }).pipe(Effect.provide(connectTestLayer)),
  );

  it.effect("says nothing landed when Slack shows the whole window without it", () =>
    Effect.gen(function* () {
      const asks = yield* Ref.make<ReadonlyArray<RecentMessagesAsk>>([]);
      const { replicaId, context } = yield* seedRetry(ATTEMPTED_AT);

      const landed = yield* adoptLandedEcho({
        context,
        replicaId,
        threadTs: Option.none(),
      }).pipe(Effect.provide(slackAnswering({ messages: [someoneElse], hasMore: false }, asks)));

      expect(landed).toBe(false);
      expect(yield* replicaRow(replicaId)).toMatchObject({ chatMessageId: null });
    }).pipe(Effect.provide(connectTestLayer)),
  );

  it.effect("refuses to post when Slack could only show part of the window", () =>
    Effect.gen(function* () {
      const asks = yield* Ref.make<ReadonlyArray<RecentMessagesAsk>>([]);
      const { replicaId, context } = yield* seedRetry(ATTEMPTED_AT);

      const error = yield* adoptLandedEcho({
        context,
        replicaId,
        threadTs: Option.none(),
      }).pipe(
        Effect.provide(slackAnswering({ messages: [someoneElse], hasMore: true }, asks)),
        Effect.flip,
      );

      expect(error).toEqual(
        new ConnectApplyRetryableError({ code: CONNECT_ECHO_UNCONFIRMED_CODE }),
      );
      expect(yield* replicaRow(replicaId)).toMatchObject({ chatMessageId: null });
    }).pipe(Effect.provide(connectTestLayer)),
  );

  it.effect("asks Slack nothing on a first attempt", () =>
    Effect.gen(function* () {
      const asks = yield* Ref.make<ReadonlyArray<RecentMessagesAsk>>([]);
      const { replicaId, context } = yield* seedRetry(null);

      const landed = yield* adoptLandedEcho({
        context,
        replicaId,
        threadTs: Option.none(),
      }).pipe(Effect.provide(slackAnswering({ messages: [], hasMore: false }, asks)));

      expect(landed).toBe(false);
      expect(yield* Ref.get(asks)).toEqual([]);
    }).pipe(Effect.provide(connectTestLayer)),
  );

  it.effect("leaves an attempt older than the lease to the stored echo", () =>
    Effect.gen(function* () {
      const asks = yield* Ref.make<ReadonlyArray<RecentMessagesAsk>>([]);
      const { replicaId, context } = yield* seedRetry(
        new Date(NOW - Duration.toMillis(CONNECT_LANE_LEASE)),
      );

      const landed = yield* adoptLandedEcho({
        context,
        replicaId,
        threadTs: Option.none(),
      }).pipe(Effect.provide(slackAnswering({ messages: [], hasMore: true }, asks)));

      expect(landed).toBe(false);
      expect(yield* Ref.get(asks)).toEqual([]);
    }).pipe(Effect.provide(connectTestLayer)),
  );
});

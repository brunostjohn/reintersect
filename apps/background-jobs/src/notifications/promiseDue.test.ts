import type { RedisClientService, S3Service, WebPush } from "@reintersect/effect/services";
import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { activitySubjectKey, getMessagePermalink } from "@reintersect/effect/schema";
import {
  AnalyticsTestLayer,
  RedisTestLayer,
  S3TestLayer,
  WebPushTest,
  WebPushTestLayer,
} from "@reintersect/effect/test";
import { appUrl } from "@reintersect/effect/utils";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { CircleChatFlag } from "@reintersect/zero/mutations";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, ConfigProvider, Duration, Effect, Layer, Schema, TestClock } from "effect";
import { parse } from "superjson";
import { DmExtrasActivitySourcesLive } from "#dmExtras/activitySources";
import { PROMISE_DUE_NOTIFICATION, PromiseDueNotification } from "#notifications/promiseDue";

const SAID_AT = new Date("2026-10-12T09:00:00.000Z");

const FRIDAY = new Date("2026-10-16T17:00:00.000Z");

const MESSAGE_ID = "dm-commitment";

const PROMISE_TEXT = "Send Bruno the venue shortlist";

const DUE_SUBJECT = "You said you'd do this by Friday, Oct 16";

const OVERDUE_SUBJECT = "You said you'd do this by Friday, Oct 16, and it's still open";

interface DuePayload {
  readonly promiseId: string;
  readonly overdue: boolean;
  readonly dueAt: number;
}

interface RunnableNotification {
  run: (
    payload: DuePayload,
    context: { actorId?: string },
  ) => Effect.Effect<unknown, unknown, PrismaService | RedisClientService | S3Service | WebPush>;
}

const notification = PromiseDueNotification as unknown as RunnableNotification;

const FlagOn = Layer.succeed(
  CircleChatFlag,
  CircleChatFlag.of({ isEnabled: () => Effect.succeed(true) }),
);

const PromiseDueTestLayer = Layer.mergeAll(
  DmExtrasActivitySourcesLive.pipe(Layer.provideMerge(createAllDbsLayer({ seed: true }))),
  AnalyticsTestLayer,
  RedisTestLayer,
  S3TestLayer,
  WebPushTestLayer,
  FlagOn,
);

const withSwitch = (value: "true" | "false") =>
  Effect.withConfigProvider(ConfigProvider.fromMap(new Map([["PROMISE_DUE_NEEDS_YOU", value]])));

const PushedSchema = Schema.Struct({
  data: Schema.Struct({
    memberId: Schema.String,
    subject: Schema.String,
    body: Schema.String,
    redirectUrl: Schema.String,
    data: Schema.Struct({
      promiseId: Schema.String,
      browserTag: Schema.String,
      browserRenotify: Schema.Boolean,
      activitySubjectKey: Schema.String,
    }),
  }),
});

const seedDuePromise = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.userWebPushSubscription.create({
    data: {
      userId: FABIA_USER_ID,
      endpoint: "https://push.example.test/fabia",
      keysAuth: "auth",
      keysP256dh: "p256dh",
    },
  });
  yield* db.memberChatMessage.create({
    data: {
      id: MESSAGE_ID,
      fromMemberId: FABIA_MEMBER_ID,
      toMemberId: BRUNO_MEMBER_ID,
      content: textDocument("I'll send you the venue shortlist by Friday"),
      createdAt: SAID_AT,
    },
  });
  const promise = yield* db.memberPromise.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      ownerMemberId: FABIA_MEMBER_ID,
      text: PROMISE_TEXT,
      dueAt: FRIDAY,
      source: "dm",
      sourceKey: `dm:${MESSAGE_ID}:0`,
      dmMessageId: MESSAGE_ID,
      pairMemberAId: BRUNO_MEMBER_ID,
      pairMemberBId: FABIA_MEMBER_ID,
      confidence: 0.92,
      extractorVersion: "test",
      counterparts: { create: [{ memberId: BRUNO_MEMBER_ID }] },
    },
    select: { id: true },
  });

  return promise.id;
});

const dueRows = Effect.flatMap(PrismaService, (db) =>
  db.notification.findMany({
    where: { notificationType: PROMISE_DUE_NOTIFICATION },
    orderBy: { subject: "asc" },
  }),
);

const itemFor = (promiseId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.activityItem.findMany({
      where: { subjectKey: activitySubjectKey("promise", promiseId) },
    }),
  );

const sourceLink = getMessagePermalink({
  origin: appUrl,
  personId: BRUNO_MEMBER_ID,
  messageId: MESSAGE_ID,
});

describe("PromiseDueNotification", () => {
  it.effect(
    "puts a promise coming due in the owner's Needs you with a push while the switch is on",
    () =>
      Effect.gen(function* () {
        const webPush = yield* WebPushTest;

        const promiseId = yield* seedDuePromise;
        const subjectKey = activitySubjectKey("promise", promiseId);

        yield* notification.run({ promiseId, overdue: false, dueAt: FRIDAY.getTime() }, {});

        const rows = yield* dueRows;

        expect(rows).toMatchObject([
          {
            memberId: FABIA_MEMBER_ID,
            subject: DUE_SUBJECT,
            body: PROMISE_TEXT,
            redirectUrl: sourceLink,
          },
        ]);
        expect(yield* itemFor(promiseId)).toMatchObject([
          {
            memberId: FABIA_MEMBER_ID,
            subjectKind: "promise",
            subjectId: promiseId,
            circleId: null,
            title: PROMISE_TEXT,
            titleByMachine: false,
            tier: "needsYou",
            reason: "promiseDue",
            primaryVerb: "markDone",
            state: "new",
            sourceKeys: [`promise:${promiseId}:due:${FRIDAY.getTime()}`],
          },
        ]);

        const sent = yield* webPush.getSentNotifications;

        expect(Array.map(sent, ({ subscription }) => subscription.endpoint)).toStrictEqual([
          "https://push.example.test/fabia",
        ]);
        expect(
          yield* Schema.decodeUnknown(PushedSchema)(parse(String(sent[0]?.payload))),
        ).toStrictEqual({
          data: {
            memberId: FABIA_MEMBER_ID,
            subject: DUE_SUBJECT,
            body: PROMISE_TEXT,
            redirectUrl: sourceLink,
            data: {
              promiseId,
              browserTag: subjectKey,
              browserRenotify: true,
              activitySubjectKey: subjectKey,
            },
          },
        });
      }).pipe(withSwitch("true"), Effect.provide(PromiseDueTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "raises the same item again when the promise goes overdue, with a second push",
    () =>
      Effect.gen(function* () {
        const webPush = yield* WebPushTest;

        const promiseId = yield* seedDuePromise;
        const due = { promiseId, dueAt: FRIDAY.getTime() };

        yield* notification.run({ ...due, overdue: false }, {});
        yield* TestClock.adjust(Duration.days(1));
        yield* notification.run({ ...due, overdue: true }, {});

        expect(Array.map(yield* dueRows, ({ subject }) => subject)).toStrictEqual([
          DUE_SUBJECT,
          OVERDUE_SUBJECT,
        ]);
        expect(yield* itemFor(promiseId)).toMatchObject([
          { tier: "needsYou", reason: "promiseOverdue", primaryVerb: "markDone", state: "new" },
        ]);
        expect(yield* webPush.getSentNotifications).toHaveLength(2);
      }).pipe(withSwitch("true"), Effect.provide(PromiseDueTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps it worth knowing with no push while the switch is off",
    () =>
      Effect.gen(function* () {
        const webPush = yield* WebPushTest;

        const promiseId = yield* seedDuePromise;

        yield* notification.run({ promiseId, overdue: false, dueAt: FRIDAY.getTime() }, {});

        expect(yield* dueRows).toMatchObject([
          { memberId: FABIA_MEMBER_ID, subject: DUE_SUBJECT, body: PROMISE_TEXT },
        ]);
        expect(yield* itemFor(promiseId)).toMatchObject([
          {
            memberId: FABIA_MEMBER_ID,
            title: PROMISE_TEXT,
            tier: "worthKnowing",
            reason: "promiseDue",
            primaryVerb: "markDone",
            state: "new",
          },
        ]);
        expect(yield* webPush.getSentNotifications).toStrictEqual([]);
      }).pipe(withSwitch("false"), Effect.provide(PromiseDueTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "sends nothing once the promise is closed or was moved to another date",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const webPush = yield* WebPushTest;

        const promiseId = yield* seedDuePromise;

        yield* notification.run({ promiseId, overdue: false, dueAt: FRIDAY.getTime() + 1 }, {});
        yield* db.memberPromise.update({ where: { id: promiseId }, data: { status: "done" } });
        yield* notification.run({ promiseId, overdue: false, dueAt: FRIDAY.getTime() }, {});

        expect(yield* dueRows).toStrictEqual([]);
        expect(yield* itemFor(promiseId)).toStrictEqual([]);
        expect(yield* webPush.getSentNotifications).toStrictEqual([]);
      }).pipe(withSwitch("true"), Effect.provide(PromiseDueTestLayer)),
    { timeout: 60_000 },
  );
});

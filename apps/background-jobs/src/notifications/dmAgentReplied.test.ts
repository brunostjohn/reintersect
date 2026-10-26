import type { RedisClientService, S3Service, WebPush } from "@reintersect/effect/services";
import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { BRUNO_MEMBER_ID, FABIA_MEMBER_ID, PrismaService } from "@reintersect/database";
import {
  getMessagePermalink,
  messageViewingRedisKey,
  NotificationDeliverySchema,
  NotificationKeys,
} from "@reintersect/effect/schema";
import { RedisClientService as RedisClient } from "@reintersect/effect/services/redis";
import {
  AnalyticsTestLayer,
  observeRedisPublications,
  RedisTestLayer,
  S3TestLayer,
  WebPushTest,
  WebPushTestLayer,
} from "@reintersect/effect/test";
import { appUrl } from "@reintersect/effect/utils";
import { CircleChatFlag } from "@reintersect/zero/mutations";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Clock, Effect, HashMap, Layer, Option, Schema } from "effect";
import { parse } from "superjson";
import { recordEphemeralActivity } from "#lib/notifications/activityEphemeral";
import { clearActivityForActs } from "#lib/notifications/activityWriter";
import { notificationKey } from "#lib/notifications/util";
import {
  DM_AGENT_REPLIED_NOTIFICATION,
  DmAgentRepliedNotification,
} from "#notifications/dmAgentReplied";

const ASKER_ID = "asker-1";

const PARTNER_ID = "partner-1";

const MESSAGE_ID = "agent-message-1";

const ANSWER = "The offsite is on the 14th.";

interface RunnableNotification {
  run: (
    payload: { messageId: string },
    context: { actorId?: string },
  ) => Effect.Effect<void, unknown, PrismaService | RedisClientService | S3Service | WebPush>;
}

const notification = DmAgentRepliedNotification as unknown as RunnableNotification;

const answerContent: JSONContent = {
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: ANSWER }] }],
};

interface AgentReplyRow {
  readonly content: JSONContent;
  readonly fromMemberId: string;
  readonly toMemberId: string;
  readonly toMember: { readonly user: { readonly firstName: string | null } };
}

const AGENT_REPLY: AgentReplyRow = {
  content: answerContent,
  fromMemberId: ASKER_ID,
  toMemberId: PARTNER_ID,
  toMember: { user: { firstName: "Fabia" } },
};

const makePrismaLayer = (reply: AgentReplyRow | null) =>
  Layer.succeed(PrismaService, {
    memberChatMessage: { findFirst: () => Effect.succeed(reply) },
    member: {
      findMany: () =>
        Effect.succeed([
          {
            id: ASKER_ID,
            organizationId: "organization-1",
            user: {
              id: "asker-user",
              userWebPushSubscriptions: [
                {
                  id: "subscription-1",
                  endpoint: "https://push.example.test/subscription-1",
                  keysAuth: "auth",
                  keysP256dh: "p256dh",
                },
              ],
            },
          },
        ]),
    },
  } as never);

const stubbedLayer = (reply: AgentReplyRow | null) =>
  Layer.mergeAll(
    AnalyticsTestLayer,
    makePrismaLayer(reply),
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
        messageViewingRedisKey(PARTNER_ID, ASKER_ID),
        now,
        `${memberId}:connection-1`,
      ),
  );
});

const runReply = observeRedisPublications({
  operation: notification.run({ messageId: MESSAGE_ID }, {}),
});

describe("DmAgentRepliedNotification delivery", () => {
  it.effect("tells the asker that Reintersect answered and links to the answer", () =>
    Effect.gen(function* () {
      const webPush = yield* WebPushTest;

      const { publications } = yield* runReply;

      expect(publications).toHaveLength(1);
      expect(publications[0]?.channel).toBe(notificationKey(ASKER_ID));

      const delivery = yield* Schema.decodeUnknown(NotificationDeliverySchema)(
        parse(publications[0]?.message ?? ""),
      );

      expect(delivery).toEqual(
        expect.objectContaining({
          id: MESSAGE_ID,
          memberId: ASKER_ID,
          subject: "Reintersect answered in your conversation with Fabia",
          body: ANSWER,
          redirectUrl: getMessagePermalink({
            origin: appUrl,
            personId: PARTNER_ID,
            messageId: MESSAGE_ID,
          }),
          deleteKeys: [],
          readKeys: [NotificationKeys.conversation(PARTNER_ID)],
          data: {
            ephemeral: true,
            messageId: MESSAGE_ID,
            partnerMemberId: PARTNER_ID,
            workflow: DM_AGENT_REPLIED_NOTIFICATION,
            tags: ["messages"],
          },
          notificationType: DM_AGENT_REPLIED_NOTIFICATION,
          tags: ["messages"],
        }),
      );
      expect(yield* webPush.getSentNotifications).toHaveLength(1);
    }).pipe(Effect.provide(stubbedLayer(AGENT_REPLY))),
  );

  it.effect("falls back to plain wording when the partner has no first name", () =>
    Effect.gen(function* () {
      const { publications } = yield* runReply;
      const delivery = yield* Schema.decodeUnknown(NotificationDeliverySchema)(
        parse(publications[0]?.message ?? ""),
      );

      expect(delivery.subject).toBe("Reintersect answered you");
    }).pipe(
      Effect.provide(stubbedLayer({ ...AGENT_REPLY, toMember: { user: { firstName: null } } })),
    ),
  );

  it.effect("stays quiet while the asker has that DM open", () =>
    Effect.gen(function* () {
      const webPush = yield* WebPushTest;

      yield* addViewingPresence(ASKER_ID);

      const { publications } = yield* runReply;

      expect(publications).toStrictEqual([]);
      expect(yield* webPush.getSentNotifications).toStrictEqual([]);
    }).pipe(Effect.provide(stubbedLayer(AGENT_REPLY))),
  );

  it.effect("still tells the asker when only the partner has the DM open", () =>
    Effect.gen(function* () {
      const webPush = yield* WebPushTest;

      yield* addViewingPresence(PARTNER_ID);

      const { publications } = yield* runReply;

      expect(publications).toStrictEqual([
        expect.objectContaining({ channel: notificationKey(ASKER_ID) }),
      ]);
      expect(yield* webPush.getSentNotifications).toHaveLength(1);
    }).pipe(Effect.provide(stubbedLayer(AGENT_REPLY))),
  );

  it.effect("sends nothing when the message isn't an agent reply any more", () =>
    Effect.gen(function* () {
      const webPush = yield* WebPushTest;

      const { publications } = yield* runReply;

      expect(publications).toStrictEqual([]);
      expect(yield* webPush.getSentNotifications).toStrictEqual([]);
    }).pipe(Effect.provide(stubbedLayer(null))),
  );
});

const FlagOn = Layer.succeed(
  CircleChatFlag,
  CircleChatFlag.of({ isEnabled: () => Effect.succeed(true) }),
);

const itemsFor = (memberId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.activityItem.findMany({ where: { memberId }, orderBy: { subjectKey: "asc" } }),
  );

describe("DmAgentRepliedNotification activity", () => {
  it.effect(
    "puts the answer in the asker's Needs you, leaves the partner alone and settles once the DM is opened",
    () =>
      Effect.gen(function* () {
        const policy = yield* recordEphemeralActivity({
          notificationType: DM_AGENT_REPLIED_NOTIFICATION,
          notification: {
            tags: ["messages"],
            deleteKeys: [],
            readKeys: [],
            subject: "Reintersect answered in your conversation with Fabia",
            body: ANSWER,
            data: {
              messageId: MESSAGE_ID,
              partnerMemberId: FABIA_MEMBER_ID,
              workflow: DM_AGENT_REPLIED_NOTIFICATION,
            },
          },
          memberIds: [BRUNO_MEMBER_ID],
          actorId: undefined,
        }).pipe(Effect.provide(FlagOn));

        expect(yield* itemsFor(BRUNO_MEMBER_ID)).toMatchObject([
          {
            subjectKey: `dm:${FABIA_MEMBER_ID}`,
            subjectKind: "dm",
            subjectId: FABIA_MEMBER_ID,
            tier: "needsYou",
            reason: "agentAnswered",
            reasonActorId: null,
            primaryVerb: "reply",
            target: MESSAGE_ID,
            state: "new",
            sourceKeys: [`agentAnswered:${FABIA_MEMBER_ID}`],
          },
        ]);
        expect(yield* itemsFor(FABIA_MEMBER_ID)).toStrictEqual([]);
        expect(HashMap.get(policy.needsYouSubjects, BRUNO_MEMBER_ID)).toStrictEqual(
          Option.some(`dm:${FABIA_MEMBER_ID}`),
        );

        yield* clearActivityForActs({
          refs: [{ memberId: BRUNO_MEMBER_ID, subjectKey: `dm:${FABIA_MEMBER_ID}` }],
          acts: ["open"],
        });

        expect((yield* itemsFor(BRUNO_MEMBER_ID))[0]).toMatchObject({
          state: "seen",
          hasOpenRequest: false,
        });
      }).pipe(Effect.provide(Layer.mergeAll(createAllDbsLayer({ seed: true }), RedisTestLayer))),
    { timeout: 60_000 },
  );
});

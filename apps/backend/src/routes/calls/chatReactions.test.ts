import type { SendLiveKitDataOptions } from "@reintersect/effect/services";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { CallChatReactionEmoji } from "@reintersect/effect/schema";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { Effect, Schema } from "effect";
import {
  CallsConfigProvider,
  callRoutesTestLayer,
  FABIA_AUTH,
  seedCall,
  seedGuest,
} from "./callTestFixtures";
import { reactAsGuest, reactAsMember } from "./chatReactions";

const relayed: SendLiveKitDataOptions[] = [];

const TestLayer = callRoutesTestLayer({
  liveKit: {
    sendData: (options: SendLiveKitDataOptions) => Effect.sync(() => relayed.push(options)),
  },
});

const emoji = (value: string) => Schema.decodeUnknownSync(CallChatReactionEmoji)(value);

const provideCalls = <A, E, R>(self: Effect.Effect<A, E, R>) =>
  self.pipe(Effect.withConfigProvider(CallsConfigProvider), Effect.provide(TestLayer));

const seedChat = Effect.fn("test.seedChat")(function* (options: {
  readonly presentMembers: number;
}) {
  const db = yield* PrismaService;

  const callId = createId();
  const call = yield* seedCall({
    callId,
    status: "live",
    startedAt: new Date(0),
    presentMemberCount: options.presentMembers,
  });
  const member = yield* db.callParticipant.create({
    data: {
      callId,
      kind: "member",
      identity: `member:${FABIA_MEMBER_ID}`,
      memberId: FABIA_MEMBER_ID,
      present: true,
    },
  });
  const message = yield* db.callChatMessage.create({
    data: { callId, participantId: member.id, body: JSON.stringify({ type: "doc" }) },
  });

  return { call, member, message };
});

describe("reactAsMember", () => {
  it.effect("adds, then removes, a reaction and relays each change", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      const { call, member, message } = yield* seedChat({ presentMembers: 1 });
      const options = {
        call,
        participant: member,
        auth: FABIA_AUTH,
        messageId: message.id,
        emoji: emoji("🎉"),
      };

      const added = yield* reactAsMember(options);
      const removed = yield* reactAsMember(options);

      expect(added).toStrictEqual([
        { emoji: "🎉", count: 1, identities: [`member:${FABIA_MEMBER_ID}`] },
      ]);
      expect(removed).toStrictEqual([]);
      expect(
        relayed.filter(({ room }) => room === call.roomName).map((sent) => sent.payload),
      ).toEqual([
        {
          messageId: message.id,
          identity: member.identity,
          emoji: "🎉",
          action: "added",
          customEmoji: [],
        },
        {
          messageId: message.id,
          identity: member.identity,
          emoji: "🎉",
          action: "removed",
          customEmoji: [],
        },
      ]);
      expect(yield* posthog.getCapturedEvents).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            event: "call_chat_reacted",
            properties: expect.objectContaining({
              call_id: call.id,
              participant_kind: "member",
              action: "removed",
              emoji_kind: "standard",
            }),
          }),
        ]),
      );
    }).pipe(provideCalls),
  );

  it.effect("refuses a message from another call and a call that isn't live", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const first = yield* seedChat({ presentMembers: 1 });
      const second = yield* seedChat({ presentMembers: 1 });
      const react = (messageId: string) =>
        reactAsMember({
          call: first.call,
          participant: first.member,
          auth: FABIA_AUTH,
          messageId,
          emoji: emoji("👍"),
        }).pipe(Effect.flip);

      const foreign = yield* react(second.message.id);

      yield* db.call.update({ where: { id: first.call.id }, data: { status: "ended" } });

      const closed = yield* reactAsMember({
        call: { ...first.call, status: "ended" },
        participant: first.member,
        auth: FABIA_AUTH,
        messageId: first.message.id,
        emoji: emoji("👍"),
      }).pipe(Effect.flip);

      expect(foreign).toMatchObject({
        _tag: "CallChatMessageNotFoundError",
        messageId: second.message.id,
      });
      expect(closed).toMatchObject({ _tag: "CallChatClosedError", callId: first.call.id });
    }).pipe(provideCalls),
  );
});

const seedCustomEmoji = Effect.fn("test.seedCustomEmoji")(function* (options: {
  readonly deleted: boolean;
  readonly organizationId?: string;
}) {
  const db = yield* PrismaService;

  const name = `call-${createId().slice(0, 8)}`;

  return yield* db.customEmoji.create({
    data: {
      organizationId: options.organizationId ?? REINTERSECT_ORG_ID,
      name,
      activeName: options.deleted ? null : name,
      image: `emoji/${name}.png`,
      deletedAt: options.deleted ? new Date(0) : null,
    },
  });
});

describe("custom emoji reactions", () => {
  it.effect("adds a workspace custom emoji and relays its legend", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      const { call, member, message } = yield* seedChat({ presentMembers: 1 });
      const custom = yield* seedCustomEmoji({ deleted: false });

      const reactions = yield* reactAsMember({
        call,
        participant: member,
        auth: FABIA_AUTH,
        messageId: message.id,
        emoji: emoji(`custom:${custom.id}`),
      });

      expect(reactions).toStrictEqual([
        { emoji: `custom:${custom.id}`, count: 1, identities: [member.identity] },
      ]);
      expect(
        relayed.filter(({ room }) => room === call.roomName).map((sent) => sent.payload),
      ).toEqual([
        {
          messageId: message.id,
          identity: member.identity,
          emoji: `custom:${custom.id}`,
          action: "added",
          customEmoji: [
            {
              id: custom.id,
              name: custom.name,
              image: custom.image,
              imageTransformedAt: null,
              animated: false,
              deleted: false,
            },
          ],
        },
      ]);
      expect(yield* posthog.getCapturedEvents).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            event: "call_chat_reacted",
            properties: expect.objectContaining({ call_id: call.id, emoji_kind: "custom" }),
          }),
        ]),
      );
    }).pipe(provideCalls),
  );

  it.effect("refuses an unknown custom emoji for members and guests", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { call, member, message } = yield* seedChat({ presentMembers: 1 });
      const guest = yield* seedGuest({ callId: call.id, present: true });
      const unknownKey = emoji(`custom:${createId()}`);

      const asMember = yield* reactAsMember({
        call,
        participant: member,
        auth: FABIA_AUTH,
        messageId: message.id,
        emoji: unknownKey,
      }).pipe(Effect.flip);
      const asGuest = yield* reactAsGuest({
        call,
        participant: guest,
        messageId: message.id,
        emoji: unknownKey,
      }).pipe(Effect.flip);
      const stored = yield* db.callChatReaction.count({ where: { messageId: message.id } });

      expect(asMember).toMatchObject({ _tag: "CallChatReactionInvalidError", callId: call.id });
      expect(asGuest).toMatchObject({ _tag: "CallChatReactionInvalidError", callId: call.id });
      expect(stored).toBe(0);
    }).pipe(provideCalls),
  );

  it.effect("lets a guest join and leave a reaction whose custom emoji was removed", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { call, member, message } = yield* seedChat({ presentMembers: 1 });
      const guest = yield* seedGuest({ callId: call.id, present: true });
      const removed = yield* seedCustomEmoji({ deleted: true });
      const key = emoji(`custom:${removed.id}`);

      yield* db.callChatReaction.create({
        data: { callId: call.id, messageId: message.id, participantId: member.id, emoji: key },
      });

      const options = { call, participant: guest, messageId: message.id, emoji: key };

      const added = yield* reactAsGuest(options);
      const left = yield* reactAsGuest(options);

      expect(added).toStrictEqual([
        { emoji: key, count: 2, identities: [member.identity, guest.identity] },
      ]);
      expect(left).toStrictEqual([{ emoji: key, count: 1, identities: [member.identity] }]);
    }).pipe(provideCalls),
  );

  it.effect("refuses a removed custom emoji on a message that doesn't carry it yet", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { call, member, message } = yield* seedChat({ presentMembers: 1 });
      const removed = yield* seedCustomEmoji({ deleted: true });

      const error = yield* reactAsMember({
        call,
        participant: member,
        auth: FABIA_AUTH,
        messageId: message.id,
        emoji: emoji(`custom:${removed.id}`),
      }).pipe(Effect.flip);

      expect(error).toMatchObject({ _tag: "CallChatReactionInvalidError", callId: call.id });
      expect(yield* db.callChatReaction.count({ where: { messageId: message.id } })).toBe(0);
    }).pipe(provideCalls),
  );

  it.effect("refuses a custom emoji from another workspace", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { call, member, message } = yield* seedChat({ presentMembers: 1 });
      const foreign = yield* seedCustomEmoji({ deleted: false, organizationId: SANDBOX_ORG_ID });

      const error = yield* reactAsMember({
        call,
        participant: member,
        auth: FABIA_AUTH,
        messageId: message.id,
        emoji: emoji(`custom:${foreign.id}`),
      }).pipe(Effect.flip);

      expect(error).toMatchObject({ _tag: "CallChatReactionInvalidError", callId: call.id });
      expect(yield* db.callChatReaction.count({ where: { messageId: message.id } })).toBe(0);
    }).pipe(provideCalls),
  );
});

describe("reactAsGuest", () => {
  it.effect("lets a connected guest react once a member is present", () =>
    Effect.gen(function* () {
      const { call, message } = yield* seedChat({ presentMembers: 1 });
      const guest = yield* seedGuest({ callId: call.id, present: true });

      const reactions = yield* reactAsGuest({
        call,
        participant: guest,
        messageId: message.id,
        emoji: emoji("👍🏽"),
      });

      expect(reactions).toStrictEqual([{ emoji: "👍🏽", count: 1, identities: [guest.identity] }]);
    }).pipe(provideCalls),
  );

  it.effect("refuses a guest in the lobby", () =>
    Effect.gen(function* () {
      const { call, message } = yield* seedChat({ presentMembers: 0 });
      const guest = yield* seedGuest({ callId: call.id, present: true });

      const error = yield* reactAsGuest({
        call,
        participant: guest,
        messageId: message.id,
        emoji: emoji("👍"),
      }).pipe(Effect.flip);

      expect(error).toMatchObject({ _tag: "CallChatClosedError", callId: call.id });
    }).pipe(provideCalls),
  );
});

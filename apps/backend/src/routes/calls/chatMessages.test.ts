import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import {
  CallChatBody,
  displayNameForParticipant,
  listChatMessages,
} from "@reintersect/effect/calls";
import { PosthogTest } from "@reintersect/effect/test";
import { makeCallQuoteNode, quoteNode } from "@reintersect/tiptap/isomorphic";
import { Effect } from "effect";
import {
  CallsConfigProvider,
  callRoutesTestLayer,
  FABIA_AUTH,
  seedCall,
  seedGuest,
} from "./callTestFixtures";
import { sendAsGuest, sendAsMember } from "./chatMessages";

const TestLayer = callRoutesTestLayer();

const provideCalls = <A, E, R>(self: Effect.Effect<A, E, R>) =>
  self.pipe(Effect.withConfigProvider(CallsConfigProvider), Effect.provide(TestLayer));

const emojiBody = (...ids: readonly string[]) =>
  CallChatBody.make(
    JSON.stringify({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Ship it " },
            ...ids.map((id) => ({ type: "customEmoji", attrs: { id, name: "shipit" } })),
          ],
        },
      ],
    }),
  );

const seedLiveChat = Effect.fn("test.seedLiveChat")(function* () {
  const db = yield* PrismaService;

  const callId = createId();
  const call = yield* seedCall({
    callId,
    status: "live",
    startedAt: new Date(0),
    presentMemberCount: 1,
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

  return { call, member };
});

const seedCustomEmoji = Effect.fn("test.seedCustomEmoji")(function* (
  deleted: boolean,
  organizationId = REINTERSECT_ORG_ID,
) {
  const db = yield* PrismaService;

  const name = `chat-${createId().slice(0, 8)}`;

  return yield* db.customEmoji.create({
    data: {
      organizationId,
      name,
      activeName: deleted ? null : name,
      image: `emoji/${name}.png`,
      imageAnimated: true,
      deletedAt: deleted ? new Date(0) : null,
    },
  });
});

describe("sendAsMember", () => {
  it.effect("returns the legend for the body's custom emoji and counts them", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      const { call, member } = yield* seedLiveChat();
      const custom = yield* seedCustomEmoji(false);

      const message = yield* sendAsMember({
        call,
        participant: member,
        auth: FABIA_AUTH,
        body: emojiBody(custom.id, custom.id, createId()),
      });

      expect(message.customEmoji).toStrictEqual([
        {
          id: custom.id,
          name: custom.name,
          image: custom.image,
          imageTransformedAt: null,
          animated: true,
          deleted: false,
        },
      ]);
      expect(yield* posthog.getCapturedEvents).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            event: "call_chat_message_sent",
            properties: expect.objectContaining({
              call_id: call.id,
              participant_kind: "member",
              custom_emoji_count: 1,
            }),
          }),
        ]),
      );
    }).pipe(provideCalls),
  );
});

const ORIGIN_MS = 1_790_000_000_000;

const SPOKEN = "So we agree, no launch before the audit.";

const quoteBody = (quote: object) =>
  CallChatBody.make(JSON.stringify({ type: "doc", content: [quote] }));

const seedSpokenLine = Effect.fn("test.seedSpokenLine")(function* () {
  const db = yield* PrismaService;

  const { call, member } = yield* seedLiveChat();

  yield* db.call.update({
    where: { id: call.id },
    data: { timelineOriginMs: BigInt(ORIGIN_MS) },
  });

  const listen = yield* db.callListenSession.create({
    data: { callId: call.id, runId: createId(), startedAt: new Date(ORIGIN_MS) },
  });
  const speaker = yield* db.callParticipant.findUniqueOrThrow({
    where: { id: member.id },
    select: {
      kind: true,
      guestName: true,
      member: { select: { user: { select: { name: true, firstName: true, lastName: true } } } },
    },
  });

  yield* db.callTranscriptSegment.create({
    data: {
      callId: call.id,
      transcriptVersion: 0,
      seq: 0,
      participantId: member.id,
      listenSessionId: listen.id,
      trackSid: "TR_mic",
      startMs: 4000,
      endMs: 7000,
      text: SPOKEN,
      wordCount: 8,
    },
  });

  const source = {
    kind: "call",
    id: call.id,
    postId: call.postId,
    fromSeq: 0,
    toSeq: 0,
    startMs: 4000,
    spokenAt: ORIGIN_MS + 4000,
  } as const;
  const name = displayNameForParticipant(speaker);

  return { call, member, source, name };
});

describe("sendAsMember with a call quote", () => {
  it.effect("posts a quote of this call and captures call_quote_posted for the chat", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      const { call, member, source, name } = yield* seedSpokenLine();
      const message = yield* sendAsMember({
        call,
        participant: member,
        auth: FABIA_AUTH,
        body: quoteBody(makeCallQuoteNode({ source, turns: [{ name, text: "no launch" }] })),
      });

      expect(yield* posthog.getCapturedEvents).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            event: "call_quote_posted",
            properties: expect.objectContaining({
              call_id: call.id,
              destination: "chat",
              turn_count: 1,
              participant_kind: "member",
              $insert_id: `quote-${message.id}-0`,
            }),
          }),
        ]),
      );
    }).pipe(provideCalls),
  );

  it.effect("refuses a quote whose words the call never heard and stores nothing", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { call, member, source, name } = yield* seedSpokenLine();
      const error = yield* sendAsMember({
        call,
        participant: member,
        auth: FABIA_AUTH,
        body: quoteBody(makeCallQuoteNode({ source, turns: [{ name, text: "launch today" }] })),
      }).pipe(Effect.flip);

      expect(error).toMatchObject({ _tag: "CallChatMessageInvalidError", reason: "quote" });
      expect(yield* db.callChatMessage.count({ where: { callId: call.id } })).toBe(0);
    }).pipe(provideCalls),
  );

  it.effect("refuses quotes of another call or of a conversation", () =>
    Effect.gen(function* () {
      const { call, member, source, name } = yield* seedSpokenLine();
      const send = (quote: object) =>
        sendAsMember({ call, participant: member, auth: FABIA_AUTH, body: quoteBody(quote) }).pipe(
          Effect.flip,
        );

      const otherCall = yield* send(
        makeCallQuoteNode({
          source: { ...source, id: createId() },
          turns: [{ name, text: SPOKEN }],
        }),
      );
      const reply = yield* send(
        quoteNode({
          source: { kind: "reply", id: createId() },
          anchor: { exact: SPOKEN, prefix: "", suffix: "", start: 0 },
          content: [{ type: "paragraph", content: [{ type: "text", text: SPOKEN }] }],
        }),
      );

      expect(otherCall).toMatchObject({ reason: "quote" });
      expect(reply).toMatchObject({ reason: "quote" });
    }).pipe(provideCalls),
  );
});

describe("sendAsGuest with a call quote", () => {
  it.effect("answers a guest who is not in the room as closed before checking the quote", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { call, source } = yield* seedSpokenLine();
      const guest = yield* seedGuest({ callId: call.id, present: false });
      const error = yield* sendAsGuest({
        call,
        participant: guest,
        body: quoteBody(
          makeCallQuoteNode({ source, turns: [{ name: "Greta Guest", text: "launch today" }] }),
        ),
      }).pipe(Effect.flip);

      expect(error).toMatchObject({ _tag: "CallChatClosedError", callId: call.id });
      expect(yield* db.callChatMessage.count({ where: { callId: call.id } })).toBe(0);
    }).pipe(provideCalls),
  );
});

describe("listChatMessages", () => {
  it.effect("resolves body and reaction custom emoji, including removed ones", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { call, member } = yield* seedLiveChat();
      const inBody = yield* seedCustomEmoji(false);
      const removed = yield* seedCustomEmoji(true);
      const message = yield* db.callChatMessage.create({
        data: { callId: call.id, participantId: member.id, body: emojiBody(inBody.id) },
      });

      yield* db.callChatReaction.create({
        data: {
          callId: call.id,
          messageId: message.id,
          participantId: member.id,
          emoji: `custom:${removed.id}`,
        },
      });

      const [listed] = yield* listChatMessages({ callId: call.id });

      expect(listed?.customEmoji.map(({ id, deleted }) => [id, deleted])).toStrictEqual([
        [inBody.id, false],
        [removed.id, true],
      ]);
    }).pipe(provideCalls),
  );

  it.effect("drops a body's custom emoji that belongs to another workspace", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { call, member } = yield* seedLiveChat();
      const ours = yield* seedCustomEmoji(false);
      const foreign = yield* seedCustomEmoji(false, SANDBOX_ORG_ID);

      yield* db.callChatMessage.create({
        data: { callId: call.id, participantId: member.id, body: emojiBody(ours.id, foreign.id) },
      });

      const [listed] = yield* listChatMessages({ callId: call.id });

      expect(listed?.customEmoji.map(({ id }) => id)).toStrictEqual([ours.id]);
    }).pipe(provideCalls),
  );
});

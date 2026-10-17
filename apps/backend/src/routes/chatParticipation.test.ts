import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect } from "effect";
import { recordChatParticipation } from "#routes/chatParticipation";

const SHARED_AT = new Date("2026-01-01T00:00:00.000Z");
const NOW = new Date("2026-02-01T00:00:00.000Z");

const seedSharedConversation = Effect.fn("test.seedSharedConversation")(function* () {
  const db = yield* PrismaService;
  const conversationId = createId();

  yield* db.memberAgentConversation.create({
    data: {
      id: conversationId,
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      title: "New Chat",
    },
  });

  yield* db.memberAgentConversationParticipant.create({
    data: {
      id: createId(),
      conversationId,
      memberId: BRUNO_MEMBER_ID,
      lastParticipatedAt: SHARED_AT,
    },
  });

  return conversationId;
});

const seedShare = Effect.fn("test.seedShare")(function* (options: {
  conversationId: string;
  memberId: string;
  sharedReplyAt?: Date;
}) {
  const db = yield* PrismaService;

  yield* db.sharedMemberToMemberAgentConversation.create({
    data: {
      id: createId(),
      conversationId: options.conversationId,
      memberId: options.memberId,
      permission: "readWrite",
      grantedById: BRUNO_MEMBER_ID,
    },
  });

  yield* db.memberAgentConversationParticipant.create({
    data: {
      id: createId(),
      conversationId: options.conversationId,
      memberId: options.memberId,
      lastParticipatedAt: SHARED_AT,
      sharedAt: SHARED_AT,
      sharedReplyAt: options.sharedReplyAt ?? null,
    },
  });
});

const participantRow = Effect.fn("test.participantRow")(function* (options: {
  conversationId: string;
  memberId: string;
}) {
  const db = yield* PrismaService;

  return yield* db.memberAgentConversationParticipant.findFirstOrThrow({ where: options });
});

describe("[backend] chat route participation", () => {
  it.effect(
    "raises an opted-in share-created row and leaves a silent one alone",
    Effect.fn(
      function* () {
        const conversationId = yield* seedSharedConversation();

        yield* seedShare({ conversationId, memberId: FABIA_MEMBER_ID, sharedReplyAt: SHARED_AT });
        yield* seedShare({ conversationId, memberId: AUSTIN_MEMBER_ID });

        yield* recordChatParticipation({
          conversationId,
          memberId: BRUNO_MEMBER_ID,
          now: NOW.getTime(),
        });

        const replied = yield* participantRow({ conversationId, memberId: FABIA_MEMBER_ID });
        const silent = yield* participantRow({ conversationId, memberId: AUSTIN_MEMBER_ID });
        const owner = yield* participantRow({ conversationId, memberId: BRUNO_MEMBER_ID });

        expect(replied.lastParticipatedAt.getTime()).toStrictEqual(NOW.getTime());
        expect(silent.lastParticipatedAt.getTime()).toStrictEqual(SHARED_AT.getTime());
        expect(silent.sharedReplyAt).toBeNull();
        expect(owner.lastParticipatedAt.getTime()).toStrictEqual(NOW.getTime());
        expect(owner.sharedReplyAt).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "stamps the reply on the sender's own share-created row and raises it",
    Effect.fn(
      function* () {
        const conversationId = yield* seedSharedConversation();

        yield* seedShare({ conversationId, memberId: AUSTIN_MEMBER_ID });

        yield* recordChatParticipation({
          conversationId,
          memberId: AUSTIN_MEMBER_ID,
          now: NOW.getTime(),
        });

        const replier = yield* participantRow({ conversationId, memberId: AUSTIN_MEMBER_ID });
        const owner = yield* participantRow({ conversationId, memberId: BRUNO_MEMBER_ID });

        expect(replier.sharedAt?.getTime()).toStrictEqual(SHARED_AT.getTime());
        expect(replier.sharedReplyAt?.getTime()).toStrictEqual(NOW.getTime());
        expect(replier.lastParticipatedAt.getTime()).toStrictEqual(NOW.getTime());
        expect(owner.lastParticipatedAt.getTime()).toStrictEqual(SHARED_AT.getTime());
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "keeps the first reply stamp when that member sends again",
    Effect.fn(
      function* () {
        const conversationId = yield* seedSharedConversation();
        const repliedAt = new Date("2026-01-15T00:00:00.000Z");

        yield* seedShare({
          conversationId,
          memberId: AUSTIN_MEMBER_ID,
          sharedReplyAt: repliedAt,
        });

        yield* recordChatParticipation({
          conversationId,
          memberId: AUSTIN_MEMBER_ID,
          now: NOW.getTime(),
        });

        const replier = yield* participantRow({ conversationId, memberId: AUSTIN_MEMBER_ID });

        expect(replier.sharedReplyAt?.getTime()).toStrictEqual(repliedAt.getTime());
        expect(replier.lastParticipatedAt.getTime()).toStrictEqual(NOW.getTime());
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "creates the sender's row when they have never participated",
    Effect.fn(
      function* () {
        const conversationId = yield* seedSharedConversation();

        yield* recordChatParticipation({
          conversationId,
          memberId: FABIA_MEMBER_ID,
          now: NOW.getTime(),
        });

        const created = yield* participantRow({ conversationId, memberId: FABIA_MEMBER_ID });

        expect(created.lastParticipatedAt.getTime()).toStrictEqual(NOW.getTime());
        expect(created.sharedAt).toBeNull();
        expect(created.sharedReplyAt).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

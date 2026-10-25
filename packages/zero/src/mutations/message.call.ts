import { TransactionService } from "@reintersect/effect/clientServices";
import { Cuid2Schema } from "@reintersect/effect/schema";
import { Array, Clock, Effect, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { NotAllowedException } from "#effect/errors";
import { lockConversationPair } from "#mutations/locking";
import { afterLatestDirectMessage, latestDirectMessageAt } from "#mutations/message.utils";

export const DmCallPhaseSchema = Schema.Literal("scheduled", "started", "missed", "ended", "recap");

export type DmCallPhase = typeof DmCallPhaseSchema.Type;

export const DmCallSystemDataSchema = Schema.Struct({
  type: Schema.Literal("call"),
  phase: DmCallPhaseSchema,
});

export type DmCallSystemData = typeof DmCallSystemDataSchema.Type;

export const InsertDmCallMessageArgsSchema = Schema.Struct({
  id: Cuid2Schema,
  callId: Schema.String,
  fromMemberId: Schema.String,
  toMemberId: Schema.String,
  phase: DmCallPhaseSchema,
  conversationId: Cuid2Schema,
  reverseConversationId: Cuid2Schema,
});

const PHASE_RANK: Readonly<Record<DmCallPhase, number>> = {
  scheduled: 0,
  started: 1,
  ended: 2,
  missed: 2,
  recap: 0,
};

const EMPTY_DOC = { type: "doc", content: [] };

const decodeCallData = Schema.decodeUnknownOption(DmCallSystemDataSchema);

const isRecap = (phase: DmCallPhase) => phase === "recap";

interface CallRowSource {
  readonly id: string;
  readonly fromMemberId: string;
  readonly toMemberId: string;
  readonly systemData: unknown;
}

interface CountCallRowOptions {
  readonly fromMemberId: string;
  readonly toMemberId: string;
  readonly conversationId: string;
  readonly createdAt: number;
  readonly unread: boolean;
}

const countCallRow = Effect.fn("message.countCallRow")(function* ({
  fromMemberId,
  toMemberId,
  conversationId,
  createdAt,
  unread,
}: CountCallRowOptions) {
  const tx = yield* TransactionService;

  const conversation = yield* tx
    .run(
      builder.memberChatConversation
        .where("fromMemberId", "=", fromMemberId)
        .where("toMemberId", "=", toMemberId)
        .one(),
    )
    .pipe(Effect.map(Option.fromNullable));
  const unreadStep = unread ? 1 : 0;

  yield* Option.match(conversation, {
    onSome: (found) =>
      tx.mutate.memberChatConversation.update({
        id: found.id,
        unreadCount: found.unreadCount + unreadStep,
        messageCount: found.messageCount + 1,
        eventCount: found.eventCount + 1,
      }),
    onNone: () =>
      tx.mutate.memberChatConversation.insert({
        id: conversationId,
        fromMemberId,
        toMemberId,
        unreadCount: unreadStep,
        messageCount: 1,
        eventCount: 1,
        createdAt,
        updatedAt: createdAt,
      }),
  });
});

const markCalleeUnread = Effect.fn("message.markCalleeUnread")(function* (row: CallRowSource) {
  const tx = yield* TransactionService;

  const conversation = yield* tx
    .run(
      builder.memberChatConversation
        .where("fromMemberId", "=", row.fromMemberId)
        .where("toMemberId", "=", row.toMemberId)
        .one(),
    )
    .pipe(Effect.map(Option.fromNullable));

  yield* Effect.transposeMapOption(conversation, (found) =>
    tx.mutate.memberChatConversation.update({
      id: found.id,
      unreadCount: found.unreadCount + 1,
    }),
  );
});

interface AdvanceCallRowOptions {
  readonly row: CallRowSource;
  readonly current: DmCallPhase;
  readonly phase: DmCallPhase;
}

const advanceCallRow = Effect.fn("message.advanceCallRow")(function* ({
  row,
  current,
  phase,
}: AdvanceCallRowOptions) {
  const tx = yield* TransactionService;
  const now = yield* Clock.currentTimeMillis;

  if (PHASE_RANK[phase] <= PHASE_RANK[current]) return row.id;

  yield* tx.mutate.memberChatMessage.update({
    id: row.id,
    systemData: { type: "call", phase },
    updatedAt: now,
  });
  yield* markCalleeUnread(row).pipe(Effect.when(() => phase === "missed"));

  return row.id;
});

export const insertDmCallMessage = defineEffectMutator(
  InsertDmCallMessageArgsSchema,
  Effect.fn("message.insertDmCallMessage")(function* ({
    args: { id, callId, fromMemberId, toMemberId, phase, conversationId, reverseConversationId },
  }) {
    const tx = yield* TransactionService;
    const now = yield* Clock.currentTimeMillis;

    const call = yield* tx
      .run(builder.call.where("id", "=", callId).one())
      .pipe(Effect.andThen(Option.fromNullable));
    const callPair = Array.filterMap([call.dmMemberAId, call.dmMemberBId], Option.fromNullable);

    if (
      fromMemberId === toMemberId ||
      callPair.length !== 2 ||
      !Array.every(callPair, (memberId) => Array.contains([fromMemberId, toMemberId], memberId))
    ) {
      return yield* new NotAllowedException({ message: "That call isn't between these people" });
    }

    yield* lockConversationPair({ fromMemberId, toMemberId });

    const rows = yield* tx.run(
      builder.memberChatMessage.where("callId", "=", callId).where("kind", "=", "call"),
    );
    const existing = Array.findFirst(rows, (row) =>
      Option.map(decodeCallData(row.systemData), ({ phase: current }) => ({ row, current })).pipe(
        Option.filter(({ current }) => isRecap(current) === isRecap(phase)),
      ),
    );

    if (Option.isSome(existing)) {
      return yield* advanceCallRow({ ...existing.value, phase });
    }

    const createdAt = afterLatestDirectMessage(
      now,
      yield* latestDirectMessageAt({ memberId: fromMemberId, partnerId: toMemberId }),
    );

    yield* tx.mutate.memberChatMessage.insert({
      id,
      content: EMPTY_DOC,
      mentionedOutsideMemberIds: [],
      kind: "call",
      callId,
      systemData: { type: "call", phase },
      replyToMessageId: null,
      fromMemberId,
      toMemberId,
      createdAt,
      updatedAt: createdAt,
      uploadStaged: false,
    });
    yield* countCallRow({
      fromMemberId,
      toMemberId,
      conversationId,
      createdAt,
      unread: phase === "missed",
    });
    yield* countCallRow({
      fromMemberId: toMemberId,
      toMemberId: fromMemberId,
      conversationId: reverseConversationId,
      createdAt,
      unread: false,
    });

    return id;
  }),
);

import type { Call, CallParticipant, Prisma } from "@reintersect/database/generatedClient";
import type {
  CallChatCustomEmoji,
  CallChatReactionEmoji,
  CallChatReactionSummary,
} from "#schema/callChatReaction";
import type { CallPresenceSnapshot } from "./types";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option } from "effect";
import {
  CallAccessDeniedError,
  CallChatClosedError,
  CallChatMessageNotFoundError,
} from "#errors/index";
import { LiveKit } from "#services/livekit/index";
import { CALL_CHAT_REACTION_TOPIC } from "./constants";
import { guestState } from "./guest";

export interface CallChatReactionRow {
  readonly emoji: string;
  readonly participant: { readonly identity: string };
}

export const reactionSelect = {
  select: { emoji: true, participant: { select: { identity: true } } },
  orderBy: [{ createdAt: "asc" }, { id: "asc" }],
} satisfies Prisma.CallChatMessage$reactionsArgs;

export const summarizeReactions = (
  rows: readonly CallChatReactionRow[],
): CallChatReactionSummary[] =>
  Array.map(Array.dedupe(Array.map(rows, ({ emoji }) => emoji)), (emoji) => {
    const identities = Array.map(
      Array.filter(rows, (row) => row.emoji === emoji),
      ({ participant }) => participant.identity,
    );

    return { emoji, count: identities.length, identities };
  });

export interface ToggleCallChatReactionOptions {
  readonly call: Pick<Call, "id" | "status" | "roomName">;
  readonly participant: Pick<CallParticipant, "id" | "callId" | "identity">;
  readonly messageId: string;
  readonly emoji: CallChatReactionEmoji;
  readonly customEmoji: readonly CallChatCustomEmoji[];
}

export const toggleCallChatReaction = Effect.fn("calls.toggleCallChatReaction")(function* ({
  call,
  participant,
  messageId,
  emoji,
  customEmoji,
}: ToggleCallChatReactionOptions) {
  const db = yield* PrismaService;
  const liveKit = yield* LiveKit;

  yield* Effect.annotateCurrentSpan({ "call.id": call.id, "call.participant_id": participant.id });

  if (participant.callId !== call.id) {
    return yield* new CallAccessDeniedError({ callId: call.id, reason: "notAllowed" });
  }
  if (call.status !== "live") return yield* new CallChatClosedError({ callId: call.id });

  yield* db.callChatMessage
    .findFirst({ where: { id: messageId, callId: call.id }, select: { id: true } })
    .pipe(
      Effect.map(Option.fromNullable),
      Effect.flatMap(
        Option.match({
          onNone: () =>
            Effect.fail(new CallChatMessageNotFoundError({ callId: call.id, messageId })),
          onSome: Effect.succeed,
        }),
      ),
    );

  const key = { messageId, participantId: participant.id, emoji };
  const existing = yield* db.callChatReaction
    .findFirst({ where: key, select: { id: true } })
    .pipe(Effect.map(Option.fromNullable));
  const action = Option.isSome(existing) ? ("removed" as const) : ("added" as const);

  yield* Option.match(existing, {
    onNone: () =>
      db.callChatReaction.createMany({
        data: [{ ...key, callId: call.id }],
        skipDuplicates: true,
      }),
    onSome: () => db.callChatReaction.deleteMany({ where: key }),
  });

  const reactions = yield* db.callChatReaction
    .findMany({ where: { messageId }, ...reactionSelect })
    .pipe(Effect.map(summarizeReactions));

  yield* liveKit
    .sendData({
      room: call.roomName,
      topic: CALL_CHAT_REACTION_TOPIC,
      payload: { messageId, identity: participant.identity, emoji, action, customEmoji },
    })
    .pipe(
      Effect.catchTag("LiveKitError", (error) =>
        Effect.logWarning("Relaying a call chat reaction failed", {
          callId: call.id,
          code: error.code,
        }),
      ),
    );

  return { action, reactions };
});

export interface ToggleGuestCallChatReactionOptions extends ToggleCallChatReactionOptions {
  readonly call: Pick<Call, "id" | "status" | "roomName"> & CallPresenceSnapshot;
  readonly participant: Pick<CallParticipant, "id" | "callId" | "identity" | "present">;
  readonly nowMs: number;
}

export const toggleGuestCallChatReaction = Effect.fn("calls.toggleGuestCallChatReaction")(
  function* ({ call, participant, nowMs, ...rest }: ToggleGuestCallChatReactionOptions) {
    if (guestState({ call, nowMs }) !== "joinable" || !participant.present) {
      return yield* new CallChatClosedError({ callId: call.id });
    }

    return yield* toggleCallChatReaction({ call, participant, ...rest });
  },
);

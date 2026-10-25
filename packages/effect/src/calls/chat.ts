import type { Call, CallParticipant } from "@reintersect/database/generatedClient";
import type {
  CallChatMessageView,
  CallParticipantDisplaySource,
  CallPresenceSnapshot,
} from "./types";
import { PrismaService } from "@reintersect/database";
import { isProbableResolution } from "@reintersect/voice";
import { Array, Effect, Match, Option, pipe, Schema } from "effect";
import {
  CallAccessDeniedError,
  CallChatClosedError,
  CallChatMessageInvalidError,
} from "#errors/index";
import { LiveKit } from "#services/livekit/index";
import { userDisplayName } from "#utils/userDisplayName";
import {
  type ChatCustomEmojiLegend,
  legendForMessage,
  resolveChatCustomEmoji,
} from "./chatCustomEmoji";
import { type CallChatReactionRow, reactionSelect, summarizeReactions } from "./chatReactions";
import { externalDisplayName } from "./connected";
import {
  CALL_CHAT_BODY_MAX_LENGTH,
  CALL_CHAT_PAGE_SIZE,
  CALL_CHAT_TEXT_MAX_LENGTH,
  CALL_CHAT_TOPIC,
} from "./constants";
import { guestState } from "./guest";
import { voiceNumberName } from "./voiceParticipants";

export const GUEST_FALLBACK_NAME = "Guest";

const authorSelect = {
  kind: true,
  guestName: true,
  memberId: true,
  actor: { select: { externalWorkspaceName: true } },
  member: {
    select: {
      user: {
        select: {
          name: true,
          firstName: true,
          lastName: true,
          image: true,
          imageTransformedAt: true,
        },
      },
    },
  },
} as const;

export const CallChatBody = Schema.String.pipe(
  Schema.maxLength(CALL_CHAT_BODY_MAX_LENGTH),
  Schema.brand("CallChatBody"),
);

export type CallChatBody = typeof CallChatBody.Type;

export interface CallChatBodyOptions {
  readonly serialized: string;
  readonly text: string;
}

export const callChatBody = Effect.fn("calls.callChatBody")(function* ({
  serialized,
  text,
}: CallChatBodyOptions) {
  const visible = text.trim();

  if (visible.length === 0) return yield* new CallChatMessageInvalidError({ reason: "empty" });
  if (visible.length > CALL_CHAT_TEXT_MAX_LENGTH || serialized.length > CALL_CHAT_BODY_MAX_LENGTH) {
    return yield* new CallChatMessageInvalidError({ reason: "tooLong" });
  }

  return CallChatBody.make(serialized);
});

export const displayNameForParticipant = (participant: CallParticipantDisplaySource) =>
  Match.value(participant.kind).pipe(
    Match.when("member", () => userDisplayName(participant.member?.user)),
    Match.when("external", () =>
      externalDisplayName({
        name: participant.guestName ?? GUEST_FALLBACK_NAME,
        workspaceName: participant.actor?.externalWorkspaceName ?? null,
      }),
    ),
    Match.when("voice", () =>
      Option.match(Option.fromNullable(participant.member), {
        onSome: ({ user }) => userDisplayName(user),
        onNone: () =>
          participant.person?.name ??
          voiceNumberName(participant.voiceNumber ?? (participant.voiceIndex ?? 0) + 1),
      }),
    ),
    Match.orElse(() => participant.guestName ?? GUEST_FALLBACK_NAME),
  );

export const probablyNamed = (name: string, probable: boolean) =>
  probable ? `${name} (probably)` : name;

export const agentDisplayNameForParticipant = (
  participant: CallParticipantDisplaySource & Pick<CallParticipant, "voiceResolution">,
) =>
  probablyNamed(
    displayNameForParticipant(participant),
    isProbableResolution(participant.voiceResolution),
  );

interface ChatAuthorRow extends Pick<CallParticipant, "kind" | "guestName" | "memberId"> {
  readonly actor: { readonly externalWorkspaceName: string | null } | null;
  readonly member: {
    readonly user: {
      readonly name: string;
      readonly firstName: string | null;
      readonly lastName: string | null;
      readonly image: string | null;
      readonly imageTransformedAt: Date | null;
    };
  } | null;
}

interface ChatMessageRow {
  readonly id: string;
  readonly participantId: string;
  readonly body: string;
  readonly createdAt: Date;
  readonly participant: ChatAuthorRow;
  readonly reactions: readonly CallChatReactionRow[];
}

const chatWorkspaceName = ({ kind, actor }: ChatAuthorRow) =>
  pipe(
    Option.fromNullable(actor?.externalWorkspaceName),
    Option.filter(() => kind === "external"),
    Option.match({ onNone: () => ({}), onSome: (workspaceName) => ({ workspaceName }) }),
  );

const toChatMessageView = (
  row: ChatMessageRow,
  legend: ChatCustomEmojiLegend,
): CallChatMessageView => ({
  id: row.id,
  participantId: row.participantId,
  kind: row.participant.kind,
  memberId: row.participant.memberId,
  name: displayNameForParticipant({ ...row.participant, actor: null }),
  ...chatWorkspaceName(row.participant),
  image: row.participant.member?.user.image ?? null,
  imageTransformedAt: row.participant.member?.user.imageTransformedAt?.getTime() ?? null,
  body: row.body,
  createdAt: row.createdAt.toISOString(),
  reactions: summarizeReactions(row.reactions),
  customEmoji: legendForMessage(legend, row),
});

export interface PostChatMessageOptions {
  readonly call: Pick<Call, "id" | "status" | "roomName">;
  readonly participant: Pick<CallParticipant, "id" | "callId">;
  readonly body: CallChatBody;
}

export const postChatMessage = Effect.fn("calls.postChatMessage")(function* ({
  call,
  participant,
  body,
}: PostChatMessageOptions) {
  const db = yield* PrismaService;
  const liveKit = yield* LiveKit;

  yield* Effect.annotateCurrentSpan({ "call.id": call.id, "call.participant_id": participant.id });

  if (participant.callId !== call.id) {
    return yield* new CallAccessDeniedError({ callId: call.id, reason: "notAllowed" });
  }
  if (call.status !== "live") return yield* new CallChatClosedError({ callId: call.id });

  const row = yield* db.callChatMessage.create({
    data: { callId: call.id, participantId: participant.id, body },
    include: { participant: { select: authorSelect }, reactions: reactionSelect },
  });
  const legend = yield* resolveChatCustomEmoji({ callId: call.id, messages: [row] });
  const message = toChatMessageView(row, legend);

  yield* liveKit.sendData({ room: call.roomName, topic: CALL_CHAT_TOPIC, payload: message }).pipe(
    Effect.catchTag("LiveKitError", (error) =>
      Effect.logWarning("Relaying a call chat message failed", {
        callId: call.id,
        code: error.code,
      }),
    ),
  );

  return message;
});

export interface PostGuestChatMessageOptions extends PostChatMessageOptions {
  readonly call: Pick<Call, "id" | "status" | "roomName"> & CallPresenceSnapshot;
  readonly participant: Pick<CallParticipant, "id" | "callId" | "present">;
  readonly nowMs: number;
}

export const requireGuestChatOpen = ({
  call,
  participant,
  nowMs,
}: Omit<PostGuestChatMessageOptions, "body">) =>
  guestState({ call, nowMs }) === "joinable" && participant.present
    ? Effect.void
    : Effect.fail(new CallChatClosedError({ callId: call.id }));

export const postGuestChatMessage = Effect.fn("calls.postGuestChatMessage")(function* ({
  call,
  participant,
  body,
  nowMs,
}: PostGuestChatMessageOptions) {
  yield* requireGuestChatOpen({ call, participant, nowMs });

  return yield* postChatMessage({ call, participant, body });
});

export interface ListChatMessagesOptions {
  readonly callId: string;
  readonly after?: string;
}

export const listChatMessages = Effect.fn("calls.listChatMessages")(function* ({
  callId,
  after,
}: ListChatMessagesOptions) {
  const db = yield* PrismaService;

  const rows = yield* db.callChatMessage.findMany({
    where: { callId },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    take: CALL_CHAT_PAGE_SIZE,
    ...(after === undefined ? {} : { cursor: { id: after }, skip: 1 }),
    include: { participant: { select: authorSelect }, reactions: reactionSelect },
  });

  const legend = yield* resolveChatCustomEmoji({ callId, messages: rows });

  return Array.map(rows, (row) => toChatMessageView(row, legend));
});

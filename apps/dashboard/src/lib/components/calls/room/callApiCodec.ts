import {
  CallChatMessageInvalidReason,
  CallGuestNameInvalidReason,
  CallGuestUnauthorizedReason,
  CallLinkInvalidReason,
  CallNotJoinableReason,
  CallRsvpClosedReason,
} from "@reintersect/effect/errors";
import { CallChatReactionEmoji } from "@reintersect/effect/schema";
import { Effect, Either, identity, Schema } from "effect";
import { APIClient, ReintersectClientRuntime } from "$lib/effect";
import { CallChatWireMessage, toChatMessage } from "./roomSignals";

const CallApiFailure = Schema.Union(
  Schema.Struct({ kind: Schema.Literal("notJoinable"), reason: CallNotJoinableReason }),
  Schema.Struct({
    kind: Schema.Literal("anotherCallLive"),
    callId: Schema.String,
    postId: Schema.String,
  }),
  Schema.Struct({ kind: Schema.Literal("notRetryable") }),
  Schema.Struct({ kind: Schema.Literal("linkInvalid"), reason: CallLinkInvalidReason }),
  Schema.Struct({ kind: Schema.Literal("nameInvalid"), reason: CallGuestNameInvalidReason }),
  Schema.Struct({ kind: Schema.Literal("unauthorized"), reason: CallGuestUnauthorizedReason }),
  Schema.Struct({ kind: Schema.Literal("rsvpClosed"), reason: CallRsvpClosedReason }),
  Schema.Struct({ kind: Schema.Literal("chatRefused"), reason: CallChatMessageInvalidReason }),
  Schema.Struct({ kind: Schema.Literal("readOnly") }),
  Schema.Struct({ kind: Schema.Literal("unavailable") }),
);

type CallApiFailure = Schema.Schema.Type<typeof CallApiFailure>;

export class CallApiError extends Schema.TaggedError<CallApiError>()("CallApiError", {
  failure: CallApiFailure,
}) {}

export const fail = (failure: CallApiFailure) => Effect.fail(new CallApiError({ failure }));

const toCallApiError = (error: unknown) =>
  error instanceof CallApiError ? error : new CallApiError({ failure: { kind: "unavailable" } });

export const settleCallApi = <A>(result: Either.Either<A, CallApiError>) =>
  Either.getOrThrowWith(result, identity);

export const callApiEither = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  effect.pipe(Effect.mapError(toCallApiError), Effect.either);

export const withMember = <A, E>(use: (client: APIClient["Calls"]) => Effect.Effect<A, E>) =>
  ReintersectClientRuntime.runPromise(
    callApiEither(Effect.flatMap(APIClient, (client) => use(client.Calls))),
  ).then(settleCallApi);

export const decodeChatMessage = (message: unknown) =>
  Schema.decodeUnknown(CallChatWireMessage)(message).pipe(Effect.map(toChatMessage));

export const decodeEmoji = Schema.decodeUnknown(CallChatReactionEmoji);

export const chatRefused = ({ reason }: { readonly reason: CallChatMessageInvalidReason }) =>
  fail({ kind: "chatRefused", reason });

export const decodeChatPage = ({ messages }: { readonly messages: readonly unknown[] }) =>
  Effect.forEach(messages, decodeChatMessage);

export const notJoinable = ({ reason }: { readonly reason: CallNotJoinableReason }) =>
  fail({ kind: "notJoinable", reason });

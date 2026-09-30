import type { JSONContent } from "@tiptap/core";
import type {
  CallCredentials,
  CallLiveState,
  CallNudgeOutcome,
  CallPresentPerson,
  CallPromiseKeepOutcome,
  CallRoomApi,
  GuestCallState,
  GuestEntryDetails,
} from "$lib/components/calls/types";
import { FetchHttpClient, HttpApiClient, HttpClient, HttpClientRequest } from "@effect/platform";
import { Api } from "@reintersect/backend/client";
import {
  CallChatMessageInvalidReason,
  CallGuestNameInvalidReason,
  CallGuestUnauthorizedReason,
  CallLinkInvalidReason,
  CallNotJoinableReason,
  CallRsvpClosedReason,
  type CallRsvpResponse,
} from "@reintersect/effect/errors";
import { CallChatReactionEmoji, type CallLive } from "@reintersect/effect/schema";
import { Effect, Either, identity, Layer, Schedule, Schema } from "effect";
import { API_URL } from "$lib/constants";
import { APIClient, ReintersectClientRuntime } from "$lib/effect";
import { productHeaders } from "$lib/product";
import {
  CallChatWireMessage,
  toCallAgenda,
  toCallDoIt,
  toCallEcho,
  toCallLiveItem,
  toCallTopics,
  toChatMessage,
} from "./roomSignals";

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
  Schema.Struct({ kind: Schema.Literal("unavailable") }),
);

export type CallApiFailure = Schema.Schema.Type<typeof CallApiFailure>;

export class CallApiError extends Schema.TaggedError<CallApiError>()("CallApiError", {
  failure: CallApiFailure,
}) {}

export interface MemberJoinCredentials extends CallCredentials {
  readonly identity: string;
  readonly participantId: string;
  readonly roomName: string;
}

export interface CallLinkInfo {
  readonly status: "scheduled" | "live" | "ended" | "cancelled";
  readonly scheduledFor: number | null;
  readonly title: string | null;
  readonly workspaceName: string;
  readonly present: readonly CallPresentPerson[];
  readonly memberPath: string | null;
}

interface MemberCallApiOptions {
  readonly callId: string;
}

interface GuestCallApiOptions {
  readonly shareToken: string;
  readonly inviteToken?: string;
}

const JOIN_UNCOMMITTED_CALL_SCHEDULE = Schedule.exponential("250 millis").pipe(
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(5)),
  Schedule.upTo("5 seconds"),
);

const fail = (failure: CallApiFailure) => Effect.fail(new CallApiError({ failure }));

const toCallApiError = (error: unknown) =>
  error instanceof CallApiError ? error : new CallApiError({ failure: { kind: "unavailable" } });

const decodeChatMessage = (message: unknown) =>
  Schema.decodeUnknown(CallChatWireMessage)(message).pipe(Effect.map(toChatMessage));

const decodeEmoji = Schema.decodeUnknown(CallChatReactionEmoji);

const chatRefused = ({ reason }: { readonly reason: CallChatMessageInvalidReason }) =>
  fail({ kind: "chatRefused", reason });

const decodeChatPage = ({ messages }: { readonly messages: readonly unknown[] }) =>
  Effect.forEach(messages, decodeChatMessage);

const toCallLive = ({
  listener,
  offRecordSince,
  echoes,
  headline,
  moments,
  agenda,
  doIts,
  items,
  topics,
}: CallLive): CallLiveState => ({
  listener,
  offRecordSince,
  echoes: echoes.map(toCallEcho),
  headline,
  moments,
  agenda: agenda === null ? null : toCallAgenda(agenda),
  doIts: doIts.map(toCallDoIt),
  items: items.map(toCallLiveItem),
  topics: topics === null ? null : toCallTopics(topics),
});

const notJoinable = ({ reason }: { readonly reason: CallNotJoinableReason }) =>
  fail({ kind: "notJoinable", reason });

const guestHttp = FetchHttpClient.layer.pipe(
  Layer.provide(
    Layer.succeed(FetchHttpClient.RequestInit, {
      credentials: "include",
      headers: productHeaders(),
    }),
  ),
);

const settle = <A>(result: Either.Either<A, CallApiError>) =>
  Either.getOrThrowWith(result, identity);

const runMember = <A, E>(effect: Effect.Effect<A, E, APIClient>) =>
  ReintersectClientRuntime.runPromise(
    effect.pipe(Effect.mapError(toCallApiError), Effect.either),
  ).then(settle);

const runGuest = <A, E>(effect: Effect.Effect<A, E, HttpClient.HttpClient>) =>
  Effect.runPromise(
    effect.pipe(Effect.mapError(toCallApiError), Effect.either, Effect.provide(guestHttp)),
  ).then(settle);

const withMember = <A, E>(use: (client: APIClient["Calls"]) => Effect.Effect<A, E>) =>
  runMember(Effect.flatMap(APIClient, (client) => use(client.Calls)));

const guestClient = (credential: string | null) =>
  Effect.flatMap(HttpClient.HttpClient, (http) =>
    HttpApiClient.group(Api, {
      group: "CallGuest",
      baseUrl: API_URL,
      httpClient:
        credential === null
          ? http
          : http.pipe(HttpClient.mapRequest(HttpClientRequest.bearerToken(credential))),
    }),
  );

const withGuest = <A, E>(
  credential: string | null,
  use: (client: Effect.Effect.Success<ReturnType<typeof guestClient>>) => Effect.Effect<A, E>,
) => runGuest(Effect.flatMap(guestClient(credential), use));

export const createMemberCallApi = ({ callId }: MemberCallApiOptions) => {
  const path = { callId };
  const live = () =>
    withMember((calls) => calls.getCallLive({ path }).pipe(Effect.map(toCallLive)));

  return {
    join: (): Promise<MemberJoinCredentials> =>
      withMember((calls) =>
        calls.joinCall({ path }).pipe(
          Effect.retry({
            schedule: JOIN_UNCOMMITTED_CALL_SCHEDULE,
            while: (error) => error._tag === "CallNotFoundError",
          }),
          Effect.catchTags({
            CallNotJoinableError: notJoinable,
            AnotherCallLiveError: (error) =>
              fail({ kind: "anotherCallLive", callId: error.callId, postId: error.postId }),
          }),
        ),
      ),
    connected: async (participantSid: string) => {
      await withMember((calls) => calls.connectedToCall({ path, payload: { participantSid } }));
    },
    end: async () => {
      await withMember((calls) => calls.endCall({ path }));
    },
    sendChat: (body: JSONContent) =>
      withMember((calls) =>
        calls
          .postCallChat({ path, payload: { body: JSON.stringify(body) } })
          .pipe(
            Effect.flatMap(decodeChatMessage),
            Effect.catchTags({ CallChatMessageInvalidError: chatRefused }),
          ),
      ),
    reactChat: (messageId: string, emoji: string) =>
      withMember((calls) =>
        decodeEmoji(emoji).pipe(
          Effect.flatMap((valid) =>
            calls.toggleCallChatReaction({
              path: { callId, messageId },
              payload: { emoji: valid },
            }),
          ),
        ),
      ),
    loadChatHistory: () =>
      withMember((calls) =>
        calls.listCallChat({ path, urlParams: {} }).pipe(Effect.flatMap(decodeChatPage)),
      ),
    context: () => withMember((calls) => calls.getCallContext({ path })),
    relationships: () => withMember((calls) => calls.getCallRelationships({ path })),
    live,
    loadLive: () => live().catch(() => null),
    nudge: (memberId: string): Promise<CallNudgeOutcome> =>
      withMember((calls) =>
        calls.nudgeCallMember({ path, payload: { memberId } }).pipe(
          Effect.as<CallNudgeOutcome>("sent"),
          Effect.catchTags({
            CallNudgeAlreadySentError: () => Effect.succeed<CallNudgeOutcome>("already"),
          }),
        ),
      ).catch((): CallNudgeOutcome => "failed"),
    setOffRecord: async (offRecord: boolean) => {
      await withMember((calls) => calls.setCallOffRecord({ path, payload: { offRecord } }));
    },
    dismissItem: async (itemId: string) => {
      await withMember((calls) => calls.dismissCallItem({ path: { callId, itemId } }));
    },
    reassignItem: async (itemId: string, owner: string) => {
      await withMember((calls) =>
        calls.reassignCallItem({ path: { callId, itemId }, payload: { identity: owner } }),
      );
    },
    markPromiseKept: (memoryId: string): Promise<CallPromiseKeepOutcome> =>
      withMember((calls) =>
        calls.markCallPromiseKept({ path: { callId, memoryId } }).pipe(
          Effect.as<CallPromiseKeepOutcome>("kept"),
          Effect.catchTags({
            CallPromiseNotFoundError: () => Effect.succeed<CallPromiseKeepOutcome>("gone"),
          }),
        ),
      ).catch((): CallPromiseKeepOutcome => "failed"),
    retryProcessing: async () => {
      await withMember((calls) =>
        calls.retryCallProcessing({ path }).pipe(
          Effect.catchTags({
            CallProcessingNotRetryableError: () => fail({ kind: "notRetryable" }),
          }),
        ),
      );
    },
  };
};

const ENDED_STATE: GuestCallState = {
  status: "ended",
  scheduledFor: null,
  presentCount: 0,
  present: [],
};

const guestRoomApi = (credential: string): CallRoomApi => ({
  sendChat: (body) =>
    withGuest(credential, (client) =>
      client
        .postCallGuestChat({ payload: { body: JSON.stringify(body) } })
        .pipe(
          Effect.flatMap(decodeChatMessage),
          Effect.catchTags({ CallChatMessageInvalidError: chatRefused }),
        ),
    ),
  reactChat: (messageId, emoji) =>
    withGuest(credential, (client) =>
      decodeEmoji(emoji).pipe(
        Effect.flatMap((valid) =>
          client.toggleCallGuestChatReaction({ path: { messageId }, payload: { emoji: valid } }),
        ),
      ),
    ),
  loadChatHistory: () =>
    withGuest(credential, (client) =>
      client.listCallGuestChat({ urlParams: {} }).pipe(Effect.flatMap(decodeChatPage)),
    ),
  connected: () => Promise.resolve(),
  loadLive: () => Promise.resolve(null),
  nudge: () => Promise.resolve("failed"),
});

export const createGuestCallApi = ({ shareToken, inviteToken }: GuestCallApiOptions) => ({
  linkInfo: (): Promise<CallLinkInfo> =>
    withGuest(null, (client) =>
      client.getCallLinkInfo({ path: { shareToken } }).pipe(
        Effect.catchTags({
          CallLinkInvalidError: ({ reason }) => fail({ kind: "linkInvalid", reason }),
        }),
      ),
    ),
  enter: (details: GuestEntryDetails) =>
    withGuest(null, (client) =>
      client
        .enterCall({
          payload:
            inviteToken === undefined ? { shareToken, ...details } : { inviteToken, ...details },
        })
        .pipe(
          Effect.catchTags({
            CallGuestNameInvalidError: ({ reason }) => fail({ kind: "nameInvalid", reason }),
            CallLinkInvalidError: ({ reason }) => fail({ kind: "linkInvalid", reason }),
            CallNotJoinableError: notJoinable,
          }),
        ),
    ),
  state: (credential: string) =>
    withGuest(credential, (client) =>
      client.getCallGuestState().pipe(
        Effect.catchTags({
          CallGuestUnauthorizedError: ({ reason }) =>
            reason === "ended"
              ? Effect.succeed(ENDED_STATE)
              : fail({ kind: "unauthorized", reason }),
        }),
      ),
    ),
  join: (credential: string) =>
    withGuest(credential, (client) =>
      client.joinCallAsGuest().pipe(
        Effect.catchTags({
          CallNotJoinableError: (error) =>
            error.reason === "lobby"
              ? Effect.succeed({ lobby: true as const })
              : notJoinable(error),
          CallGuestUnauthorizedError: ({ reason }) => fail({ kind: "unauthorized", reason }),
        }),
      ),
    ),
  roomApi: guestRoomApi,
});

export type MemberCallApi = ReturnType<typeof createMemberCallApi>;

export interface CircleCallRelationshipsOptions {
  readonly teamId: string;
  readonly emails: readonly string[];
}

export const circleCallRelationships = ({ teamId, emails }: CircleCallRelationshipsOptions) =>
  withMember((calls) => calls.getCircleCallRelationships({ payload: { teamId, emails } }));

export type GuestCallClient = ReturnType<typeof createGuestCallApi>;

export interface CallRsvpResult {
  readonly title: string | null;
  readonly scheduledFor: number | null;
  readonly response: CallRsvpResponse;
  readonly shareToken: string;
}

export const createRsvpApi = () => ({
  record: (inviteToken: string, response: CallRsvpResponse): Promise<CallRsvpResult> =>
    runGuest(
      Effect.flatMap(HttpClient.HttpClient, (httpClient) =>
        HttpApiClient.group(Api, { group: "CallRsvp", baseUrl: API_URL, httpClient }),
      ).pipe(
        Effect.flatMap((client) => client.recordCallRsvp({ payload: { inviteToken, response } })),
        Effect.catchTags({
          CallLinkInvalidError: ({ reason }) => fail({ kind: "linkInvalid", reason }),
          CallRsvpClosedError: ({ reason }) => fail({ kind: "rsvpClosed", reason }),
        }),
      ),
    ),
});

export type CallRsvpApi = ReturnType<typeof createRsvpApi>;

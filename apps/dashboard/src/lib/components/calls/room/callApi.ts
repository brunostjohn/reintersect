import type { CallGuestUnauthorizedReason, CallRsvpResponse } from "@reintersect/effect/errors";
import type { CallLive } from "@reintersect/effect/schema";
import type { JSONContent } from "@tiptap/core";
import type {
  CallPresentPerson,
  GuestCallState,
  GuestEntryDetails,
} from "$lib/components/calls/guest/types";
import type {
  CallLiveState,
  CallNudgeOutcome,
  CallPromiseKeepOutcome,
  CallPromiseNudgeOutcome,
} from "$lib/components/calls/types";
import type { CallCredentials, CallRoomApi, PreconnectApi, PreconnectUpload } from "./types";
import { FetchHttpClient, HttpApiClient, HttpClient, HttpClientRequest } from "@effect/platform";
import { Api } from "@reintersect/backend/client";
import { Effect, Layer, Schedule } from "effect";
import { API_URL } from "$lib/constants";
import { productHeaders } from "$lib/product";
import {
  callApiEither,
  chatRefused,
  decodeChatMessage,
  decodeChatPage,
  decodeEmoji,
  fail,
  notJoinable,
  settleCallApi,
  withMember,
} from "./callApiCodec";
import { toCallAgenda, toCallDoIt, toCallEcho, toCallLiveItem, toCallTopics } from "./roomSignals";

export interface MemberJoinCredentials extends CallCredentials {
  readonly identity: string;
  readonly participantId: string;
  readonly roomName: string;
  readonly roomDevice?: boolean;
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
  readonly roomDevice?: boolean;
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
  voices,
  speakers,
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
  voices: voices ?? null,
  speakers: speakers ?? [],
});

const guestRefused = ({ reason }: { readonly reason: CallGuestUnauthorizedReason }) =>
  reason === "ended"
    ? fail({ kind: "linkInvalid", reason })
    : fail({ kind: "unauthorized", reason });

const guestHttp = FetchHttpClient.layer.pipe(
  Layer.provide(
    Layer.succeed(FetchHttpClient.RequestInit, {
      credentials: "include",
      headers: productHeaders(),
    }),
  ),
);

const runGuest = <A, E>(effect: Effect.Effect<A, E, HttpClient.HttpClient>) =>
  Effect.runPromise(callApiEither(effect).pipe(Effect.provide(guestHttp))).then(settleCallApi);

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

export const createMemberCallApi = ({ callId, roomDevice = false }: MemberCallApiOptions) => {
  const path = { callId };
  const joinParams = roomDevice ? { roomDevice: true } : {};
  const live = () =>
    withMember((calls) => calls.getCallLive({ path }).pipe(Effect.map(toCallLive)));

  return {
    join: (): Promise<MemberJoinCredentials> =>
      withMember((calls) =>
        calls.joinCall({ path, urlParams: joinParams }).pipe(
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
    preconnect: {
      start: async () => {
        await withMember((calls) => calls.startCallPreconnect({ path }));
      },
      upload: async ({ pcm, durationMs, rttMs }: PreconnectUpload) => {
        await withMember((calls) =>
          calls.uploadCallPreconnect({
            path,
            urlParams: { durationMs, rttMs },
            payload: new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength),
          }),
        );
      },
    } satisfies PreconnectApi,
    markPromiseNudged: (memoryId: string): Promise<CallPromiseNudgeOutcome> =>
      withMember((calls) =>
        calls.markCallPromiseNudged({ path: { callId, memoryId } }).pipe(
          Effect.as<CallPromiseNudgeOutcome>("nudged"),
          Effect.catchTags({
            CallPromiseNotFoundError: () => Effect.succeed<CallPromiseNudgeOutcome>("gone"),
          }),
        ),
      ).catch((): CallPromiseNudgeOutcome => "failed"),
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
      client.postCallGuestChat({ payload: { body: JSON.stringify(body) } }).pipe(
        Effect.flatMap(decodeChatMessage),
        Effect.catchTags({
          CallChatMessageInvalidError: chatRefused,
          CallGuestUnauthorizedError: guestRefused,
        }),
      ),
    ),
  reactChat: (messageId, emoji) =>
    withGuest(credential, (client) =>
      decodeEmoji(emoji).pipe(
        Effect.flatMap((valid) =>
          client.toggleCallGuestChatReaction({ path: { messageId }, payload: { emoji: valid } }),
        ),
        Effect.catchTags({ CallGuestUnauthorizedError: guestRefused }),
      ),
    ),
  loadChatHistory: () =>
    withGuest(credential, (client) =>
      client
        .listCallGuestChat({ urlParams: {} })
        .pipe(
          Effect.flatMap(decodeChatPage),
          Effect.catchTags({ CallGuestUnauthorizedError: guestRefused }),
        ),
    ),
  connected: () => Promise.resolve(),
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
          CallGuestUnauthorizedError: guestRefused,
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

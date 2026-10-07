import type { CallStatus } from "@reintersect/database/generatedClient";
import type { ConnectViewCall, ConnectViewCallPerson } from "@reintersect/effect/schema";
import type { ViewCallFacts, ViewMirrorRow } from "./viewCallRefs";
import type { ViewContext } from "./viewContext";
import { CallSummarySchema } from "@reintersect/calls";
import { ACTOR_IDENTITY_SELECT, PrismaService } from "@reintersect/database";
import {
  CONNECT_CHAT_PEER_KINDS,
  CONNECT_RECEIVING_PEER_STATUSES,
  connectCallRecapPath,
  getPublicCallRecapPermalink,
} from "@reintersect/effect/schema";
import { appUrl } from "@reintersect/effect/utils";
import { Array, Effect, HashMap, Option, pipe, Record, Schema } from "effect";
import { hostCallPeople, mirrorCallPerson } from "./viewCallPeople";
import { callsFailure, hasReadySummary, loadViewCallRows } from "./viewCallRefs";
import { optionalDateTime } from "./viewSummary";

const JOINABLE_STATUSES: ReadonlyArray<CallStatus> = ["scheduled", "live"];

const DETACHED_VIEW_STATUSES: ReadonlyArray<ViewContext["status"]> = ["revoked", "disconnected"];

const chatPeerLive = ({ peers }: ViewContext) =>
  Array.some(
    peers,
    ({ kind, status }) =>
      Array.contains<string>(CONNECT_CHAT_PEER_KINDS, kind) &&
      Array.contains(CONNECT_RECEIVING_PEER_STATUSES, status),
  );

const viewDetached = ({ status }: ViewContext) => Array.contains(DETACHED_VIEW_STATUSES, status);

interface MirrorDetachedOptions {
  readonly context: ViewContext;
  readonly mirror: ViewMirrorRow;
}

const mirrorDetached = ({ context, mirror }: MirrorDetachedOptions) =>
  viewDetached(context) ||
  !Array.contains(CONNECT_RECEIVING_PEER_STATUSES, mirror.originPeer.status);

interface ToViewCallOptions {
  readonly context: ViewContext;
  readonly originCallId: string;
  readonly facts: ViewCallFacts;
  readonly workspaceName: string;
  readonly people: ReadonlyArray<ConnectViewCallPerson>;
  readonly detached: boolean;
  readonly shareToken: Option.Option<string>;
}

const toViewCall = ({
  context,
  originCallId,
  facts,
  workspaceName,
  people,
  detached,
  shareToken,
}: ToViewCallOptions) => {
  const summary = pipe(
    Option.liftPredicate(facts, hasReadySummary),
    Option.flatMap((ready) => Schema.decodeUnknownOption(CallSummarySchema)(ready.summary)),
  );

  return {
    id: originCallId,
    postId: facts.postId,
    title: facts.title,
    status: facts.status,
    scheduledFor: optionalDateTime(facts.scheduledFor),
    durationMinutes: facts.durationMinutes,
    timeZone: facts.timeZone,
    startedAt: optionalDateTime(facts.startedAt),
    endedAt: optionalDateTime(facts.endedAt),
    durationSeconds: facts.durationSeconds,
    workspaceName,
    presentCount: facts.presentCount,
    people,
    summary: Option.getOrNull(summary),
    detached,
    joinUrl: pipe(
      shareToken,
      Option.filter(
        () => !detached && chatPeerLive(context) && Array.contains(JOINABLE_STATUSES, facts.status),
      ),
      Option.map((token) => getPublicCallRecapPermalink({ origin: appUrl, token })),
      Option.getOrNull,
    ),
    recapPath: Option.getOrNull(
      Option.as(
        summary,
        connectCallRecapPath({
          connectionId: context.connectionId,
          key: context.key,
          postId: facts.postId,
          callId: originCallId,
        }),
      ),
    ),
  } satisfies ConnectViewCall;
};

export interface LoadViewCallsOptions {
  readonly context: ViewContext;
  readonly callIds: ReadonlyArray<string>;
}

export const loadViewCalls = Effect.fn("connect.view.calls")(function* ({
  context,
  callIds,
}: LoadViewCallsOptions) {
  const db = yield* PrismaService;

  const { calls, mirrors } = yield* loadViewCallRows({
    visibility: context.visibility,
    ids: callIds,
  });
  const summarized = Array.filter(calls, hasReadySummary);
  const actorIds = Array.dedupe(
    Array.flatMap(mirrors, ({ people }) =>
      Array.filterMap(people, ({ kind, actorId }) =>
        Option.filter(Option.fromNullable(actorId), () => kind !== "guest"),
      ),
    ),
  );
  const joinableOrigins = Array.filterMap(mirrors, (mirror) =>
    Option.liftPredicate(
      mirror.originCallId,
      () =>
        chatPeerLive(context) &&
        !mirrorDetached({ context, mirror }) &&
        Array.contains(JOINABLE_STATUSES, mirror.status),
    ),
  );

  const [speakers, actors, origins] = yield* Effect.all(
    [
      Array.isNonEmptyReadonlyArray(summarized)
        ? db.callTranscriptSegment.findMany({
            where: {
              OR: Array.map(summarized, ({ id, transcriptVersion }) => ({
                callId: id,
                transcriptVersion,
              })),
            },
            distinct: ["callId", "participantId"],
            select: { callId: true, participantId: true },
          })
        : Effect.succeed([]),
      Array.isNonEmptyReadonlyArray(actorIds)
        ? db.actor.findMany({ where: { id: { in: actorIds } }, select: ACTOR_IDENTITY_SELECT })
        : Effect.succeed([]),
      Array.isNonEmptyReadonlyArray(joinableOrigins)
        ? db.call.findMany({
            where: { id: { in: joinableOrigins } },
            select: { id: true, shareToken: true },
          })
        : Effect.succeed([]),
    ],
    { concurrency: 3 },
  ).pipe(Effect.mapError(callsFailure));

  const speakersByCall = Array.groupBy(speakers, ({ callId }) => callId);
  const actorsById = HashMap.fromIterable(Array.map(actors, (actor) => [actor.id, actor] as const));
  const shareTokens = HashMap.fromIterable(
    Array.map(origins, ({ id, shareToken }) => [id, shareToken] as const),
  );

  return Record.fromEntries([
    ...Array.map(
      calls,
      (call) =>
        [
          call.id,
          toViewCall({
            context,
            originCallId: call.id,
            facts: call,
            workspaceName: context.circle.org.name,
            people: hostCallPeople({
              participants: call.participants,
              summaryReady: hasReadySummary(call),
              speakerIds: Array.map(
                Option.getOrElse(Record.get(speakersByCall, call.id), () => []),
                ({ participantId }) => participantId,
              ),
              context,
            }),
            detached: viewDetached(context),
            shareToken: Option.some(call.shareToken),
          }),
        ] as const,
    ),
    ...Array.map(
      mirrors,
      (mirror) =>
        [
          mirror.originCallId,
          toViewCall({
            context,
            originCallId: mirror.originCallId,
            facts: mirror,
            workspaceName: mirror.originWorkspaceName,
            people: Array.map(mirror.people, (person) =>
              mirrorCallPerson({ person, actors: actorsById, context }),
            ),
            detached: mirrorDetached({ context, mirror }),
            shareToken: HashMap.get(shareTokens, mirror.originCallId),
          }),
        ] as const,
    ),
  ]);
});

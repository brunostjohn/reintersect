import type { ConnectCallMirrorPerson } from "@reintersect/database";
import type { TeamMessageBoardPostEventKind } from "@reintersect/database/generatedClient";
import type { OriginActor } from "#connect/actors";
import type { CallSource, CallSourceEvent, CallSourceParticipant } from "#connect/calls/source";
import type { CallMirrorSnapshot, MirroredCallEvent } from "#connect/calls/types";
import type { ApplyContext } from "#connect/reintersect/types";
import { resolveSummaryHandles } from "@reintersect/calls";
import { PrismaService } from "@reintersect/database";
import { isProbableResolution } from "@reintersect/voice";
import { Array, Effect, HashMap, HashSet, Match, Option, pipe } from "effect";
import { resolveExternalActor } from "#connect/actors";
import { loadSpeakerIds, summaryHandleParticipant, visibleSummary } from "#connect/calls/source";
import { contentHash } from "#connect/transform";

type ActorRef = OriginActor & { readonly externalUserId?: string | null };

interface MappedActor {
  readonly id: string;
  readonly local: boolean;
}

interface Profile {
  readonly displayName: string | null;
  readonly avatarUrl: string | null;
  readonly externalWorkspaceName: string | null;
}

const MIRRORED_EVENT_KINDS: ReadonlyArray<MirroredCallEvent["kind"]> = [
  "callStarted",
  "callEnded",
  "callMoved",
];

const isMirroredKind = (kind: TeamMessageBoardPostEventKind): kind is MirroredCallEvent["kind"] =>
  Array.some(MIRRORED_EVENT_KINDS, (mirrored) => mirrored === kind);

const isConnectedExternal = (actor: ActorRef) =>
  actor.kind === "external" && actor.sourcePeer !== null;

const millis = (date: Date | null) => date?.getTime() ?? null;

const actorRefs = (call: CallSource) =>
  pipe(
    [
      call.createdBy.actor,
      ...Array.flatMap(call.participants, ({ member, actor }) => [member?.actor, actor]),
      ...Array.flatMap(call.postEvents, ({ actorMember, actor }) => [actorMember?.actor, actor]),
    ],
    Array.filterMap((actor): Option.Option<ActorRef> => Option.fromNullable(actor)),
  );

const resolveMemberActors = Effect.fn("connect.calls.resolveMemberActors")(function* (
  context: ApplyContext,
  call: CallSource,
) {
  const resolvable = pipe(
    actorRefs(call),
    Array.filter((actor) => !isConnectedExternal(actor)),
    Array.dedupeWith((left, right) => left.id === right.id),
  );
  const resolved = yield* Effect.forEach(resolvable, (originActor) =>
    resolveExternalActor({
      tx: context.tx,
      sourcePeer: context.sourcePeer,
      originActor,
      originOrgName: context.originOrgName,
      linkNonce: context.connection.linkNonce,
    }).pipe(Effect.map(({ id }) => [originActor.id, id] as const)),
  );

  return HashMap.fromIterable(resolved);
});

const loadProfiles = Effect.fn("connect.calls.loadProfiles")(function* (
  actorIds: ReadonlyArray<string>,
) {
  const db = yield* PrismaService;

  const actors = yield* db.actor.findMany({
    where: { id: { in: [...actorIds] } },
    select: { id: true, displayName: true, avatarUrl: true, externalWorkspaceName: true },
  });

  return HashMap.fromIterable(Array.map(actors, ({ id, ...profile }) => [id, profile] as const));
});

interface PersonOptions {
  readonly participant: CallSourceParticipant;
  readonly mapActor: (actor: ActorRef) => Option.Option<MappedActor>;
  readonly profiles: HashMap.HashMap<string, Profile>;
  readonly handles: ReadonlyMap<string, string>;
  readonly seatedMemberIds: HashSet.HashSet<string>;
}

const seatedMembers = (call: CallSource) =>
  HashSet.fromIterable(
    Array.filterMap(call.participants, ({ kind, memberId }) =>
      Option.filter(Option.fromNullable(memberId), () => kind !== "voice"),
    ),
  );

const personOf = ({ participant, mapActor, profiles, handles, seatedMemberIds }: PersonOptions) => {
  const base = {
    key: participant.id,
    identity: participant.identity,
    present: participant.present,
    joined: participant.firstJoinedAt !== null,
    invited: participant.invitedAt !== null,
    rsvp: participant.rsvp,
    handle: handles.get(participant.id) ?? null,
    probable: false,
  };
  const probable = isProbableResolution(participant.voiceResolution);
  const actorPerson = (actor: ActorRef) =>
    Option.map(mapActor(actor), ({ id, local }): ConnectCallMirrorPerson => {
      const profile = Option.getOrElse(HashMap.get(profiles, id), (): Profile => actor);

      return {
        ...base,
        kind: local ? "local" : "external",
        actorId: id,
        name: profile.displayName ?? "",
        workspaceName: local ? null : profile.externalWorkspaceName,
        avatarUrl: profile.avatarUrl,
      };
    });

  return Match.value(participant.kind).pipe(
    Match.withReturnType<Option.Option<ConnectCallMirrorPerson>>(),
    Match.when("member", () =>
      Option.flatMap(Option.fromNullable(participant.member?.actor), actorPerson),
    ),
    Match.when("external", () =>
      Option.flatMap(Option.fromNullable(participant.actor), actorPerson),
    ),
    Match.when("guest", () =>
      Option.some<ConnectCallMirrorPerson>({
        ...base,
        kind: "guest",
        actorId: null,
        name: participant.guestName ?? "",
        workspaceName: null,
        avatarUrl: null,
        invited: false,
        rsvp: null,
      }).pipe(Option.filter(({ joined }) => joined)),
    ),
    Match.when("agent", () => Option.none()),
    Match.when("voice", () =>
      Option.match(Option.fromNullable(participant.memberId), {
        onSome: (memberId) =>
          HashSet.has(seatedMemberIds, memberId)
            ? Option.none()
            : Option.map(
                Option.flatMap(Option.fromNullable(participant.member?.actor), actorPerson),
                (person): ConnectCallMirrorPerson => ({ ...person, joined: true, probable }),
              ),
        onNone: () =>
          Option.map(
            Option.fromNullable(participant.person),
            ({ name }): ConnectCallMirrorPerson => ({
              ...base,
              kind: "guest",
              actorId: null,
              name,
              workspaceName: null,
              avatarUrl: null,
              joined: true,
              invited: false,
              rsvp: null,
              probable,
            }),
          ),
      }),
    ),
    Match.exhaustive,
  );
};

const summaryHandles = (call: CallSource) =>
  Option.match(visibleSummary(call), {
    onNone: () => Effect.succeed<ReadonlyMap<string, string>>(new Map()),
    onSome: (summary) =>
      Effect.map(loadSpeakerIds(call), (speakerIds) =>
        resolveSummaryHandles({
          participants: Array.map(call.participants, summaryHandleParticipant),
          speakerIds,
          stored: summary.handles,
        }),
      ),
  });

const eventActor = (event: CallSourceEvent): Option.Option<ActorRef> =>
  Option.orElse(Option.fromNullable(event.actorMember?.actor), () =>
    Option.fromNullable(event.actor),
  );

export const callMirrorFields = (call: CallSource, originWorkspaceName: string) => {
  const summary = visibleSummary(call);

  return {
    originWorkspaceName,
    status: call.status,
    title: call.title,
    scheduledFor: call.scheduledFor,
    durationMinutes: call.durationMinutes,
    timeZone: call.timeZone,
    startedAt: call.startedAt,
    endedAt: call.endedAt,
    endReason: call.endReason,
    durationSeconds: call.durationSeconds,
    presentCount: call.presentCount,
    processingStatus: call.processingStatus,
    degraded: call.degraded,
    degradedGapMinutes: call.degradedGapMinutes,
    summary: Option.getOrNull(summary),
    summaryAt: Option.isSome(summary) ? call.summaryAt : null,
    recapDeletedAt: call.recapDeletedAt,
  };
};

export const buildCallMirrorSnapshot = Effect.fn("connect.calls.buildMirrorSnapshot")(function* (
  context: ApplyContext,
  call: CallSource,
) {
  const resolved = yield* resolveMemberActors(context, call);
  const mapActor = (actor: ActorRef) =>
    Match.value(actor).pipe(
      Match.withReturnType<Option.Option<MappedActor>>(),
      Match.when(isConnectedExternal, ({ id, sourcePeer, externalUserId }) =>
        Option.some(
          sourcePeer?.id === context.targetPeer.id
            ? { id: externalUserId ?? id, local: true }
            : { id, local: false },
        ),
      ),
      Match.orElse(({ id }) =>
        Option.map(HashMap.get(resolved, id), (target) => ({ id: target, local: false })),
      ),
    );
  const profiles = yield* loadProfiles(Array.fromIterable(HashMap.values(resolved)));
  const handles = yield* summaryHandles(call);
  const seatedMemberIds = seatedMembers(call);
  const people = Array.filterMap(call.participants, (participant) =>
    personOf({ participant, mapActor, profiles, handles, seatedMemberIds }),
  );
  const events = Array.filterMap(call.postEvents, (event) =>
    Option.map(
      Option.liftPredicate(event.kind, isMirroredKind),
      (kind): MirroredCallEvent => ({
        originEventId: event.id,
        kind,
        actorId: pipe(
          eventActor(event),
          Option.flatMap(mapActor),
          Option.map(({ id }) => id),
          Option.getOrNull,
        ),
        callScheduledFor: event.callScheduledFor,
      }),
    ),
  );
  const createdByActorId = pipe(
    Option.fromNullable(call.createdBy.actor),
    Option.flatMap(mapActor),
    Option.map(({ id }) => id),
    Option.getOrNull,
  );
  const fields = callMirrorFields(call, context.originOrgName);
  const hash = contentHash({
    ...fields,
    scheduledFor: millis(fields.scheduledFor),
    startedAt: millis(fields.startedAt),
    endedAt: millis(fields.endedAt),
    summaryAt: millis(fields.summaryAt),
    recapDeletedAt: millis(fields.recapDeletedAt),
    createdByActorId,
    people,
    events: Array.map(events, (event) => ({
      ...event,
      callScheduledFor: millis(event.callScheduledFor),
    })),
  });

  return { createdByActorId, people, events, hash } satisfies CallMirrorSnapshot;
});

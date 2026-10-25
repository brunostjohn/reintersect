import type { CallSummary, ProbableParticipant } from "@reintersect/calls";
import type { ConnectCallMirrorPerson } from "@reintersect/database/browser";
import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";
import type { CallPerson } from "$lib/components/calls/block/types";
import type { DoorwayPerson } from "$lib/components/calls/preview/types";
import type { CallParticipantKind } from "$lib/components/calls/types";
import { CallSummarySchema, summaryProbableRefs } from "@reintersect/calls";
import { connectIdentity, type OwnConnectPeer } from "@reintersect/connect-svelte/connectIdentity";
import { m } from "@reintersect/copy/messages";
import { CONNECT_RECEIVING_PEER_STATUSES } from "@reintersect/effect/schema/connect";
import { Array, Option, pipe, Schema } from "effect";
import { formatCallLength, formatPeople } from "./callFormat";

export type CallMirror = QueryResultType<typeof queries.calls.mirrorsForPost>[number];

export type CallMirrorRecord = NonNullable<QueryResultType<typeof queries.calls.mirrorById>>;

const ConnectCallMirrorPersonSchema: Schema.Schema<
  Required<ConnectCallMirrorPerson>,
  ConnectCallMirrorPerson
> = Schema.Struct({
  key: Schema.String,
  identity: Schema.NullOr(Schema.String),
  kind: Schema.Literal("local", "external", "guest"),
  actorId: Schema.NullOr(Schema.String),
  name: Schema.String,
  workspaceName: Schema.NullOr(Schema.String),
  avatarUrl: Schema.NullOr(Schema.String),
  present: Schema.Boolean,
  joined: Schema.Boolean,
  invited: Schema.Boolean,
  rsvp: Schema.NullOr(Schema.Literal("going", "maybe", "declined")),
  handle: Schema.NullOr(Schema.String),
  probable: Schema.optionalWith(Schema.Boolean, { exact: true, default: () => false }),
});

export type MirrorPerson = typeof ConnectCallMirrorPersonSchema.Type;

const decodePeople = Schema.decodeUnknownOption(Schema.Array(ConnectCallMirrorPersonSchema));

const decodeSummary = Schema.decodeUnknownOption(CallSummarySchema);

export const mirrorPeople = ({ people }: Pick<CallMirror, "people">) =>
  Option.getOrElse(decodePeople(people), (): readonly MirrorPerson[] => []);

export const mirrorSummary = ({ summary }: Pick<CallMirror, "summary">) =>
  Option.getOrNull(decodeSummary(summary));

const probableParticipant = ({ key, probable }: MirrorPerson): ProbableParticipant => ({
  id: key,
  kind: probable ? "voice" : "guest",
  voiceResolution: probable ? "auto" : null,
});

export const mirrorProbableRefs = (people: readonly MirrorPerson[], summary: CallSummary | null) =>
  summary === null
    ? []
    : summaryProbableRefs({
        summary,
        handles: new Map(
          Array.filterMap(people, ({ key, handle }) =>
            Option.map(Option.fromNullable(handle), (owned) => [key, owned] as const),
          ),
        ),
        participants: Array.map(people, probableParticipant),
        segments: [],
      });

export const mirrorPersonName = ({ kind, name, workspaceName }: ConnectCallMirrorPerson) => {
  const shown = name.trim() || m.calls_recap_guest_fallback_name();

  return kind === "external" && workspaceName
    ? m.connect_calls_person_workspace({ name: shown, workspace: workspaceName })
    : shown;
};

export const toMirrorCallPerson = (person: ConnectCallMirrorPerson): CallPerson => ({
  id: person.key,
  memberId: null,
  name: mirrorPersonName(person),
  image: person.avatarUrl,
  imageTransformedAt: null,
});

const DOORWAY_KINDS = {
  local: "member",
  external: "external",
  guest: "guest",
} as const satisfies Record<ConnectCallMirrorPerson["kind"], CallParticipantKind>;

export const toMirrorDoorwayPerson = (person: ConnectCallMirrorPerson): DoorwayPerson => ({
  identity: person.identity ?? person.key,
  name: mirrorPersonName(person),
  kind: DOORWAY_KINDS[person.kind],
  memberId: null,
  image: person.avatarUrl,
  imageTransformedAt: null,
});

export const presentMirrorPeople = (people: readonly ConnectCallMirrorPerson[]) =>
  Array.filter(people, ({ present }) => present);

export const joinedMirrorPeople = (people: readonly ConnectCallMirrorPerson[]) =>
  Array.filter(people, ({ joined }) => joined);

type MirrorFactsInput = Pick<CallMirror, "durationSeconds" | "people">;

export const mirrorFacts = (mirror: MirrorFactsInput) =>
  `${formatCallLength(mirror.durationSeconds ?? 0)} · ${formatPeople(joinedMirrorPeople(mirrorPeople(mirror)).length)}`;

export interface MirrorConnection {
  readonly readOnly: boolean;
  readonly peers: ReadonlyArray<{ readonly id: string; readonly status: string }>;
}

export interface MirrorDetachedOptions {
  readonly originPeerId: string;
  readonly connection: MirrorConnection | undefined;
}

export const mirrorDetached = ({ originPeerId, connection }: MirrorDetachedOptions) =>
  connection === undefined ||
  connection.readOnly ||
  !connection.peers.some(
    ({ id, status }) =>
      id === originPeerId && Array.contains(CONNECT_RECEIVING_PEER_STATUSES, status),
  );

interface MirrorCircle {
  readonly id: string;
  readonly connectPeer?: OwnConnectPeer | undefined;
}

export const withoutDetachedMirrors = <TMirror extends Pick<CallMirror, "teamId" | "originPeerId">>(
  mirrors: readonly TMirror[],
  circles: readonly MirrorCircle[],
) =>
  Array.filter(
    mirrors,
    ({ teamId, originPeerId }) =>
      !mirrorDetached({
        originPeerId,
        connection: pipe(
          Array.findFirst(circles, ({ id }) => id === teamId),
          Option.flatMapNullable(({ connectPeer }) => connectPeer),
          Option.map(connectIdentity),
          Option.getOrUndefined,
        ),
      }),
  );

import type { ConnectCallMirrorPerson } from "@reintersect/database/browser";
import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";
import type { CallPerson, CallRsvpGroup, CallRsvpGroupKey } from "@/components/calls/types";
import { m } from "@reintersect/copy/messages";
import { Array, Option, Schema } from "effect";
import { formatCallLength, formatPeople } from "@/components/calls/callFormat";
import { CALL_RSVP_LABELS } from "@/components/calls/callPeople";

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

export const mirrorPeople = ({ people }: { people: unknown }) =>
  Option.getOrElse(decodePeople(people), (): readonly MirrorPerson[] => []);

export const mirrorPersonName = ({ kind, name, workspaceName }: ConnectCallMirrorPerson) => {
  const shown = name.trim() || m.calls_recap_guest_fallback_name();

  return kind === "external" && workspaceName
    ? m.connect_calls_person_workspace({ name: shown, workspace: workspaceName })
    : shown;
};

export const toMirrorCallPerson = (person: ConnectCallMirrorPerson): CallPerson => ({
  id: person.key,
  memberId: person.kind === "local" ? person.actorId : null,
  name: mirrorPersonName(person),
  kind: person.kind === "local" ? "member" : person.kind,
});

export const presentMirrorPeople = (people: readonly ConnectCallMirrorPerson[]) =>
  Array.filter(people, ({ present }) => present);

export const joinedMirrorPeople = (people: readonly ConnectCallMirrorPerson[]) =>
  Array.filter(people, ({ joined }) => joined);

export const mirrorFacts = (mirror: { durationSeconds: number | null; people: unknown }) =>
  `${formatCallLength(mirror.durationSeconds ?? 0)} · ${formatPeople(joinedMirrorPeople(mirrorPeople(mirror)).length)}`;

const RSVP_ORDER: readonly CallRsvpGroupKey[] = ["going", "maybe", "declined", "pending"];

export const mirrorRsvpGroups = (people: readonly ConnectCallMirrorPerson[]) => {
  const invited = Array.filter(people, (person) => person.invited);

  return Array.filterMap(RSVP_ORDER, (key): Option.Option<CallRsvpGroup> => {
    const group = Array.filter(invited, ({ rsvp }) => (rsvp ?? "pending") === key);

    return group.length === 0
      ? Option.none()
      : Option.some({ key, label: CALL_RSVP_LABELS[key], people: group.map(toMirrorCallPerson) });
  });
};

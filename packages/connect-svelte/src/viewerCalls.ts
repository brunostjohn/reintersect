import type {
  ViewCall,
  ViewCallPerson,
  ViewerCallCardState,
  ViewerCallRsvpKey,
  ViewResources,
} from "./types";
import { m } from "@reintersect/copy/messages";
import { Array, Match, Option, Predicate, pipe, Record, String } from "effect";
import { callLengthLabel } from "./viewerCallFormat";

type CallStateInput = Pick<ViewCall, "status" | "detached" | "presentCount" | "summary">;

type CallPeopleInput = Pick<ViewCall, "people">;

const RSVP_ORDER: ReadonlyArray<ViewerCallRsvpKey> = ["going", "maybe", "declined", "pending"];

const rsvpLabel = Match.type<ViewerCallRsvpKey>().pipe(
  Match.when("going", () => m.calls_recap_rsvp_going()),
  Match.when("maybe", () => m.calls_recap_rsvp_maybe()),
  Match.when("declined", () => m.calls_recap_rsvp_declined()),
  Match.when("pending", () => m.calls_recap_rsvp_pending()),
  Match.exhaustive,
);

export const viewerCallCardState = (call: CallStateInput) =>
  Match.value(call).pipe(
    Match.withReturnType<ViewerCallCardState>(),
    Match.when({ status: "cancelled" }, () => "cancelled"),
    Match.when({ status: "ended", summary: Predicate.isNull }, () => "ended"),
    Match.when({ status: "ended" }, () => "ended_summary"),
    Match.when({ detached: true }, () => "detached"),
    Match.when({ status: "live", presentCount: 0 }, () => "live_empty"),
    Match.when({ status: "live" }, () => "live"),
    Match.orElse(() => "scheduled"),
  );

export const viewerCallsOf = (resources: ViewResources, callIds: ReadonlyArray<string>) =>
  Array.filterMap(callIds, (callId) => Record.get(resources.calls, callId));

export const callTitle = ({ title }: Pick<ViewCall, "title">) =>
  pipe(
    Option.fromNullable(title),
    Option.map(String.trim),
    Option.filter(String.isNonEmpty),
    Option.getOrElse(() => m.calls_recap_call_title_fallback({ noun: "meeting" })),
  );

export const joinedCallPeople = ({ people }: CallPeopleInput) =>
  Array.filter(people, ({ joined }) => joined);

export const callFactsLabel = (call: Pick<ViewCall, "durationSeconds" | "people">) =>
  `${callLengthLabel(call.durationSeconds ?? 0)} · ${m.calls_format_people({ count: joinedCallPeople(call).length })}`;

const rsvpKeyOf = ({ rsvp }: ViewCallPerson) => rsvp ?? "pending";

export const callRsvpGroups = ({ people }: CallPeopleInput) => {
  const invitees = Array.filter(people, ({ invited }) => invited);

  return Array.filterMap(RSVP_ORDER, (key) =>
    pipe(
      Array.filter(invitees, (person) => rsvpKeyOf(person) === key),
      Option.liftPredicate(Array.isNonEmptyReadonlyArray),
      Option.map((grouped) => ({ key, label: rsvpLabel(key), people: grouped })),
    ),
  );
};

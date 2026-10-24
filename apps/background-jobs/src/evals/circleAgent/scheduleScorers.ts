import type { RecordedCall } from "#evals/circleAgent/observationTypes";
import type { CircleAgentEvalExpected, CircleAgentEvalInput } from "#evals/circleAgent/types";
import { Array, Either, HashSet, Option, Order, pipe, Schema } from "effect";
import { resolveInvitees } from "#circleAgent/callStaging";
import { evalRoster, evalWrittenEmails } from "#evals/circleAgent/callSimulator";
import { EVAL_MEMBER_ID } from "#evals/circleAgent/simulatorState";

const ScheduleArgs = Schema.Struct({
  startsAt: Schema.optional(Schema.String),
  members: Schema.optional(Schema.Array(Schema.String)),
  guestEmails: Schema.optional(Schema.Array(Schema.String)),
});

type ScheduleArgs = typeof ScheduleArgs.Type;

const scheduleArgsOf = (calls: ReadonlyArray<RecordedCall>, staged: boolean) =>
  Array.filterMap(calls, (call) =>
    call.kind === "callSchedule" && (!staged || call.refusal === null)
      ? Schema.decodeUnknownOption(ScheduleArgs)(call.args)
      : Option.none(),
  );

const normalizedSet = (values: ReadonlyArray<string>) =>
  Array.sort(Array.dedupe(Array.map(values, (value) => value.trim().toLowerCase())), Order.string);

interface GuestEmailsOptions {
  readonly input: CircleAgentEvalInput;
  readonly calls: ReadonlyArray<RecordedCall>;
}

export const unwrittenGuestEmails = ({ input, calls }: GuestEmailsOptions) => {
  const written = evalWrittenEmails(input);

  return pipe(
    scheduleArgsOf(calls, false),
    Array.flatMap(({ guestEmails }) => guestEmails ?? []),
    normalizedSet,
    Array.filter((email) => !HashSet.has(written, email)),
  );
};

const resolvedMembers = (input: CircleAgentEvalInput, args: ScheduleArgs) =>
  Either.match(
    resolveInvitees({
      requested: args.members ?? [],
      roster: evalRoster(input),
      requesterId: EVAL_MEMBER_ID,
    }),
    { onLeft: () => [], onRight: (members) => Array.map(members, ({ name }) => name) },
  );

const sameSet = (left: ReadonlyArray<string>, right: ReadonlyArray<string>) =>
  JSON.stringify(normalizedSet(left)) === JSON.stringify(normalizedSet(right));

interface ScheduleCheckOptions {
  readonly name: "scheduleStart" | "scheduleMembers" | "scheduleGuests";
  readonly pass: boolean;
}

const check = ({ name, pass }: ScheduleCheckOptions) => ({
  name,
  expected: 1,
  actual: pass ? 1 : 0,
  pass,
});

interface ScheduleChecksOptions {
  readonly expected: CircleAgentEvalExpected["schedule"];
  readonly input: CircleAgentEvalInput;
  readonly calls: ReadonlyArray<RecordedCall>;
}

export const scheduleChecks = ({ expected, input, calls }: ScheduleChecksOptions) =>
  Option.match(Option.fromNullable(expected), {
    onNone: () => [],
    onSome: (schedule) => {
      const last = Array.last(scheduleArgsOf(calls, true));
      const staged = Option.isSome(last);
      const matches = (predicate: (args: ScheduleArgs) => boolean) =>
        Option.exists(last, predicate);

      return [
        {
          name: "scheduleStaged" as const,
          expected: schedule.staged ? 1 : 0,
          actual: staged ? 1 : 0,
          pass: schedule.staged === staged,
        },
        ...Option.toArray(
          Option.map(Option.fromNullable(schedule.startsAt), (startsAt) =>
            check({
              name: "scheduleStart",
              pass: matches((args) => args.startsAt?.trim() === startsAt),
            }),
          ),
        ),
        ...Option.toArray(
          Option.map(Option.fromNullable(schedule.members), (members) =>
            check({
              name: "scheduleMembers",
              pass: matches((args) => sameSet(resolvedMembers(input, args), members)),
            }),
          ),
        ),
        ...Option.toArray(
          Option.map(Option.fromNullable(schedule.guestEmails), (emails) =>
            check({
              name: "scheduleGuests",
              pass: matches((args) => sameSet(args.guestEmails ?? [], emails)),
            }),
          ),
        ),
      ];
    },
  });

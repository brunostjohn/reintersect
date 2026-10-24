import type { CircleCallRoster } from "#circleAgent/callTypes";
import type { SimulatedResult, SimulatorState } from "#evals/circleAgent/simulatorState";
import type { CircleAgentEvalInput } from "#evals/circleAgent/types";
import { Array, Effect, Either, Option, pipe, Ref, Schema } from "effect";
import {
  planStagedCall,
  SCHEDULED_CALL_DEFAULT_MINUTES,
  stagedCallSummary,
  usableTimeZone,
  writtenEmails,
} from "#circleAgent/callStaging";
import { requestTexts, ScheduleCall } from "#circleAgent/scheduleCallTool";
import { requestTextOf } from "#evals/circleAgent/room";
import {
  EVAL_MEMBER_ID,
  evalNow,
  recordCall,
  toolFailure,
} from "#evals/circleAgent/simulatorState";

const UNREADABLE_SCHEDULE_MESSAGE =
  "ScheduleCall needs startsAt as YYYY-MM-DDTHH:MM, and members and guestEmails as lists of text.";

export const evalRoster = (input: CircleAgentEvalInput) =>
  Array.map(
    input.circleMembers ?? Option.toArray(Option.fromNullable(input.member)),
    (name, index): CircleCallRoster => ({
      memberId: name === input.member ? EVAL_MEMBER_ID : `member-eval-${index + 1}`,
      name,
      firstName: Option.getOrNull(Array.head(name.split(" "))),
    }),
  );

export const evalWrittenEmails = (input: CircleAgentEvalInput) =>
  writtenEmails(
    requestTexts({
      source: { text: requestTextOf(input) },
      thread: Option.map(Option.fromNullable(input.thread), ({ replies }) => ({
        replies: Array.map(replies, ({ kind, text }) => ({ authorKind: kind, text })),
      })),
    }),
  );

interface SimulateScheduleCallOptions {
  readonly input: CircleAgentEvalInput;
  readonly state: Ref.Ref<SimulatorState>;
}

export const simulateScheduleCall = ({ input, state }: SimulateScheduleCallOptions) =>
  Effect.fn("evals.circleAgent.simulateScheduleCall")(function* (args: unknown) {
    const timeZone = usableTimeZone(Option.fromNullable(input.timeZone));
    const planned = pipe(
      Schema.decodeUnknownEither(ScheduleCall.parametersSchema)(args),
      Either.mapLeft(() => UNREADABLE_SCHEDULE_MESSAGE),
      Either.flatMap((params) =>
        Either.map(
          planStagedCall({
            startsAt: params.startsAt,
            members: params.members ?? [],
            guestEmails: params.guestEmails ?? [],
            timeZone,
            nowMs: evalNow(input).getTime(),
            written: evalWrittenEmails(input),
            roster: evalRoster(input),
            requesterId: EVAL_MEMBER_ID,
          }),
          (plan) => ({ params, plan }),
        ),
      ),
    );
    const staged = Array.some(
      (yield* Ref.get(state)).calls,
      ({ kind, refusal }) => kind === "callSchedule" && refusal === null,
    );

    yield* recordCall(state, {
      tool: ScheduleCall.name,
      kind: "callSchedule",
      args,
      items: [],
      refusal: Either.isLeft(planned) ? "invalid" : null,
    });

    return Either.match(planned, {
      onLeft: (message) => Either.left(toolFailure(message)),
      onRight: ({ params, plan }) =>
        Either.right<unknown>(
          stagedCallSummary({
            plan,
            durationMinutes: params.durationMinutes ?? SCHEDULED_CALL_DEFAULT_MINUTES,
            title: params.title ?? null,
            timeZone,
            replaced: staged,
          }),
        ),
    }) satisfies SimulatedResult;
  });

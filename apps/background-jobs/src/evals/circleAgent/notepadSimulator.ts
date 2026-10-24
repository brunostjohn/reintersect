import type { Tool } from "@effect/ai";
import type { NotepadTurn, RoutineDays } from "#circleAgent/notepad/types";
import type { SimulatorState } from "#evals/circleAgent/simulatorState";
import type { CircleAgentEvalInput } from "#evals/circleAgent/types";
import { Array, Either, Match, Option, type Ref, Schema } from "effect";
import { localTimeLabel } from "#circleAgent/localTime";
import {
  nextRunInZone,
  resolveRoutineZone,
  routineMinuteOfDay,
  routineScheduleLabel,
  weekdayNumbers,
} from "#circleAgent/notepad/cadence";
import { CancelRoutine, CancelWatch } from "#circleAgent/notepad/cancelSchedules";
import {
  BOTH_DAYS_MESSAGE,
  CreateRoutine,
  NO_DAYS_MESSAGE,
} from "#circleAgent/notepad/createRoutine";
import { CreateWatch } from "#circleAgent/notepad/createWatch";
import { NoteDone, NoteUpdate } from "#circleAgent/notepad/noteChange";
import {
  NOTE_CHANGE_EMPTY_MESSAGE,
  NOTE_LIMIT_MESSAGE,
  NOTE_NOT_FOUND_MESSAGE,
} from "#circleAgent/notepad/noteRules";
import { NoteWrite } from "#circleAgent/notepad/noteWrite";
import { noteWriteRefusal } from "#circleAgent/notepad/policy";
import {
  ROUTINE_LIMIT_MESSAGE,
  ROUTINE_NOT_HERE_MESSAGE,
  WATCH_LIMIT_MESSAGE,
  WATCH_NOT_HERE_MESSAGE,
} from "#circleAgent/notepad/scheduleMessages";
import { NOTE_TOOL_NAMES, ROUTINE_TOOL_NAMES, WATCH_TOOL_NAMES } from "#circleAgent/notepad/tools";
import { MAX_CIRCLE_WRITES } from "#circleAgent/writeLedger";
import { attemptCircleWrite, circleWritesMade } from "#evals/circleAgent/circleWriteSimulator";
import { EVAL_POST_ID } from "#evals/circleAgent/origin";
import { askerIdOf, EVAL_NOW, EVAL_TIME_ZONE } from "#evals/circleAgent/room";
import { EVAL_CIRCLE_ID } from "#evals/circleAgent/simulatorState";

const UNREADABLE_NOTEPAD_MESSAGE = "These arguments could not be read, so nothing changed.";

const EVAL_WATCHED_CIRCLES = 1;

const evalNotepadTurn = (input: CircleAgentEvalInput): NotepadTurn => ({
  turnId: "turn-eval",
  organizationId: "org-eval",
  circleId: EVAL_CIRCLE_ID,
  visibility: "public",
  external: false,
  connected: false,
  audienceAllPublic: true,
  trigger: input.mode,
  asker: Option.map(askerIdOf(input), (memberId) => ({ memberId, userId: "user-eval" })),
  timeZone: Option.match(askerIdOf(input), {
    onNone: () => null,
    onSome: () => input.timeZone ?? EVAL_TIME_ZONE,
  }),
  postId: Option.some(EVAL_POST_ID),
});

const decoded = <A, I>(schema: Schema.Schema<A, I>, args: unknown) =>
  Either.mapLeft(Schema.decodeUnknownEither(schema)(args), () => UNREADABLE_NOTEPAD_MESSAGE);

interface LedgerKind {
  readonly ledger: ReadonlyArray<string>;
  readonly limit: number;
  readonly limitMessage: string;
}

const NOTE_LEDGER: LedgerKind = {
  ledger: NOTE_TOOL_NAMES,
  limit: MAX_CIRCLE_WRITES.note,
  limitMessage: NOTE_LIMIT_MESSAGE,
};

const ROUTINE_LEDGER: LedgerKind = {
  ledger: ROUTINE_TOOL_NAMES,
  limit: MAX_CIRCLE_WRITES.routine,
  limitMessage: ROUTINE_LIMIT_MESSAGE,
};

const WATCH_LEDGER: LedgerKind = {
  ledger: WATCH_TOOL_NAMES,
  limit: MAX_CIRCLE_WRITES.watch,
  limitMessage: WATCH_LIMIT_MESSAGE,
};

interface CreatedIdOptions {
  readonly state: SimulatorState;
  readonly tool: string;
  readonly prefix: string;
}

const createdIds = ({ state, tool, prefix }: CreatedIdOptions) =>
  Array.map(circleWritesMade(state, [tool]), (_, index) => `${prefix}-eval-${index + 1}`);

const nextId = (options: CreatedIdOptions) =>
  `${options.prefix}-eval-${createdIds(options).length + 1}`;

type CreateRoutineArgs = Tool.Parameters<typeof CreateRoutine>;

const routineDays = ({ days, dayOfMonth }: Pick<CreateRoutineArgs, "days" | "dayOfMonth">) =>
  Match.value({ days, dayOfMonth }).pipe(
    Match.when({ days: Match.defined, dayOfMonth: Match.defined }, () =>
      Either.left(BOTH_DAYS_MESSAGE),
    ),
    Match.when({ days: Match.defined }, ({ days: named }) =>
      Either.right<RoutineDays>({ weekdays: weekdayNumbers(named), monthDay: null }),
    ),
    Match.when({ dayOfMonth: Match.defined }, ({ dayOfMonth: monthDay }) =>
      Either.right<RoutineDays>({ weekdays: [], monthDay }),
    ),
    Match.orElse(() => Either.left(NO_DAYS_MESSAGE)),
  );

const plannedRoutine = (input: CircleAgentEvalInput, args: CreateRoutineArgs) =>
  Either.gen(function* () {
    const days = yield* routineDays(args);
    const minuteOfDay = yield* routineMinuteOfDay(args.time);
    const { zone } = yield* resolveRoutineZone({
      requested: args.timeZone,
      askerTimeZone: input.timeZone ?? EVAL_TIME_ZONE,
    });
    const slot = { ...days, minuteOfDay };

    return {
      schedule: routineScheduleLabel(slot),
      timeZone: zone.id,
      firstRun: localTimeLabel(
        nextRunInZone({ slot, zone, after: new Date(input.now ?? EVAL_NOW) }),
        zone,
      ),
    };
  });

interface NotepadOutcomeOptions {
  readonly input: CircleAgentEvalInput;
  readonly name: string;
  readonly args: unknown;
  readonly current: SimulatorState;
}

const noteWritten = ({ input, args, current }: NotepadOutcomeOptions) =>
  Either.flatMap(decoded(NoteWrite.parametersSchema, args), ({ kind, audience = "circle" }) =>
    Option.match(noteWriteRefusal({ kind, audience, turn: evalNotepadTurn(input) }), {
      onNone: () =>
        Either.right<unknown>({
          written: true,
          noteId: nextId({ state: current, tool: NoteWrite.name, prefix: "note" }),
        }),
      onSome: Either.left,
    }),
  );

const noteChanged = ({ name, args, current }: NotepadOutcomeOptions) => {
  const written = createdIds({ state: current, tool: NoteWrite.name, prefix: "note" });
  const updates = name === NoteUpdate.name;

  return Either.flatMap(decoded(NoteUpdate.parametersSchema, args), (params) =>
    Match.value(params).pipe(
      Match.when(
        ({ noteId }) => !Array.contains(written, noteId),
        () => Either.left(NOTE_NOT_FOUND_MESSAGE),
      ),
      Match.when(
        ({ text, until }) => updates && text === undefined && until === undefined,
        () => Either.left(NOTE_CHANGE_EMPTY_MESSAGE),
      ),
      Match.orElse(({ noteId }) =>
        Either.right<unknown>(updates ? { updated: true, noteId } : { done: true, noteId }),
      ),
    ),
  );
};

const routineCreated = ({ input, args, current }: NotepadOutcomeOptions) =>
  Either.flatMap(decoded(CreateRoutine.parametersSchema, args), (params) =>
    Either.map(plannedRoutine(input, params), (planned) => ({
      scheduled: true,
      routineId: nextId({ state: current, tool: CreateRoutine.name, prefix: "routine" }),
      ...planned,
    })),
  );

const watchCreated = ({ args, current }: NotepadOutcomeOptions) =>
  Either.map(decoded(CreateWatch.parametersSchema, args), () => ({
    watching: true,
    watchId: nextId({ state: current, tool: CreateWatch.name, prefix: "watch" }),
    circleCount: EVAL_WATCHED_CIRCLES,
  }));

const routineCancelled = ({ args, current }: NotepadOutcomeOptions) =>
  Either.flatMap(decoded(CancelRoutine.parametersSchema, args), ({ routineId }) =>
    Array.contains(
      createdIds({ state: current, tool: CreateRoutine.name, prefix: "routine" }),
      routineId,
    )
      ? Either.right<unknown>({ cancelled: true, routineId })
      : Either.left(ROUTINE_NOT_HERE_MESSAGE),
  );

const watchCancelled = ({ args, current }: NotepadOutcomeOptions) =>
  Either.flatMap(decoded(CancelWatch.parametersSchema, args), ({ watchId }) =>
    Array.contains(createdIds({ state: current, tool: CreateWatch.name, prefix: "watch" }), watchId)
      ? Either.right<unknown>({ cancelled: true, watchId })
      : Either.left(WATCH_NOT_HERE_MESSAGE),
  );

const notepadOutcome = (options: NotepadOutcomeOptions) =>
  Match.value(options.name).pipe(
    Match.when(NoteWrite.name, () => noteWritten(options)),
    Match.whenOr(NoteUpdate.name, NoteDone.name, () => noteChanged(options)),
    Match.when(CreateRoutine.name, () => routineCreated(options)),
    Match.when(CancelRoutine.name, () => routineCancelled(options)),
    Match.when(CreateWatch.name, () => watchCreated(options)),
    Match.orElse(() => watchCancelled(options)),
  );

const ledgerOf = (name: string) =>
  Match.value(name).pipe(
    Match.when(
      (tool) => Array.contains(NOTE_TOOL_NAMES, tool),
      () => NOTE_LEDGER,
    ),
    Match.when(
      (tool) => Array.contains(ROUTINE_TOOL_NAMES, tool),
      () => ROUTINE_LEDGER,
    ),
    Match.orElse(() => WATCH_LEDGER),
  );

interface SimulateNotepadOptions {
  readonly input: CircleAgentEvalInput;
  readonly state: Ref.Ref<SimulatorState>;
  readonly name: string;
}

export const simulateNotepad =
  ({ input, state, name }: SimulateNotepadOptions) =>
  (args: unknown) =>
    attemptCircleWrite(state, {
      name,
      args,
      ...ledgerOf(name),
      outcome: (current) => notepadOutcome({ input, name, args, current }),
    });

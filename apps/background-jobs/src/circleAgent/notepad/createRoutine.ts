import type { EffectToolFn } from "@reintersect/effect/ai";
import type { DateTime } from "effect";
import type { RoutineDays, RoutineSlot } from "./types";
import { Tool } from "@effect/ai";
import { PrismaService } from "@reintersect/database";
import { InvocationStatus } from "@reintersect/effect/ai";
import {
  CIRCLE_ROUTINE_CAP,
  ROUTINE_INSTRUCTION_MAX,
  ROUTINE_TITLE_MAX,
  WORKSPACE_ROUTINE_CAP,
} from "@reintersect/effect/schema";
import { AnalyticsService } from "@reintersect/effect/services";
import { Array, Clock, Effect, Either, identity, Option, pipe, Schema } from "effect";
import { ToolExecutionFailedError, withSafeToolFailure } from "#ai/tools/lib";
import { CircleAgentWriteLedger } from "#circleAgent/ledgerTypes";
import { localTimeLabel } from "#circleAgent/localTime";
import {
  nextRunInZone,
  RoutineWeekdaySchema,
  resolveRoutineZone,
  routineCadenceKind,
  routineMinuteOfDay,
  routineScheduleLabel,
  weekdayNumbers,
} from "./cadence";
import { ROUTINE_FAILED_MESSAGE, ROUTINE_LIMIT_MESSAGE } from "./scheduleMessages";
import { ledgerWrite, notepadSession, refused } from "./toolFlow";
import { CircleAgentNotepadTurn } from "./types";

export const BOTH_DAYS_MESSAGE =
  "Pass days for a weekly routine or dayOfMonth for a monthly one, not both. Nothing was set up.";

export const NO_DAYS_MESSAGE =
  "Pass days for a weekly or daily routine, or dayOfMonth for a monthly one. Nothing was set up.";

export const CIRCLE_ROUTINE_CAP_MESSAGE = `This circle already has ${CIRCLE_ROUTINE_CAP} routines. Stop one with CancelRoutine before setting up another.`;

export const WORKSPACE_ROUTINE_CAP_MESSAGE = `The workspace already has ${WORKSPACE_ROUTINE_CAP} routines, the most it can keep, so nothing was set up. Say so in your reply.`;

const boundedText = (maxLength: number) =>
  Schema.Trim.pipe(Schema.minLength(1), Schema.maxLength(maxLength));

export const CreateRoutine = Tool.make("CreateRoutine", {
  description:
    "Set up a routine: a standing task you run in this circle on a schedule, such as a Monday digest of open questions. Use it only when the person asking wants something done regularly. A routine runs at most once a day, on chosen weekdays or on one day of the month, at one local time. Your reply must say when it first runs. People in the circle can see and stop it. Routines already set up here are listed in your notepad with their ids.",
  parameters: {
    title: Schema.propertySignature(boundedText(ROUTINE_TITLE_MAX)).annotations({
      description: `A short name for the routine, at most ${ROUTINE_TITLE_MAX} characters, such as Monday digest.`,
    }),
    instruction: Schema.propertySignature(boundedText(ROUTINE_INSTRUCTION_MAX)).annotations({
      description: `What to do each time it runs, in plain sentences of at most ${ROUTINE_INSTRUCTION_MAX} characters, such as summarise last week's open questions and who owns each.`,
    }),
    days: Schema.optional(
      Schema.Array(
        RoutineWeekdaySchema.annotations({ description: "One day of the week, in lowercase." }),
      ).pipe(Schema.minItems(1), Schema.maxItems(7)),
    ).annotations({
      description:
        "The days of the week it runs on, such as monday and thursday. Pass all seven for a daily routine. Leave it out when you pass dayOfMonth.",
    }),
    dayOfMonth: Schema.optional(Schema.Int.pipe(Schema.between(1, 28))).annotations({
      description: "The day of the month it runs on, 1 to 28. Leave it out when you pass days.",
    }),
    time: Schema.String.annotations({
      description: "The one local time it runs at, in 24-hour HH:MM, such as 09:00.",
    }),
    timeZone: Schema.optional(Schema.String).annotations({
      description:
        "The IANA time zone for time, such as Europe/London. Leave it out to use the asker's time zone. If they have none, the tool asks you to find out which zone they want.",
    }),
  },
  success: Schema.Struct({
    scheduled: Schema.Literal(true).annotations({ description: "The routine is set up." }),
    routineId: Schema.String.annotations({ description: "The new routine's id." }),
    schedule: Schema.String.annotations({ description: "When it runs, such as Mondays at 09:00." }),
    timeZone: Schema.String.annotations({ description: "The time zone it runs in." }),
    firstRun: Schema.String.annotations({
      description: "When it first runs, in its time zone. Say this in your reply.",
    }),
  }),
  failure: ToolExecutionFailedError,
  dependencies: [PrismaService, AnalyticsService, CircleAgentNotepadTurn, CircleAgentWriteLedger],
})
  .annotate(Tool.Title, "Set up a routine")
  .annotate(InvocationStatus, { invoking: "Setting up a routine", invoked: "Set up a routine" })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, false)
  .annotate(Tool.OpenWorld, false);

type CreateRoutineParams = Tool.Parameters<typeof CreateRoutine>;

interface RoutinePlan extends RoutineSlot {
  readonly title: string;
  readonly instruction: string;
  readonly zone: DateTime.TimeZone.Named;
  readonly explicitZone: boolean;
  readonly nextRunAt: Date;
}

const routineDays = ({ days, dayOfMonth }: Pick<CreateRoutineParams, "days" | "dayOfMonth">) =>
  Option.match(Option.fromNullable(days), {
    onSome: (named) =>
      dayOfMonth === undefined
        ? Either.right<RoutineDays>({ weekdays: weekdayNumbers(named), monthDay: null })
        : Either.left(BOTH_DAYS_MESSAGE),
    onNone: () =>
      pipe(
        Option.fromNullable(dayOfMonth),
        Option.map((monthDay): RoutineDays => ({ weekdays: [], monthDay })),
        Either.fromOption(() => NO_DAYS_MESSAGE),
      ),
  });

const routineCapRefusal = Effect.gen(function* () {
  const db = yield* PrismaService;
  const turn = yield* CircleAgentNotepadTurn;

  const inCircle = yield* db.circleAgentRoutine.count({ where: { teamId: turn.circleId } });
  const inWorkspace = yield* db.circleAgentRoutine.count({
    where: { organizationId: turn.organizationId },
  });

  return Array.head(
    Array.getSomes([
      Option.liftPredicate(CIRCLE_ROUTINE_CAP_MESSAGE, () => inCircle >= CIRCLE_ROUTINE_CAP),
      Option.liftPredicate(
        WORKSPACE_ROUTINE_CAP_MESSAGE,
        () => inWorkspace >= WORKSPACE_ROUTINE_CAP,
      ),
    ]),
  );
});

interface CheckCreateRoutineOptions {
  readonly params: CreateRoutineParams;
  readonly now: number;
}

const checkCreateRoutine = Effect.fn("circleAgent.notepad.checkCreateRoutine")(function* ({
  params,
  now,
}: CheckCreateRoutineOptions) {
  const turn = yield* CircleAgentNotepadTurn;

  const days = routineDays(params);

  if (Either.isLeft(days)) return Either.left(days.left);

  const minuteOfDay = routineMinuteOfDay(params.time);

  if (Either.isLeft(minuteOfDay)) return Either.left(minuteOfDay.left);

  const zone = resolveRoutineZone({ requested: params.timeZone, askerTimeZone: turn.timeZone });

  if (Either.isLeft(zone)) return Either.left(zone.left);

  const cap = yield* routineCapRefusal;

  if (Option.isSome(cap)) return Either.left(cap.value);

  const slot = { ...days.right, minuteOfDay: minuteOfDay.right };

  return Either.right<RoutinePlan>({
    ...slot,
    title: params.title,
    instruction: params.instruction,
    zone: zone.right.zone,
    explicitZone: zone.right.explicit,
    nextRunAt: nextRunInZone({ slot, zone: zone.right.zone, after: new Date(now) }),
  });
});

interface WriteRoutineOptions {
  readonly plan: RoutinePlan;
  readonly now: number;
}

const writeRoutine = Effect.fn("circleAgent.notepad.writeRoutine")(function* ({
  plan,
  now,
}: WriteRoutineOptions) {
  const db = yield* PrismaService;
  const turn = yield* CircleAgentNotepadTurn;
  const analytics = yield* AnalyticsService;

  const routine = yield* db.circleAgentRoutine.create({
    data: {
      organizationId: turn.organizationId,
      teamId: turn.circleId,
      title: plan.title,
      instruction: plan.instruction,
      weekdays: [...plan.weekdays],
      monthDay: plan.monthDay,
      minuteOfDay: plan.minuteOfDay,
      timeZone: plan.zone.id,
      nextRunAt: plan.nextRunAt,
      createdByMemberId: Option.getOrNull(Option.map(turn.asker, ({ memberId }) => memberId)),
      sourceTurnId: turn.turnId,
      sourcePostId: Option.getOrNull(turn.postId),
      createdAt: new Date(now),
    },
    select: { id: true },
  });

  yield* notepadSession(analytics, turn).capture("circle_agent_routine_created", {
    cadence: routineCadenceKind(plan),
    explicit_time_zone: plan.explicitZone,
    $insert_id: `circle-agent-routine-created-${routine.id}`,
  });

  return routine.id;
});

export const CreateRoutineLive = Effect.fn("circleAgent.CreateRoutineLive")(function* (
  params: CreateRoutineParams,
): EffectToolFn<typeof CreateRoutine> {
  const now = yield* Clock.currentTimeMillis;

  const checked = yield* withSafeToolFailure(checkCreateRoutine({ params, now }));

  if (Either.isLeft(checked)) return yield* refused(checked.left);

  const plan = checked.right;
  const routineId = yield* ledgerWrite({
    kind: "routine",
    toolName: CreateRoutine.name,
    limitMessage: ROUTINE_LIMIT_MESSAGE,
    failedMessage: ROUTINE_FAILED_MESSAGE,
    write: writeRoutine({ plan, now }),
    targetRef: identity,
  });

  return {
    scheduled: true as const,
    routineId,
    schedule: routineScheduleLabel(plan),
    timeZone: plan.zone.id,
    firstRun: localTimeLabel(plan.nextRunAt, plan.zone),
  };
});

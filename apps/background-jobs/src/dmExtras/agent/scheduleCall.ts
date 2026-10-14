import type { StagedCall } from "#circleAgent/callTypes";
import { Tool, Toolkit } from "@effect/ai";
import { createId } from "@paralleldrive/cuid2";
import { effectToolkitToAiSdkToolset, InvocationStatus } from "@reintersect/effect/ai";
import { CALL_TITLE_MAX_LENGTH } from "@reintersect/zero/mutations";
import { Clock, Effect, Either, identity, Option, Ref, Schema } from "effect";
import {
  formatLocalTime,
  resolveStart,
  SCHEDULED_CALL_DEFAULT_MINUTES,
} from "#circleAgent/callStaging";
import { ScheduleCallRefusedError } from "#circleAgent/callTypes";
import { SCHEDULE_CALL_TOOL_NAME } from "#circleAgent/scheduleCallTool";

const DIRECT_CALL_MIN_MINUTES = 5;

const DIRECT_CALL_MAX_MINUTES = 240;

const START_DESCRIPTION =
  "When the call starts, as a local date and time in the asking person's time zone, written YYYY-MM-DDTHH:MM, such as 2026-10-01T15:00. Work it out from the request and the current time given in the message.";

const TITLE_DESCRIPTION = "A short name for the call. Leave it out when the request gives none.";

const STAGED_NEXT_STEP =
  "Nothing is booked yet. The call is created when you end the turn with Reply. In that reply, say the day, time and time zone above; the call card is added above your message.";

const REPLACED_NEXT_STEP = "This replaces the call you staged earlier in this turn.";

const describedText = (description: string, maxLength: number) =>
  Schema.Trim.pipe(
    Schema.nonEmptyString(),
    Schema.maxLength(maxLength),
    Schema.annotations({ description, jsonSchema: { type: "string", description } }),
  );

export const ScheduleDirectCall = Tool.make(SCHEDULE_CALL_TOOL_NAME, {
  description:
    "Get a call between the two people in this direct conversation ready to schedule, with the person who asked as its organizer. Use it only when the request gives the day and time clearly enough to act on. It checks the time and answers with the resolved local time; the call is created only when you then end the turn with Reply.",
  parameters: {
    startsAt: describedText(START_DESCRIPTION, 16),
    durationMinutes: Schema.optional(
      Schema.Int.pipe(Schema.between(DIRECT_CALL_MIN_MINUTES, DIRECT_CALL_MAX_MINUTES)),
    ).annotations({
      description: `How long the call runs, in minutes, ${DIRECT_CALL_MIN_MINUTES} to ${DIRECT_CALL_MAX_MINUTES}. Defaults to ${SCHEDULED_CALL_DEFAULT_MINUTES}.`,
    }),
    title: Schema.optional(describedText(TITLE_DESCRIPTION, CALL_TITLE_MAX_LENGTH)).annotations({
      description: TITLE_DESCRIPTION,
    }),
  },
  success: Schema.Struct({
    staged: Schema.Boolean,
    startsAt: Schema.String,
    durationMinutes: Schema.Number,
    title: Schema.NullOr(Schema.String),
    next: Schema.String,
  }),
  failure: ScheduleCallRefusedError,
})
  .annotate(Tool.Title, "Schedule Call")
  .annotate(InvocationStatus, { invoking: "Scheduling a call", invoked: "Set up a call" })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

const DirectCallToolkit = Toolkit.make(ScheduleDirectCall);

const refuse = (message: string) =>
  Effect.fail(new ScheduleCallRefusedError({ guidance: message, message }));

export const makeDirectScheduleCallTool = Effect.fn("dmExtras.agent.makeScheduleCallTool")(
  function* (timeZone: string) {
    const runtime = yield* Effect.runtime<never>();

    const staged = yield* Ref.make(Option.none<StagedCall>());

    const stage = Effect.fn("dmExtras.agent.stageCall")(function* ({
      startsAt,
      durationMinutes,
      title,
    }: Tool.Parameters<typeof ScheduleDirectCall>) {
      const nowMs = yield* Clock.currentTimeMillis;

      const scheduledFor = yield* Either.match(resolveStart({ startsAt, timeZone, nowMs }), {
        onLeft: refuse,
        onRight: Effect.succeed,
      });
      const call: StagedCall = {
        callId: createId(),
        title: title ?? null,
        scheduledFor,
        durationMinutes: durationMinutes ?? SCHEDULED_CALL_DEFAULT_MINUTES,
        timeZone,
        invitees: [],
        inviteEmails: [],
      };
      const replaced = yield* Ref.getAndSet(staged, Option.some(call));

      return {
        staged: true,
        startsAt: formatLocalTime({ at: scheduledFor, timeZone }),
        durationMinutes: call.durationMinutes,
        title: call.title,
        next: Option.isSome(replaced)
          ? `${REPLACED_NEXT_STEP} ${STAGED_NEXT_STEP}`
          : STAGED_NEXT_STEP,
      };
    });

    const tools = yield* effectToolkitToAiSdkToolset({
      toolkit: DirectCallToolkit,
      runtime,
      transformToolEffect: identity,
    }).pipe(
      Effect.provide(
        DirectCallToolkit.toLayer(
          Effect.succeed({
            ScheduleCall: stage,
          } satisfies Toolkit.HandlersFrom<(typeof DirectCallToolkit)["tools"]>),
        ),
      ),
    );

    return { tools, staged: Ref.get(staged) };
  },
);

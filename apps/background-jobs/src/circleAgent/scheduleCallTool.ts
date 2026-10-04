import type { CircleAgentAuthorKind } from "./contextTypes";
import type { ScheduleCallToolOptions } from "./toolkitTypes";
import { Tool, Toolkit } from "@effect/ai";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { effectToolkitToAiSdkToolset, InvocationStatus } from "@reintersect/effect/ai";
import { userDisplayName } from "@reintersect/effect/utils";
import { CALL_INVITEES_MAX, CALL_TITLE_MAX_LENGTH } from "@reintersect/zero/mutations";
import { Array, Clock, Effect, Either, identity, Option, Ref, Schema } from "effect";
import { ToolExecutionFailedError, withSafeToolFailure } from "#ai/tools/lib";
import { loadCircleRelationships } from "#calls/relationship/snapshot";
import {
  planStagedCall,
  SCHEDULED_CALL_DEFAULT_MINUTES,
  stagedCallSummary,
  writtenEmails,
} from "./callStaging";
import { type CircleCallRoster, ScheduleCallRefusedError, type StagedCall } from "./callTypes";
import { type KnownGuest, KnownGuestSchema, knownGuests } from "./knownGuests";

export const SCHEDULE_CALL_TOOL_NAME = "ScheduleCall";

const SCHEDULED_CALL_MIN_MINUTES = 5;

const SCHEDULED_CALL_MAX_MINUTES = 240;

const boundedText = (description: string, maxLength: number) =>
  Schema.Trim.pipe(
    Schema.nonEmptyString(),
    Schema.maxLength(maxLength),
    Schema.annotations({ description, jsonSchema: { type: "string", description } }),
  );

const START_DESCRIPTION =
  "When the call starts, as a local date and time in the asking member's time zone, written YYYY-MM-DDTHH:MM, such as 2026-10-01T15:00. Work it out from the request and the time given in the message.";

const MEMBER_DESCRIPTION =
  'One person in this circle to invite: the id of a person Mention (<Mention type="person" id="…">) or their name as written in the request.';

const EMAIL_DESCRIPTION =
  "The email address of one person outside Reintersect, exactly as someone wrote it in the request or this thread.";

export const ScheduleCall = Tool.make(SCHEDULE_CALL_TOOL_NAME, {
  description:
    "Get a call in this conversation ready to schedule for the member who asked, with them as its organizer. Use it only when the request gives the day and time and who to invite clearly enough to act on. It checks the time and the people and answers with the resolved local time; the call is created and invitations go out only when you then end the turn with Reply.",
  parameters: {
    startsAt: boundedText(START_DESCRIPTION, 16),
    durationMinutes: Schema.optional(
      Schema.Int.pipe(Schema.between(SCHEDULED_CALL_MIN_MINUTES, SCHEDULED_CALL_MAX_MINUTES)),
    ).annotations({
      description: `How long the call runs, in minutes, ${SCHEDULED_CALL_MIN_MINUTES} to ${SCHEDULED_CALL_MAX_MINUTES}. Defaults to ${SCHEDULED_CALL_DEFAULT_MINUTES}.`,
    }),
    title: Schema.optional(
      boundedText(
        "A short name for the call. Leave it out to use the conversation's title.",
        CALL_TITLE_MAX_LENGTH,
      ),
    ).annotations({
      description: "A short name for the call. Leave it out to use the conversation's title.",
    }),
    members: Schema.optional(
      Schema.Array(boundedText(MEMBER_DESCRIPTION, 200)).pipe(Schema.maxItems(CALL_INVITEES_MAX)),
    ).annotations({
      description:
        "People in this circle to invite. Leave out the member who asked, who organizes the call.",
    }),
    guestEmails: Schema.optional(
      Schema.Array(boundedText(EMAIL_DESCRIPTION, 254)).pipe(Schema.maxItems(CALL_INVITEES_MAX)),
    ).annotations({
      description:
        "Email addresses of people outside Reintersect to invite as guests, only ones someone wrote out in full. Never guess or complete an address.",
    }),
  },
  success: Schema.Struct({
    staged: Schema.Boolean,
    startsAt: Schema.String,
    durationMinutes: Schema.Number,
    title: Schema.NullOr(Schema.String),
    invited: Schema.Array(Schema.String),
    known: Schema.Array(KnownGuestSchema),
    next: Schema.String,
  }),
  failure: Schema.Union(ScheduleCallRefusedError, ToolExecutionFailedError),
  dependencies: [PrismaService],
})
  .annotate(Tool.Title, "Schedule Call")
  .annotate(InvocationStatus, { invoking: "Scheduling a call", invoked: "Set up a call" })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

const ScheduleCallToolkit = Toolkit.make(ScheduleCall);

interface LoadCircleRosterOptions {
  readonly circleId: string;
  readonly orgId: string;
}

const loadCircleRoster = Effect.fn("circleAgent.loadCircleRoster")(function* ({
  circleId,
  orgId,
}: LoadCircleRosterOptions) {
  const db = yield* PrismaService;

  const rows = yield* db.teamMember.findMany({
    where: {
      teamId: circleId,
      disabled: false,
      member: { deactivated: false, organizationId: orgId },
    },
    select: {
      memberId: true,
      member: { select: { user: { select: { name: true, firstName: true, lastName: true } } } },
    },
  });

  return Array.map(
    rows,
    ({ memberId, member }): CircleCallRoster => ({
      memberId,
      name: userDisplayName(member.user),
      firstName: member.user.firstName,
    }),
  );
});

interface RequestTextsOptions {
  readonly source: { readonly text: string };
  readonly thread: Option.Option<{
    readonly replies: ReadonlyArray<{
      readonly authorKind: CircleAgentAuthorKind;
      readonly text: string;
    }>;
  }>;
}

export const requestTexts = ({ source, thread }: RequestTextsOptions) => [
  source.text,
  ...Option.match(thread, {
    onNone: () => [],
    onSome: ({ replies }) =>
      Array.filterMap(replies, ({ authorKind, text }) =>
        authorKind === "member" || authorKind === "imported" ? Option.some(text) : Option.none(),
      ),
  }),
];

const refuse = (message: string) =>
  Effect.fail(new ScheduleCallRefusedError({ guidance: message, message }));

interface KnownGuestsForOptions {
  readonly organizationId: string;
  readonly circleId: string;
  readonly emails: ReadonlyArray<string>;
}

const knownGuestsFor = ({ organizationId, circleId, emails }: KnownGuestsForOptions) =>
  loadCircleRelationships({ organizationId, teamId: circleId, emails }).pipe(
    Effect.map((relationships) => knownGuests({ relationships, emails })),
    Effect.catchAll((error) =>
      Effect.logWarning("Could not read what the circle knows about the guests", {
        circleId,
        error: error._tag,
      }).pipe(Effect.as(Array.empty<KnownGuest>())),
    ),
  );

export const makeScheduleCallTool = Effect.fn("circleAgent.makeScheduleCallTool")(function* ({
  member,
  circleId,
  timeZone,
  writtenTexts,
  relationships,
  connectedCircle,
}: ScheduleCallToolOptions) {
  const runtime = yield* Effect.runtime<PrismaService>();

  const staged = yield* Ref.make(Option.none<StagedCall>());
  const written = writtenEmails(writtenTexts);

  const stage = Effect.fn("circleAgent.stageCall")(function* ({
    startsAt,
    durationMinutes,
    title,
    members,
    guestEmails,
  }: Tool.Parameters<typeof ScheduleCall>) {
    const nowMs = yield* Clock.currentTimeMillis;

    const roster = yield* withSafeToolFailure(loadCircleRoster({ circleId, orgId: member.orgId }));
    const plan = yield* Either.match(
      planStagedCall({
        startsAt,
        members: members ?? [],
        guestEmails: guestEmails ?? [],
        timeZone,
        nowMs,
        written,
        roster,
        requesterId: member.memberId,
      }),
      { onLeft: refuse, onRight: Effect.succeed },
    );
    const call: StagedCall = {
      callId: createId(),
      title: connectedCircle ? null : (title ?? null),
      scheduledFor: plan.scheduledFor,
      durationMinutes: durationMinutes ?? SCHEDULED_CALL_DEFAULT_MINUTES,
      timeZone,
      invitees: Array.map(plan.invitees, ({ memberId }) => ({
        participantId: createId(),
        memberId,
      })),
      inviteEmails: plan.guests,
    };
    const replaced = yield* Ref.getAndSet(staged, Option.some(call));
    const known =
      relationships && plan.guests.length > 0
        ? yield* knownGuestsFor({ organizationId: member.orgId, circleId, emails: plan.guests })
        : [];

    return stagedCallSummary({
      plan,
      durationMinutes: call.durationMinutes,
      title: call.title,
      timeZone,
      replaced: Option.isSome(replaced),
      known,
    });
  });

  const tools = yield* effectToolkitToAiSdkToolset({
    toolkit: ScheduleCallToolkit,
    runtime,
    transformToolEffect: identity,
  }).pipe(
    Effect.provide(
      ScheduleCallToolkit.toLayer(
        Effect.succeed({
          ScheduleCall: stage,
        } satisfies Toolkit.HandlersFrom<(typeof ScheduleCallToolkit)["tools"]>),
      ),
    ),
  );

  return { tools, staged: Ref.get(staged) };
});

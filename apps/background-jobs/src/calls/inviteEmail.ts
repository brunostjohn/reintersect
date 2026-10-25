import type { Prisma } from "@reintersect/database";
import { createHash, randomBytes } from "node:crypto";
import { buildCallIcs, googleCalendarUrl } from "@reintersect/calls";
import { PrismaService } from "@reintersect/database";
import { DEFAULT_CALL_DURATION_MINUTES, isDmCall } from "@reintersect/effect/calls";
import { getPublicCallRsvpPermalink } from "@reintersect/effect/schema";
import { shareUrl, userDisplayName } from "@reintersect/effect/utils";
import {
  createCallCancelledEmail,
  createCallInviteEmail,
  createCallMovedEmail,
  type EmailCallNoun,
  guestCallTitle,
} from "@reintersect/emails";
import { Config, Effect, Match, Option } from "effect";
import { CALL_EMAIL_SENDER, callJoinUrl } from "#calls/display";
import { recipientCallTime, recipientTimeZone } from "#calls/recipientTime";
import { emailSender, emailWorkspace } from "#lib/email";

const CALL_ORGANIZER_NAME = "Reintersect";

const callRsvpMailbox = Config.string("CALL_RSVP_MAILBOX").pipe(
  Config.withDefault("calls@rsvp.reintersect.com"),
);

const rsvpUrl = (token: string, choice: "going" | "maybe" | "declined") => {
  const url = new URL(getPublicCallRsvpPermalink({ origin: shareUrl, token }));

  url.searchParams.set("choice", choice);

  return url.toString();
};

export const CALL_INVITE_INCLUDE = {
  call: {
    include: {
      organization: { select: { name: true, logo: true, imageTransformedAt: true } },
    },
  },
  invitedBy: { include: { user: true } },
} satisfies Prisma.CallInviteInclude;

export type LoadedCallInvite = Prisma.CallInviteGetPayload<{ include: typeof CALL_INVITE_INCLUDE }>;

const inviteDetails = Effect.fn("calls.inviteDetails")(function* (invite: LoadedCallInvite) {
  const { call } = invite;
  const callTitle = call.title?.trim() || undefined;
  const workspaceName = call.organization.name;
  const noun: EmailCallNoun = isDmCall(call) ? "call" : "meeting";
  const mailbox = yield* Effect.orDie(callRsvpMailbox);

  return {
    callTitle,
    workspaceName,
    noun,
    title: guestCallTitle({ callTitle, workspaceName, noun }),
    description: call.note?.trim() || `A ${noun} with ${workspaceName} on Reintersect.`,
    inviterName: userDisplayName(invite.invitedBy.user),
    mailbox,
    schedule: Option.fromNullable(call.scheduledFor).pipe(
      Option.filter(() => call.status !== "live"),
      Option.map((at) => ({
        at,
        durationMinutes: call.durationMinutes ?? DEFAULT_CALL_DURATION_MINUTES,
        startMs: at.getTime(),
      })),
    ),
  };
});

type InviteDetails = Effect.Effect.Success<ReturnType<typeof inviteDetails>>;

const inviteSubject = (details: InviteDetails) => {
  if (Option.isNone(details.schedule)) {
    return `${details.inviterName} invited you to a ${details.noun} happening now`;
  }
  if (details.callTitle)
    return `${details.inviterName} invited you to a ${details.noun}: ${details.callTitle}`;

  return `${details.inviterName} invited you to a ${details.noun} with ${details.workspaceName}`;
};

const inviteWorkspace = (invite: LoadedCallInvite) =>
  emailWorkspace({ id: invite.call.organizationId, ...invite.call.organization });

interface RecipientStartsAtOptions {
  readonly details: InviteDetails;
  readonly invite: LoadedCallInvite;
}

const recipientStartsAt = Effect.fn("calls.recipientStartsAt")(function* ({
  details,
  invite,
}: RecipientStartsAtOptions) {
  const timeZone = yield* recipientTimeZone({
    organizationId: invite.call.organizationId,
    email: invite.email,
  });

  return Option.map(details.schedule, ({ at }) => recipientCallTime({ at, timeZone }));
});

type CalendarMethod = "REQUEST" | "CANCEL";

interface CalendarAttachmentsOptions {
  details: InviteDetails;
  invite: LoadedCallInvite;
  method: CalendarMethod;
  url: string;
}

const calendarEvent = ({ details, invite, method, url }: CalendarAttachmentsOptions) =>
  Option.map(details.schedule, ({ durationMinutes, startMs }) =>
    buildCallIcs({
      callId: invite.callId,
      title: details.title,
      description: `${details.description}\n\nJoin the ${details.noun}: ${url}`,
      url,
      startMs,
      durationMinutes,
      sequence: invite.call.scheduleSequence + (method === "CANCEL" ? 1 : 0),
      method,
      organizer: { name: CALL_ORGANIZER_NAME, email: details.mailbox },
      attendees: [{ email: invite.email }],
    }),
  );

const calendarAttachments = (options: CalendarAttachmentsOptions) =>
  Option.match(calendarEvent(options), {
    onNone: () => Effect.succeed([]),
    onSome: (event) =>
      Effect.map(event, (content) => [
        {
          filename: "invite.ics",
          content,
          contentType: `text/calendar; method=${options.method}`,
        },
      ]),
  });

export interface CallInviteCalendarOptions {
  readonly invite: LoadedCallInvite;
  readonly token: string;
}

const inviteJoinUrl = ({ invite, token }: CallInviteCalendarOptions) =>
  `${callJoinUrl(invite.call.shareToken)}?invite=${encodeURIComponent(token)}`;

const issueInviteToken = Effect.fn("calls.issueInviteToken")(function* (inviteId: string) {
  const db = yield* PrismaService;

  const token = yield* Effect.sync(() => randomBytes(32).toString("base64url"));
  const tokenHash = createHash("sha256").update(token).digest("hex");

  yield* db.callInvite.update({ where: { id: inviteId }, data: { tokenHash } });
  return token;
});

interface InviteLinksOptions {
  readonly details: InviteDetails;
  readonly invite: LoadedCallInvite;
}

const issueInviteLinks = Effect.fn("calls.issueInviteLinks")(function* ({
  details,
  invite,
}: InviteLinksOptions) {
  const token = yield* issueInviteToken(invite.id);

  const url = inviteJoinUrl({ invite, token });
  const attachments = yield* calendarAttachments({ details, invite, method: "REQUEST", url });
  const schedule = Option.getOrUndefined(details.schedule);

  return {
    token,
    url,
    attachments,
    rsvpUrls: schedule
      ? {
          going: rsvpUrl(token, "going"),
          maybe: rsvpUrl(token, "maybe"),
          declined: rsvpUrl(token, "declined"),
        }
      : undefined,
    googleCalendarUrl: schedule
      ? googleCalendarUrl({
          title: details.title,
          description: details.description,
          url,
          startMs: schedule.startMs,
          durationMinutes: schedule.durationMinutes,
        })
      : undefined,
  };
});

export const prepareCallInviteEmail = Effect.fn("calls.prepareInviteEmail")(function* (
  invite: LoadedCallInvite,
) {
  const details = yield* inviteDetails(invite);
  const links = yield* issueInviteLinks({ details, invite });

  const schedule = Option.getOrUndefined(details.schedule);
  const sender = yield* emailSender(invite.invitedBy);
  const workspace = yield* inviteWorkspace(invite);
  const startsAtLabel = yield* recipientStartsAt({ details, invite });

  const email = {
    from: CALL_EMAIL_SENDER,
    to: invite.email,
    replyTo: details.mailbox,
    subject: inviteSubject(details),
    react: createCallInviteEmail({
      url: links.url,
      inviterName: details.inviterName,
      sender,
      assetOrigin: shareUrl,
      workspace,
      callTitle: details.callTitle,
      startsAtLabel: Option.getOrUndefined(startsAtLabel),
      durationMinutes: schedule?.durationMinutes,
      note: invite.call.note?.trim() || undefined,
      rsvpUrls: links.rsvpUrls,
      googleCalendarUrl: links.googleCalendarUrl,
      noun: details.noun,
    }),
    attachments: links.attachments,
  };

  return { email, token: links.token };
});

export interface CallMove {
  readonly movedByMemberId: string;
  readonly previousScheduledForMs: number;
  readonly scheduleSequence: number;
}

export interface PrepareCallMovedEmailOptions {
  readonly invite: LoadedCallInvite;
  readonly move: CallMove;
}

export const prepareCallMovedEmail = Effect.fn("calls.prepareMovedEmail")(function* ({
  invite,
  move,
}: PrepareCallMovedEmailOptions) {
  const db = yield* PrismaService;

  const details = yield* inviteDetails(invite);
  const schedule = yield* Effect.orDie(details.schedule);
  const mover = yield* db.member.findUnique({
    where: { id: move.movedByMemberId },
    include: { user: true },
  });
  const links = yield* issueInviteLinks({ details, invite });

  const person = mover ?? invite.invitedBy;
  const moverName = userDisplayName(person.user);
  const sender = yield* emailSender(person);
  const workspace = yield* inviteWorkspace(invite);
  const timeZone = yield* recipientTimeZone({
    organizationId: invite.call.organizationId,
    email: invite.email,
  });

  const email = {
    from: CALL_EMAIL_SENDER,
    to: invite.email,
    replyTo: details.mailbox,
    subject: `Moved: ${details.callTitle ?? `${details.noun} with ${details.workspaceName}`}`,
    react: createCallMovedEmail({
      url: links.url,
      moverName,
      sender,
      assetOrigin: shareUrl,
      workspace,
      callTitle: details.callTitle,
      startsAtLabel: recipientCallTime({ at: schedule.at, timeZone }),
      previousStartsAtLabel: recipientCallTime({
        at: new Date(move.previousScheduledForMs),
        timeZone,
      }),
      durationMinutes: schedule.durationMinutes,
      rsvpUrls: links.rsvpUrls,
      googleCalendarUrl: links.googleCalendarUrl,
      noun: details.noun,
    }),
    attachments: links.attachments,
  };

  return { email, token: links.token };
});

export const prepareCallCancelledEmail = Effect.fn("calls.prepareCancelledEmail")(function* (
  invite: LoadedCallInvite,
) {
  const details = yield* inviteDetails(invite);

  const url = callJoinUrl(invite.call.shareToken);
  const attachments = yield* calendarAttachments({ details, invite, method: "CANCEL", url });
  const sender = yield* emailSender(invite.invitedBy);
  const workspace = yield* inviteWorkspace(invite);
  const startsAtLabel = yield* recipientStartsAt({ details, invite });

  return {
    from: CALL_EMAIL_SENDER,
    to: invite.email,
    replyTo: details.mailbox,
    subject: details.callTitle
      ? `Cancelled: ${details.callTitle}`
      : `Cancelled: ${details.noun} with ${details.workspaceName}`,
    react: createCallCancelledEmail({
      inviterName: details.inviterName,
      sender,
      workspace,
      callTitle: details.callTitle,
      startsAtLabel: Option.getOrUndefined(startsAtLabel),
      noun: details.noun,
      assetOrigin: shareUrl,
    }),
    attachments,
  };
});

const calendarMethod = (invite: LoadedCallInvite) =>
  Match.value(invite.call.status).pipe(
    Match.when("scheduled", () =>
      Option.some<CalendarMethod>(invite.cancelledAt === null ? "REQUEST" : "CANCEL"),
    ),
    Match.when("cancelled", () => Option.some<CalendarMethod>("CANCEL")),
    Match.orElse(() => Option.none<CalendarMethod>()),
  );

export const prepareCallInviteCalendar = Effect.fn("calls.prepareInviteCalendar")(function* ({
  invite,
  token,
}: CallInviteCalendarOptions) {
  const details = yield* inviteDetails(invite);

  const event = Option.flatMap(calendarMethod(invite), (method) =>
    calendarEvent({
      details,
      invite,
      method,
      url:
        method === "CANCEL"
          ? callJoinUrl(invite.call.shareToken)
          : inviteJoinUrl({ invite, token }),
    }),
  );

  return yield* Effect.transposeOption(event);
});

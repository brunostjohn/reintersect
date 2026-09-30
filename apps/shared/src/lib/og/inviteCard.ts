import type { SharedRsvp } from "$lib/types";
import type { RecapCardImages } from "./types";
import { m } from "@reintersect/copy/messages";
import { Array, Match, Option } from "effect";
import { type RsvpClosedReason, rsvpClosedReason, rsvpTitle } from "$lib/rsvp";
import { cardFace, cardWorkspace, FACT_SEPARATOR, markDots } from "./facesCard";

const STABLE_LOCALE = "en-US";

const CARD_DAY = new Intl.DateTimeFormat(STABLE_LOCALE, {
  weekday: "short",
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

const CARD_TIME = new Intl.DateTimeFormat(STABLE_LOCALE, {
  hour: "numeric",
  minute: "2-digit",
  timeZone: "UTC",
  timeZoneName: "short",
});

const inviteCardTime = (at: number) =>
  Array.join([CARD_DAY.format(at), CARD_TIME.format(at)], FACT_SEPARATOR);

const closedHeadline = Match.type<RsvpClosedReason>().pipe(
  Match.when("live", () => m.calls_rsvp_live_title()),
  Match.when("ended", () => m.calls_rsvp_ended_title()),
  Match.when("cancelled", () => m.calls_rsvp_cancelled_title()),
  Match.exhaustive,
);

export const inviteCard = ({ call, inviter, invite }: SharedRsvp, images: RecapCardImages) => ({
  title: rsvpTitle(call),
  headline: Option.match(rsvpClosedReason({ status: call.status, closed: invite.closed }), {
    onNone: () => m.calls_rsvp_invited_by({ name: inviter.name }),
    onSome: closedHeadline,
  }),
  workspace: cardWorkspace({ name: call.workspaceName, logo: images.logo }),
  workspaceName: call.workspaceName,
  facts: Option.getOrNull(Option.map(Option.fromNullable(call.scheduledFor), inviteCardTime)),
  dots: markDots([cardFace(images.photos)(inviter)]),
});

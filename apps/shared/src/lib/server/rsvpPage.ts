import type { RsvpActionResult, RsvpCalendarLinks, RsvpInvite } from "$lib/rsvp";
import type { SharedRsvp } from "$lib/types";
import type {
  SharedRsvpClosedError,
  SharedRsvpFailure,
  SharedRsvpMissingError,
  SharedRsvpUnavailableError,
} from "./errors";
import { m } from "@reintersect/copy/messages";
import { apolloRecapImages, PLAIN_RECAP_IMAGES } from "@reintersect/recap-svelte/images";
import { error, fail } from "@sveltejs/kit";
import { type Cause, Config, Effect, Either, Match, Option } from "effect";
import { firstLetter, paletteColor, personInitials } from "$lib/initials";
import { rsvpChoiceFrom, rsvpClosedReason, rsvpTitle } from "$lib/rsvp";
import { googleCalendarUrl } from "$lib/rsvpCalendar";
import { sharedApolloOrigin, sharedDashboardOrigin, sharedOrigin } from "./deployment";
import { readSharedRsvp, recordSharedRsvp } from "./rsvpApi";
import { rsvpMetaTags } from "./rsvpMeta";
import { runShared } from "./runtime";

const RSVP_ANSWER_FIELD = "response";

const RSVP_FAILED: RsvpActionResult = { answer: null, closed: null, failed: true };

const trimOrigin = (origin: string) => origin.replace(/\/+$/u, "");

interface SharedRsvpUrlOptions {
  readonly origin: string;
  readonly token: string;
}

export const sharedRsvpUrl = ({ origin, token }: SharedRsvpUrlOptions) =>
  `${trimOrigin(origin)}/rsvp/${encodeURIComponent(token)}`;

interface RsvpJoinUrlOptions {
  readonly dashboardOrigin: string;
  readonly shareToken: string;
  readonly token: string;
}

export const rsvpJoinUrl = ({ dashboardOrigin, shareToken, token }: RsvpJoinUrlOptions) =>
  `${trimOrigin(dashboardOrigin)}/call/${encodeURIComponent(shareToken)}` +
  `?invite=${encodeURIComponent(token)}`;

const rsvpInvite = (
  { call, inviter, invite }: SharedRsvp,
  imagesOrigin: Option.Option<string>,
): RsvpInvite => {
  const images = Option.match(imagesOrigin, {
    onNone: () => PLAIN_RECAP_IMAGES,
    onSome: apolloRecapImages,
  });
  const logo = { image: call.workspaceLogo, imageTransformedAt: call.workspaceLogoTransformedAt };

  return {
    title: rsvpTitle(call),
    workspaceName: call.workspaceName,
    logo: {
      src: images.src(logo.image),
      srcset: images.avatarSrcset(logo),
      initial: firstLetter(call.workspaceName),
      color: paletteColor(call.workspaceName),
    },
    inviter: {
      id: inviter.id,
      name: inviter.name,
      initials: personInitials(inviter.name),
      src: images.src(inviter.image),
      srcset: images.avatarSrcset(inviter),
    },
    scheduledFor: call.scheduledFor,
    answer: invite.rsvp,
    closed: Option.getOrNull(rsvpClosedReason({ status: call.status, closed: invite.closed })),
  };
};

interface RsvpCalendarOptions {
  readonly rsvp: SharedRsvp;
  readonly pageUrl: string;
}

const rsvpCalendar = ({ rsvp: { call }, pageUrl }: RsvpCalendarOptions) =>
  Option.map(
    Option.fromNullable(call.scheduledFor),
    (startsAt): RsvpCalendarLinks => ({
      ics: `${pageUrl}/invite.ics`,
      google: googleCalendarUrl({
        title: rsvpTitle(call),
        startsAt,
        endsAt: call.endsAt,
        details: m.calls_rsvp_calendar_details({ url: pageUrl }),
      }),
    }),
  );

const sharedRsvpPage = Effect.fn("shared.rsvp.page")(function* (token: string) {
  const origin = yield* Effect.orDie(sharedOrigin);
  const dashboardOrigin = yield* Effect.orDie(sharedDashboardOrigin);
  const imagesOrigin = yield* Effect.orDie(Config.option(sharedApolloOrigin));

  const rsvp = yield* readSharedRsvp(token);
  const pageUrl = sharedRsvpUrl({ origin, token });

  return {
    invite: rsvpInvite(rsvp, imagesOrigin),
    joinUrl: rsvpJoinUrl({ dashboardOrigin, shareToken: rsvp.call.shareToken, token }),
    calendar: Option.getOrNull(rsvpCalendar({ rsvp, pageUrl })),
    meta: rsvpMetaTags({ rsvp, pageUrl }),
  };
});

const missingInvite = () => error(404, { message: m.calls_rsvp_missing_title(), kind: "missing" });

const sharedRsvpHttpError = Match.type<SharedRsvpFailure>().pipe(
  Match.tagsExhaustive({
    SharedRsvpMissingError: missingInvite,
    SharedRsvpUnavailableError: () =>
      error(503, { message: m.calls_rsvp_failed_title(), kind: "failed" }),
  }),
);

export const loadSharedRsvpPage = async (token: string) =>
  Either.getOrElse(await runShared(sharedRsvpPage(token).pipe(Effect.either)), sharedRsvpHttpError);

const rsvpAnswer = Effect.fn("shared.rsvp.answer")(function* (token: string, request: Request) {
  const form = yield* Effect.promise(() => request.formData());
  const choice = yield* rsvpChoiceFrom(form.get(RSVP_ANSWER_FIELD));

  const { response } = yield* recordSharedRsvp({ token, choice });

  return response;
});

type RsvpAnswerFailure =
  | SharedRsvpMissingError
  | SharedRsvpClosedError
  | SharedRsvpUnavailableError
  | Cause.NoSuchElementException;

const rsvpAnswerFailure = Match.type<RsvpAnswerFailure>().pipe(
  Match.tagsExhaustive({
    SharedRsvpMissingError: missingInvite,
    SharedRsvpClosedError: ({ reason }) =>
      fail(409, { answer: null, closed: reason, failed: false } satisfies RsvpActionResult),
    SharedRsvpUnavailableError: () => fail(503, RSVP_FAILED),
    NoSuchElementException: () => fail(400, RSVP_FAILED),
  }),
);

export const recordSharedRsvpAnswer = async (token: string, request: Request) =>
  Either.match(await runShared(rsvpAnswer(token, request).pipe(Effect.either)), {
    onRight: (answer): RsvpActionResult => ({ answer, closed: null, failed: false }),
    onLeft: rsvpAnswerFailure,
  });

import type { CircleCallRoster } from "./callTypes";
import type { KnownGuest } from "./knownGuests";
import { CALL_INVITEES_MAX } from "@reintersect/zero/mutations";
import { Array, DateTime, Duration, Either, HashSet, Option, pipe, String } from "effect";

export const SCHEDULED_CALL_DEFAULT_MINUTES = 30;

const SCHEDULED_CALL_MAX_AHEAD = Duration.days(366);

const SCHEDULED_CALL_FALLBACK_TIME_ZONE = "UTC";

const LOCAL_START_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/u;

const WRITTEN_EMAIL_PATTERN = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/gu;

const LOCAL_TIME_FORMAT: Intl.DateTimeFormatOptions = {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
};

export const usableTimeZone = (timeZone: Option.Option<string>) =>
  pipe(
    timeZone,
    Option.filter((zone) => Option.isSome(DateTime.zoneMakeNamed(zone))),
    Option.getOrElse(() => SCHEDULED_CALL_FALLBACK_TIME_ZONE),
  );

export interface FormatLocalTimeOptions {
  readonly at: number;
  readonly timeZone: string;
}

export const formatLocalTime = ({ at, timeZone }: FormatLocalTimeOptions) =>
  `${new Intl.DateTimeFormat("en-GB", { ...LOCAL_TIME_FORMAT, timeZone }).format(at)} (${timeZone})`;

export interface ResolveStartOptions {
  readonly startsAt: string;
  readonly timeZone: string;
  readonly nowMs: number;
}

const sameDay = (parts: DateTime.DateTime.PartsWithWeekday, match: RegExpExecArray) =>
  parts.year === Number(match[1]) &&
  parts.month === Number(match[2]) &&
  parts.day === Number(match[3]);

export const resolveStart = ({ startsAt, timeZone, nowMs }: ResolveStartOptions) => {
  const written = startsAt.trim();

  return pipe(
    Option.fromNullable(LOCAL_START_PATTERN.exec(written)),
    Option.flatMap((match) =>
      pipe(
        DateTime.makeZoned(written, { timeZone, adjustForTimeZone: true }),
        Option.filter((zoned) => sameDay(DateTime.toParts(zoned), match)),
      ),
    ),
    Either.fromOption(
      () =>
        `startsAt must be a real local date and time written YYYY-MM-DDTHH:MM, such as 2026-10-01T15:00; "${written}" is not.`,
    ),
    Either.map(DateTime.toEpochMillis),
    Either.filterOrLeft(
      (at) => at > nowMs,
      () =>
        `${formatLocalTime({ at: nowMs, timeZone })} is now, and ${written} in ${timeZone} has already passed. Ask for a time that is still ahead.`,
    ),
    Either.filterOrLeft(
      (at) => at - nowMs <= Duration.toMillis(SCHEDULED_CALL_MAX_AHEAD),
      () => `${written} is more than a year away. Check the date with them before scheduling it.`,
    ),
  );
};

export const writtenEmails = (texts: ReadonlyArray<string>) =>
  HashSet.fromIterable(
    Array.flatMap(texts, (text) =>
      Array.map(Array.fromIterable(text.matchAll(WRITTEN_EMAIL_PATTERN)), ([email]) =>
        email.toLowerCase(),
      ),
    ),
  );

export interface CheckGuestEmailsOptions {
  readonly requested: ReadonlyArray<string>;
  readonly written: HashSet.HashSet<string>;
}

export const checkGuestEmails = ({ requested, written }: CheckGuestEmailsOptions) =>
  Either.right(Array.dedupe(Array.map(requested, (email) => email.trim().toLowerCase()))).pipe(
    Either.filterOrLeft(
      (emails) => Array.every(emails, (email) => HashSet.has(written, email)),
      (emails) =>
        `Nobody wrote ${Array.filter(emails, (email) => !HashSet.has(written, email)).join(", ")} in the request or this thread, so it is not invited. Invite a guest only by an address someone wrote out in full; ask for it instead of guessing or completing one.`,
    ),
  );

const foldName = (value: string) =>
  value
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/^@/u, "")
    .replace(/\s+/gu, " ")
    .trim()
    .toLowerCase();

interface RosterMatchOptions {
  readonly requested: string;
  readonly roster: ReadonlyArray<CircleCallRoster>;
}

const nonEmptyMatches = (matches: ReadonlyArray<CircleCallRoster>) =>
  Option.liftPredicate(matches, Array.isNonEmptyReadonlyArray);

const rosterMatches = ({ requested, roster }: RosterMatchOptions) => {
  const wanted = foldName(requested);

  return pipe(
    nonEmptyMatches(Array.filter(roster, ({ memberId }) => memberId === requested.trim())),
    Option.orElse(() =>
      nonEmptyMatches(Array.filter(roster, ({ name }) => foldName(name) === wanted)),
    ),
    Option.getOrElse(() =>
      Array.filter(
        roster,
        ({ name, firstName }) =>
          foldName(firstName ?? "") === wanted || foldName(name).startsWith(`${wanted} `),
      ),
    ),
  );
};

const matchProblem = (requested: string, matches: ReadonlyArray<CircleCallRoster>) =>
  Array.match(matches, {
    onEmpty: () => `Nobody in this circle is called "${requested}".`,
    onNonEmpty: (all) =>
      `"${requested}" could be ${Array.map(all, ({ name }) => name).join(" or ")}.`,
  });

export interface ResolveInviteesOptions {
  readonly requested: ReadonlyArray<string>;
  readonly roster: ReadonlyArray<CircleCallRoster>;
  readonly requesterId: string;
}

export const resolveInvitees = ({ requested, roster, requesterId }: ResolveInviteesOptions) => {
  const [problems, found] = Array.partitionMap(
    Array.filter(requested, (name) => String.isNonEmpty(name.trim())),
    (name) => {
      const matches = rosterMatches({ requested: name, roster });

      return Either.right(matches).pipe(
        Either.filterOrLeft(
          (candidates) => candidates.length === 1,
          (candidates) => matchProblem(name, candidates),
        ),
      );
    },
  );

  return Either.right(
    pipe(
      Array.flatten(found),
      Array.dedupeWith((left, right) => left.memberId === right.memberId),
      Array.filter(({ memberId }) => memberId !== requesterId),
    ),
  ).pipe(
    Either.filterOrLeft(
      () => problems.length === 0,
      () =>
        `${problems.join(" ")} Ask who they meant. Only members of this circle can be invited by name; invite anyone else by an email address someone wrote out.`,
    ),
  );
};

export interface PlanStagedCallOptions {
  readonly startsAt: string;
  readonly members: ReadonlyArray<string>;
  readonly guestEmails: ReadonlyArray<string>;
  readonly timeZone: string;
  readonly nowMs: number;
  readonly written: HashSet.HashSet<string>;
  readonly roster: ReadonlyArray<CircleCallRoster>;
  readonly requesterId: string;
}

export const planStagedCall = (options: PlanStagedCallOptions) =>
  pipe(
    Either.all({
      scheduledFor: resolveStart(options),
      guests: checkGuestEmails({ requested: options.guestEmails, written: options.written }),
      invitees: resolveInvitees({
        requested: options.members,
        roster: options.roster,
        requesterId: options.requesterId,
      }),
    }),
    Either.filterOrLeft(
      ({ guests, invitees }) => guests.length + invitees.length <= CALL_INVITEES_MAX,
      () => `A call can invite at most ${CALL_INVITEES_MAX} people.`,
    ),
  );

export type StagedCallPlan = Either.Either.Right<ReturnType<typeof planStagedCall>>;

export interface StagedCallSummaryOptions {
  readonly plan: StagedCallPlan;
  readonly durationMinutes: number;
  readonly title: string | null;
  readonly timeZone: string;
  readonly replaced: boolean;
  readonly known?: ReadonlyArray<KnownGuest>;
}

const STAGED_NEXT_STEP =
  "Nothing is booked yet. The call is created, and invitations go out, when you end the turn with Reply. In that reply, say the day, time and time zone above and who is invited; the call card is added under your message.";

const REPLACED_NEXT_STEP = "This replaces the call you staged earlier in this turn.";

const KNOWN_GUESTS_NOTE =
  "known lists guests this circle has talked to before: the day of the last call and what is still owed on each side. Mention it in a sentence only when it helps.";

export const stagedCallSummary = ({
  plan,
  durationMinutes,
  title,
  timeZone,
  replaced,
  known = [],
}: StagedCallSummaryOptions) => ({
  staged: true,
  startsAt: formatLocalTime({ at: plan.scheduledFor, timeZone }),
  durationMinutes,
  title,
  invited: [...Array.map(plan.invitees, ({ name }) => name), ...plan.guests],
  known,
  next: Array.join(
    [
      ...(replaced ? [REPLACED_NEXT_STEP] : []),
      STAGED_NEXT_STEP,
      ...(known.length === 0 ? [] : [KNOWN_GUESTS_NOTE]),
    ],
    " ",
  ),
});

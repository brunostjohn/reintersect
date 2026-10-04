import type { ConnectConversionChoice } from "@reintersect/effect/schema";
import type { ConversionOwnPeer, ConversionPhase } from "./types";
import { connectIdentity } from "@reintersect/connect-svelte/connectIdentity";
import { m } from "@reintersect/copy/messages";
import { Array, Duration, Match, Option } from "effect";

interface ConversionClock {
  readonly endsAt: number;
  readonly now: number;
}

interface ConversionDeadline {
  readonly endsAt: number;
  readonly phase: ConversionPhase;
}

interface ChoiceFailure {
  readonly _tag: string;
  readonly failure?: { readonly _tag: string };
}

const LAST_DAY_MS = Duration.toMillis(Duration.days(1));
const LAST_WEEK_MS = Duration.toMillis(Duration.days(7));
const PHASE_EDGES_MS = [LAST_WEEK_MS, LAST_DAY_MS, 0];

const DEADLINE_DAY: Intl.DateTimeFormatOptions = {
  weekday: "long",
  month: "long",
  day: "numeric",
};
const DEADLINE_HOUR: Intl.DateTimeFormatOptions = {
  ...DEADLINE_DAY,
  hour: "numeric",
  minute: "2-digit",
};

export const CONVERSION_CHOICES: ReadonlyArray<ConnectConversionChoice> = ["reintersect", "slack"];

export const CONVERSION_CHOICE_LABELS: Record<ConnectConversionChoice, () => string> = {
  reintersect: m.connect_conversion_transition_switch,
  slack: m.connect_conversion_transition_stay,
};

export const pendingConversion = (own: ConversionOwnPeer) =>
  Option.all({
    endsAt: Option.fromNullable(own.transitionEndsAt),
    source: Option.fromNullable(own.convertedFromPeer),
  }).pipe(
    Option.filter(() => connectIdentity(own).live),
    Option.map(({ endsAt, source }) => ({
      peerId: own.id,
      endsAt,
      channel: Option.fromNullable(source.slackChannelName).pipe(
        Option.filter((name) => name.length > 0),
        Option.match({
          onNone: () => source.displayName,
          onSome: (name) => m.connect_conversion_transition_channel({ name }),
        }),
      ),
    })),
  );

export const conversionPhase = ({ endsAt, now }: ConversionClock): ConversionPhase => {
  const remaining = endsAt - now;

  if (remaining <= 0) return "closed";
  if (remaining <= LAST_DAY_MS) return "lastDay";
  if (remaining <= LAST_WEEK_MS) return "soon";

  return "open";
};

export const conversionPhaseChangeIn = ({ endsAt, now }: ConversionClock) =>
  Array.findFirst(PHASE_EDGES_MS, (edge) => endsAt - now > edge).pipe(
    Option.map((edge) => endsAt - now - edge),
  );

export const conversionDeadlineLabel = ({ endsAt, phase }: ConversionDeadline) =>
  new Date(endsAt).toLocaleString(undefined, phase === "lastDay" ? DEADLINE_HOUR : DEADLINE_DAY);

export const conversionChoiceFailureLine = (error: ChoiceFailure) =>
  Match.value(error.failure?._tag).pipe(
    Match.when("ConnectConversionClosedError", () => m.connect_conversion_choice_closed()),
    Match.when("UnauthorizedError", () => m.connect_conversion_choice_not_admin()),
    Match.when("ConnectPeerNotFoundError", () => m.connect_conversion_choice_gone()),
    Match.orElse(() => m.connect_conversion_choice_failed()),
  );

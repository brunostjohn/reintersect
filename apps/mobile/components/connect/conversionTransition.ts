import type {
  ConnectChatProvider,
  ConnectConversionChoice,
} from "@reintersect/effect/schema/connect";
import type {
  ChatChannel,
  ConversionCopy,
  ConversionOwnPeer,
  ConversionPhase,
  PendingConversion,
} from "./types";
import { connectIdentity } from "@reintersect/connect-svelte/connectIdentity";
import { m } from "@reintersect/copy/messages";
import { isConnectChatProvider } from "@reintersect/effect/schema/connect";
import { Array, Duration, Match, Option, String } from "effect";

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
  day: "numeric",
  month: "long",
  weekday: "long",
};
const DEADLINE_HOUR: Intl.DateTimeFormatOptions = {
  ...DEADLINE_DAY,
  hour: "numeric",
  minute: "2-digit",
};

export const CONVERSION_CHOICES: ReadonlyArray<ConnectConversionChoice> = ["reintersect", "stay"];

export const CONVERSION_COPY: Record<ConnectChatProvider, ConversionCopy> = {
  discord: {
    defaultNote: m.connect_conversion_choice_default_note_discord,
    description: m.connect_conversion_choice_description_discord,
    fallback: m.connect_conversion_transition_default_discord,
    stay: m.connect_conversion_transition_stay_discord,
    stayBody: m.connect_conversion_choice_stay_body_discord,
    stayed: m.connect_conversion_chosen_discord,
    switchBody: m.connect_conversion_choice_switch_body_discord,
    switched: m.connect_conversion_chosen_reintersect_discord,
    title: m.connect_conversion_transition_title_discord,
  },
  slack: {
    defaultNote: m.connect_conversion_choice_default_note,
    description: m.connect_conversion_choice_description,
    fallback: m.connect_conversion_transition_default,
    stay: m.connect_conversion_transition_stay,
    stayBody: m.connect_conversion_choice_stay_body,
    stayed: m.connect_conversion_chosen_slack,
    switchBody: m.connect_conversion_choice_switch_body,
    switched: m.connect_conversion_chosen_reintersect,
    title: m.connect_conversion_transition_title,
  },
};

export const conversionChoiceLabel = (
  choice: ConnectConversionChoice,
  provider: ConnectChatProvider,
) =>
  choice === "reintersect"
    ? m.connect_conversion_transition_switch()
    : CONVERSION_COPY[provider].stay();

const conversionChannel = ({ name, kind }: ChatChannel) =>
  Match.value(kind ?? "text").pipe(
    Match.whenOr("text", "announcement", () => m.connect_conversion_transition_channel({ name })),
    Match.when("forum", () => m.connect_conversion_transition_channel_forum({ name })),
    Match.when("media", () => m.connect_conversion_transition_channel_media({ name })),
    Match.exhaustive,
  );

export const pendingConversion = (own: ConversionOwnPeer) =>
  Option.all({
    endsAt: Option.fromNullable(own.transitionEndsAt),
    provider: Option.fromNullable(own.convertedFromPeer?.kind).pipe(
      Option.filter(isConnectChatProvider),
    ),
    source: Option.fromNullable(own.convertedFromPeer),
  }).pipe(
    Option.filter(() => connectIdentity(own).live),
    Option.map(
      ({ endsAt, source, provider }): PendingConversion => ({
        channel: Option.fromNullable(source.chatChannelName).pipe(
          Option.filter(String.isNonEmpty),
          Option.match({
            onNone: () => source.displayName,
            onSome: (name) => conversionChannel({ kind: source.chatChannelKind, name }),
          }),
        ),
        endsAt,
        peerId: own.id,
        provider,
      }),
    ),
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

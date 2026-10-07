import type { ConnectChatProvider, ConnectConversionChoice } from "@reintersect/effect/schema";
import type { ChatChannel, ConversionCopy, ConversionOwnPeer, ConversionPhase } from "./types";
import { connectIdentity } from "@reintersect/connect-svelte/connectIdentity";
import { m } from "@reintersect/copy/messages";
import { isConnectChatProvider } from "@reintersect/effect/schema";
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
  weekday: "long",
  month: "long",
  day: "numeric",
};
const DEADLINE_HOUR: Intl.DateTimeFormatOptions = {
  ...DEADLINE_DAY,
  hour: "numeric",
  minute: "2-digit",
};

export const CONVERSION_CHOICES: ReadonlyArray<ConnectConversionChoice> = ["reintersect", "stay"];

export const CONVERSION_COPY: Record<ConnectChatProvider, ConversionCopy> = {
  slack: {
    title: m.connect_conversion_transition_title,
    fallback: m.connect_conversion_transition_default,
    stay: m.connect_conversion_transition_stay,
    description: m.connect_conversion_choice_description,
    switchBody: m.connect_conversion_choice_switch_body,
    stayBody: m.connect_conversion_choice_stay_body,
    defaultNote: m.connect_conversion_choice_default_note,
    switched: m.connect_conversion_chosen_reintersect,
    stayed: m.connect_conversion_chosen_slack,
  },
  discord: {
    title: m.connect_conversion_transition_title_discord,
    fallback: m.connect_conversion_transition_default_discord,
    stay: m.connect_conversion_transition_stay_discord,
    description: m.connect_conversion_choice_description_discord,
    switchBody: m.connect_conversion_choice_switch_body_discord,
    stayBody: m.connect_conversion_choice_stay_body_discord,
    defaultNote: m.connect_conversion_choice_default_note_discord,
    switched: m.connect_conversion_chosen_reintersect_discord,
    stayed: m.connect_conversion_chosen_discord,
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
    source: Option.fromNullable(own.convertedFromPeer),
    provider: Option.fromNullable(own.convertedFromPeer?.kind).pipe(
      Option.filter(isConnectChatProvider),
    ),
  }).pipe(
    Option.filter(() => connectIdentity(own).live),
    Option.map(({ endsAt, source, provider }) => ({
      peerId: own.id,
      endsAt,
      provider,
      channel: Option.fromNullable(source.chatChannelName).pipe(
        Option.filter(String.isNonEmpty),
        Option.match({
          onNone: () => source.displayName,
          onSome: (name) => conversionChannel({ name, kind: source.chatChannelKind }),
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

import type { DiscordAnnounceFailure } from "$lib/components/chatImport/discord/types";
import type { DiscordAnnounceMutationSnapshot, DiscordAnnounceOutcome } from "./types";
import { Match, Option, Schema } from "effect";

export const DISCORD_ANNOUNCE_MUTATION_KEY = ["chatImport", "announceDiscord"];

export const DISCORD_SKIP_ANNOUNCEMENT_MUTATION_KEY = ["chatImport", "skipDiscordAnnouncement"];

const AnnounceVariables = Schema.Struct({ channelId: Schema.String });

const AnnounceResult = Schema.Struct({ messageUrl: Schema.OptionFromSelf(Schema.String) });

const ExpectedFailure = Schema.Struct({
  _tag: Schema.Literal("EffectQueryFailure"),
  failure: Schema.Struct({
    _tag: Schema.Literal("DiscordAnnounceMissingAccessError", "DiscordAnnounceChannelGoneError"),
  }),
});

const FAILURE_BY_TAG: Record<
  (typeof ExpectedFailure.Type)["failure"]["_tag"],
  DiscordAnnounceFailure
> = {
  DiscordAnnounceMissingAccessError: "missingAccess",
  DiscordAnnounceChannelGoneError: "channelGone",
};

const failureOf = (error: unknown) =>
  Schema.decodeUnknownOption(ExpectedFailure)(error).pipe(
    Option.map(({ failure }) => FAILURE_BY_TAG[failure._tag]),
    Option.getOrElse((): DiscordAnnounceFailure => "failed"),
  );

const messageUrlOf = (data: unknown) =>
  Schema.decodeUnknownOption(AnnounceResult)(data).pipe(
    Option.flatMap(({ messageUrl }) => messageUrl),
  );

export interface DiscordAnnounceOutcomeOptions {
  readonly announced: boolean;
  readonly permalink: string | null;
  readonly latest: Option.Option<DiscordAnnounceMutationSnapshot>;
}

export const discordAnnounceOutcome = ({
  announced,
  permalink,
  latest,
}: DiscordAnnounceOutcomeOptions) => {
  const recorded = Option.fromNullable(permalink);
  const settled: DiscordAnnounceOutcome = announced
    ? { kind: "sent", channelId: Option.none(), messageUrl: recorded }
    : { kind: "idle", channelId: Option.none() };

  return Option.match(latest, {
    onNone: () => settled,
    onSome: ({ status, variables, data, error }) => {
      const channelId = Schema.decodeUnknownOption(AnnounceVariables)(variables).pipe(
        Option.map((payload) => payload.channelId),
      );

      return Match.value(status).pipe(
        Match.when("idle", () => settled),
        Match.when("pending", (): DiscordAnnounceOutcome => ({ kind: "sending", channelId })),
        Match.when(
          "success",
          (): DiscordAnnounceOutcome => ({
            kind: "sent",
            channelId,
            messageUrl: Option.orElse(messageUrlOf(data), () => recorded),
          }),
        ),
        Match.when("error", (): DiscordAnnounceOutcome => ({ kind: failureOf(error), channelId })),
        Match.exhaustive,
      );
    },
  });
};

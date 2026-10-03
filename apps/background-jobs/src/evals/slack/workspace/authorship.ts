import type { ChannelSpec, GoldAuthorship, Prng } from "#evals/slack/workspace/types";
import { Match } from "effect";
import { HELPER_BOTS } from "#evals/slack/workspace/feedNames";

const FEED_ONLY_BOTS_SHARE = 0.6;

const FEED_MIN_BOT_SHARE = 0.9;

const PEOPLE_WITH_HELPER_BOT_SHARE = 0.25;

const MIN_ALERT_RESPONDERS = 3;

const ALERT_MIN_BOT_SHARE = 0.3;

const ALERT_BOT_SHARE_SPAN = 0.45;

const SILENT: GoldAuthorship = { botMessageCount: 0, humanAuthorCount: 0, botNames: [] };

interface AuthorsOptions {
  readonly posters: number;
  readonly humanMessages: number;
  readonly wanted: number;
}

const authors = ({ posters, humanMessages, wanted }: AuthorsOptions) =>
  Math.max(0, Math.min(posters, humanMessages, wanted));

interface AuthorshipOptions {
  readonly prng: Prng;
  readonly spec: ChannelSpec;
  readonly posters: number;
}

export const authorshipOf = ({ prng, spec, posters }: AuthorshipOptions) => {
  const messages = spec.activity.recentMessageCount;
  const botMessages = (share: number) => (posters === 0 ? messages : Math.round(messages * share));

  if (messages === 0) return SILENT;

  return Match.value(spec.posters).pipe(
    Match.tag("feed", ({ apps }) => {
      const share = prng.chance(FEED_ONLY_BOTS_SHARE)
        ? 1
        : FEED_MIN_BOT_SHARE + prng.float() * (1 - FEED_MIN_BOT_SHARE);
      const botMessageCount = posters === 0 ? messages : Math.ceil(messages * share);

      return {
        botMessageCount,
        humanAuthorCount: authors({
          posters,
          humanMessages: messages - botMessageCount,
          wanted: 1,
        }),
        botNames: apps,
      };
    }),
    Match.tag("alerts", ({ apps }) => {
      const botMessageCount = botMessages(
        ALERT_MIN_BOT_SHARE + prng.float() * ALERT_BOT_SHARE_SPAN,
      );

      return {
        botMessageCount,
        humanAuthorCount: authors({
          posters,
          humanMessages: messages - botMessageCount,
          wanted: MIN_ALERT_RESPONDERS + prng.int(0, 4),
        }),
        botNames: apps,
      };
    }),
    Match.tag("people", () => {
      const share = prng.chance(PEOPLE_WITH_HELPER_BOT_SHARE) ? 0.02 + prng.float() * 0.18 : 0;
      const botMessageCount = botMessages(share);
      const helper = prng.pick(HELPER_BOTS);

      return {
        botMessageCount,
        humanAuthorCount: authors({
          posters,
          humanMessages: messages - botMessageCount,
          wanted: Math.max(1, Math.round(posters * (0.3 + prng.float() * 0.6))),
        }),
        botNames: botMessageCount > 0 ? [helper] : [],
      };
    }),
    Match.exhaustive,
  );
};

import type { ConnectorComment, ConnectorProvider } from "#schema/connectorEvents";
import { Array, HashSet, Match, Option, pipe } from "effect";

export const REINTERSECT_BOT_IDENTITIES_KEY = "REINTERSECT_BOT_IDENTITIES";

export const REINTERSECT_BOT_IDENTITIES: ReadonlyArray<string> = [
  "reintersect",
  "reintersect-dev",
  "reintersect-staging",
  "reintersect[bot]",
  "reintersect-dev[bot]",
  "reintersect-staging[bot]",
  "reintersect dev",
  "reintersect staging",
];

const IDENTITY_SEPARATOR = ",";

const normalizeIdentity = (value: string) => value.trim().toLowerCase();

export const reintersectBotIdentities = (override: Option.Option<string>) =>
  pipe(
    [
      ...REINTERSECT_BOT_IDENTITIES,
      ...Option.match(override, {
        onNone: () => Array.empty<string>(),
        onSome: (value) => value.split(IDENTITY_SEPARATOR),
      }),
    ],
    Array.map(normalizeIdentity),
    Array.filter((identity) => identity.length > 0),
    HashSet.fromIterable,
  );

export type ReintersectBotIdentities = HashSet.HashSet<string>;

export const isBotComment = (comment: ConnectorComment) => comment.bot === true;

export interface ReintersectBotCommentOptions {
  readonly comment: ConnectorComment;
  readonly identities: ReintersectBotIdentities;
  readonly provider: ConnectorProvider;
}

export const isReintersectBotComment = ({
  comment,
  identities,
  provider,
}: ReintersectBotCommentOptions) =>
  Match.value(provider).pipe(
    Match.when("granola", () => false),
    Match.whenOr("github", "linear", () =>
      pipe(
        [comment.botName, comment.author.login, comment.author.name],
        Array.filterMap(Option.fromNullable),
        Array.map(normalizeIdentity),
        Array.some((identity) => HashSet.has(identities, identity)),
      ),
    ),
    Match.exhaustive,
  );

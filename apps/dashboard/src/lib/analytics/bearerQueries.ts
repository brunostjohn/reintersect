import type { MutationKey, QueryKey } from "@tanstack/svelte-query";
import { Array, Option, Predicate, pipe, Schema } from "effect";

const BEARER_KEY_ROOTS = [
  "connect",
  "connect-view",
  "connectInvite",
  "connectJoinViewer",
  "connectSlackChannels",
  "connectDiscordChannels",
  "discordJoin",
  "discordJoinPreview",
  "invite",
  "workspaceInvite",
  "authenticatedInvite",
];

const EXPECTED_BEARER_FAILURES = [
  "ConnectLinkInvalidError",
  "ConnectInviteInvalidError",
  "ConnectConversionUnavailableError",
  "ConnectAlreadyConnectedError",
  "ConnectDiscordHandoffInvalidError",
  "SlackOAuthHandoffInvalidError",
  "RateLimitError",
  "NotFoundError",
] as const;

const ExpectedBearerFailure = Schema.Struct({
  _tag: Schema.Literal("EffectQueryFailure"),
  failure: Schema.Struct({ _tag: Schema.Literal(...EXPECTED_BEARER_FAILURES) }),
});

export const bearerKeyRoot = (key: QueryKey | MutationKey | undefined) =>
  pipe(
    Option.fromNullable(key),
    Option.flatMap(Array.head),
    Option.filter(Predicate.isString),
    Option.filter((root) => Array.contains(BEARER_KEY_ROOTS, root)),
  );

export const isBearerKey = (key: QueryKey | MutationKey | undefined) =>
  Option.isSome(bearerKeyRoot(key));

export const isExpectedBearerFailure = Schema.is(ExpectedBearerFailure);

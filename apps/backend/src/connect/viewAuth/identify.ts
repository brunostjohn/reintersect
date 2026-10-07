import type { ConnectChatProvider } from "@reintersect/effect/schema";
import type { ViewerIdentity } from "./types";
import { DiscordConnect, discordUserAvatarUrl, Slack } from "@reintersect/effect/services";
import { backendUrl, constantTimeEquals } from "@reintersect/effect/utils";
import { Effect, Match, Option, pipe, Schema, String } from "effect";

export class ViewerSignInNonceMismatchError extends Schema.TaggedError<ViewerSignInNonceMismatchError>()(
  "ViewerSignInNonceMismatchError",
  {},
) {}

const viewerSignInRedirectUri = (provider: ConnectChatProvider) =>
  new URL(`/connect/view/auth/${provider}/callback`, backendUrl).toString();

export interface ViewerAuthorizeUrlOptions {
  readonly provider: ConnectChatProvider;
  readonly state: string;
  readonly nonce: string;
}

export const viewerAuthorizeUrl = Effect.fn("connect.viewAuth.authorizeUrl")(function* ({
  provider,
  state,
  nonce,
}: ViewerAuthorizeUrlOptions) {
  const slack = yield* Slack;
  const discord = yield* DiscordConnect;

  const redirectUri = viewerSignInRedirectUri(provider);

  return yield* Match.value(provider).pipe(
    Match.when("slack", () => slack.connectOpenIdAuthorizeUrl({ state, nonce, redirectUri })),
    Match.when("discord", () => discord.identifyUrl({ state, redirectUri })),
    Match.exhaustive,
  );
});

export interface IdentifyViewerOptions {
  readonly provider: ConnectChatProvider;
  readonly code: string;
  readonly nonce: string;
}

export const identifyViewer = Effect.fn("connect.viewAuth.identify")(function* ({
  provider,
  code,
  nonce,
}: IdentifyViewerOptions) {
  const slack = yield* Slack;
  const discord = yield* DiscordConnect;

  const redirectUri = viewerSignInRedirectUri(provider);

  return yield* Match.value(provider).pipe(
    Match.when("slack", () =>
      slack.connectOpenIdExchange({ code, redirectUri }).pipe(
        Effect.filterOrFail(
          (claims) =>
            Option.exists(claims.nonce, (returned) => constantTimeEquals(nonce, returned)),
          () => new ViewerSignInNonceMismatchError(),
        ),
        Effect.map(
          ({ userId, name, picture }) =>
            ({
              externalUserId: userId,
              displayName: Option.getOrElse(name, () => userId),
              avatarUrl: Option.getOrNull(picture),
            }) satisfies ViewerIdentity,
        ),
      ),
    ),
    Match.when("discord", () =>
      discord.exchangeIdentifyCode({ code, redirectUri }).pipe(
        Effect.map(
          ({ id, username, globalName, avatar }) =>
            ({
              externalUserId: id,
              displayName: pipe(
                Option.filter(globalName, String.isNonEmpty),
                Option.orElse(() => Option.liftPredicate(username, String.isNonEmpty)),
                Option.getOrElse(() => id),
              ),
              avatarUrl: discordUserAvatarUrl({
                cdnBaseUrl: discord.cdnBaseUrl,
                userId: id,
                avatar,
              }),
            }) satisfies ViewerIdentity,
        ),
      ),
    ),
    Match.exhaustive,
  );
});

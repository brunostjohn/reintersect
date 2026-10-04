import type { REST } from "@discordjs/rest";
import type { DiscordInstall } from "./types";
import { Routes } from "discord-api-types/v10";
import { Effect, Option, Redacted } from "effect";
import { DiscordRequestError } from "#errors/discord";
import { execute, formRequest, send } from "./request";
import { DiscordCurrentUserSchema, DiscordOAuthTokenSchema } from "./schema";

interface DiscordOAuthClient {
  readonly rest: REST;
  readonly clientId: string;
  readonly clientSecret: Redacted.Redacted<string>;
}

interface DiscordExchangeInstallOptions extends DiscordOAuthClient {
  readonly code: string;
  readonly redirectUri: string;
}

export const exchangeInstall = ({
  rest,
  code,
  redirectUri,
  ...client
}: DiscordExchangeInstallOptions) =>
  Effect.acquireUseRelease(
    send({
      operation: "exchangeInstallCode",
      schema: DiscordOAuthTokenSchema,
      run: (signal) =>
        rest.post(
          Routes.oauth2TokenExchange(),
          formRequest({
            ...client,
            form: { grant_type: "authorization_code", code, redirect_uri: redirectUri },
            signal,
          }),
        ),
    }),
    ({ accessToken, guild }) =>
      send({
        operation: "currentUser",
        schema: DiscordCurrentUserSchema,
        run: (signal) =>
          rest.get(Routes.user(), {
            auth: false,
            headers: { Authorization: `Bearer ${Redacted.value(accessToken)}` },
            signal,
          }),
      }).pipe(
        Effect.flatMap((installer) =>
          Option.match(guild, {
            onNone: () =>
              Effect.fail(
                new DiscordRequestError({
                  operation: "exchangeInstallCode",
                  reason: "invalidRequest",
                  status: null,
                  code: null,
                }),
              ),
            onSome: (summary) =>
              Effect.succeed({
                guild: summary,
                installerUserId: installer.id,
              } satisfies DiscordInstall),
          }),
        ),
      ),
    ({ accessToken }) =>
      execute({
        operation: "revokeToken",
        run: (signal) =>
          rest.post(
            Routes.oauth2TokenRevocation(),
            formRequest({
              ...client,
              form: { token: Redacted.value(accessToken), token_type_hint: "access_token" },
              signal,
            }),
          ),
      }).pipe(
        Effect.catchTag("DiscordRequestError", ({ reason, status }) =>
          Effect.logWarning("The Discord install token could not be revoked").pipe(
            Effect.annotateLogs({ reason, status }),
          ),
        ),
      ),
  );

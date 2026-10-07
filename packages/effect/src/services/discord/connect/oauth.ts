import type { REST } from "@discordjs/rest";
import { Routes } from "discord-api-types/v10";
import { Effect, Redacted } from "effect";
import { execute, formRequest, send } from "#services/discord/request";
import { DiscordOAuthTokenSchema } from "#services/discord/schema";
import { DiscordIdentitySchema } from "./schema";

interface DiscordExchangeCodeOptions {
  readonly rest: REST;
  readonly clientId: string;
  readonly clientSecret: Redacted.Redacted<string>;
  readonly operation: "exchangeInstallCode" | "exchangeIdentifyCode";
  readonly code: string;
  readonly redirectUri: string;
}

export const exchangeCode = ({
  rest,
  operation,
  code,
  redirectUri,
  ...client
}: DiscordExchangeCodeOptions) =>
  Effect.acquireUseRelease(
    send({
      operation,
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
        schema: DiscordIdentitySchema,
        run: (signal) =>
          rest.get(Routes.user(), {
            auth: false,
            headers: { Authorization: `Bearer ${Redacted.value(accessToken)}` },
            signal,
          }),
      }).pipe(Effect.map((user) => ({ guild, user }))),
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
          Effect.logWarning("The Discord Connect user token could not be revoked").pipe(
            Effect.annotateLogs({ reason, status }),
          ),
        ),
      ),
  );

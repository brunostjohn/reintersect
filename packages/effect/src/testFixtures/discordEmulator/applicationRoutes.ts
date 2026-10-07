import type {
  DiscordEmulatorRoute,
  DiscordEmulatorRouteHandler,
  EmulatedDiscordCommand,
  EmulatedDiscordToken,
} from "#testFixtures/discordEmulator/types";
import { Array, Either, Option, pipe } from "effect";
import { authenticateBasic, authenticateBot } from "#testFixtures/discordEmulator/access";
import {
  CommandsBody,
  decodeBody,
  TokenExchangeBody,
  TokenRevokeBody,
} from "#testFixtures/discordEmulator/bodies";
import {
  DISCORD_EMULATOR_FAILURES,
  ensure,
  NO_CONTENT,
  ok,
} from "#testFixtures/discordEmulator/replies";
import { mintId } from "#testFixtures/discordEmulator/snowflake";
import { findGuild, transition } from "#testFixtures/discordEmulator/state";
import { wireGuild } from "#testFixtures/discordEmulator/wire";

const ACCESS_TOKEN_PREFIX = "emulated-discord-access-token-";

const ACCESS_TOKEN_LIFETIME_SECONDS = 604_800;

const UNKNOWN_CHANNEL_ID = "0";

const interactionCallback: DiscordEmulatorRouteHandler = ({ state, request, params }) =>
  Either.map(
    ensure(
      !Array.some(
        state.interactionResponses,
        ({ kind, interactionId }) =>
          kind === "callback" && Option.contains(interactionId, params.interactionId),
      ),
      DISCORD_EMULATOR_FAILURES.interactionAcknowledged,
    ),
    () =>
      transition(
        {
          ...state,
          interactionResponses: Array.append(state.interactionResponses, {
            kind: "callback" as const,
            interactionId: Option.some(params.interactionId),
            token: params.token,
            body: request.body,
          }),
        },
        NO_CONTENT,
      ),
  );

const editOriginalResponse: DiscordEmulatorRouteHandler = ({ state, request, params }) => {
  const interaction = Array.findFirst(state.interactions, ({ token }) => token === params.token);
  const [id, minted] = mintId(state);

  return Either.right(
    transition(
      {
        ...minted,
        interactionResponses: Array.append(minted.interactionResponses, {
          kind: "edit" as const,
          interactionId: Option.map(interaction, (issued) => issued.id),
          token: params.token,
          body: request.body,
        }),
      },
      ok({
        id,
        channel_id: Option.match(interaction, {
          onNone: () => UNKNOWN_CHANNEL_ID,
          onSome: ({ channelId }) => channelId,
        }),
        application_id: params.applicationId,
      }),
    ),
  );
};

const overwriteCommands: DiscordEmulatorRouteHandler = ({ state, request, params }) =>
  Either.gen(function* () {
    const app = yield* authenticateBot(request);
    const definitions = yield* decodeBody(CommandsBody, request.body);

    yield* ensure(app.clientId === params.applicationId, DISCORD_EMULATOR_FAILURES.missingAccess);

    const [minted, commands] = Array.mapAccum(definitions, state, (current, definition) => {
      const [id, next] = mintId(current);

      return [
        next,
        {
          id,
          applicationId: app.clientId,
          name: definition.name,
          definition,
        } satisfies EmulatedDiscordCommand,
      ] as const;
    });

    return transition(
      {
        ...minted,
        commands: [
          ...Array.filter(state.commands, ({ applicationId }) => applicationId !== app.clientId),
          ...commands,
        ],
      },
      ok(
        Array.map(commands, ({ id, definition }) => ({
          ...definition,
          id,
          application_id: app.clientId,
        })),
      ),
    );
  });

const exchangeToken: DiscordEmulatorRouteHandler = ({ state, request }) =>
  Either.gen(function* () {
    const app = yield* authenticateBasic(request);
    const body = yield* Either.mapLeft(
      decodeBody(TokenExchangeBody, request.body),
      () => DISCORD_EMULATOR_FAILURES.invalidGrant,
    );
    const grant = yield* Either.fromOption(
      Array.findFirst(
        state.grants,
        ({ code, clientId, redirectUri, redeemed }) =>
          body.grantType === "authorization_code" &&
          code === body.code &&
          clientId === app.clientId &&
          redirectUri === body.redirectUri &&
          !redeemed,
      ),
      () => DISCORD_EMULATOR_FAILURES.invalidGrant,
    );

    const [id, minted] = mintId(state);
    const token: EmulatedDiscordToken = {
      accessToken: `${ACCESS_TOKEN_PREFIX}${id}`,
      clientId: app.clientId,
      userId: grant.userId,
      scope: grant.scope,
      revoked: false,
    };
    const guild = pipe(
      grant.guildId,
      Option.flatMap((guildId) => Either.getRight(findGuild(state, guildId))),
      Option.match({
        onNone: () => ({}),
        onSome: (found) => ({ guild: wireGuild(state, found) }),
      }),
    );

    return transition(
      {
        ...minted,
        tokens: Array.append(minted.tokens, token),
        grants: Array.map(minted.grants, (issued) =>
          issued.code === grant.code ? { ...issued, redeemed: true } : issued,
        ),
      },
      ok({
        access_token: token.accessToken,
        token_type: "Bearer",
        expires_in: ACCESS_TOKEN_LIFETIME_SECONDS,
        refresh_token: `${token.accessToken}-refresh`,
        scope: grant.scope,
        ...guild,
      }),
    );
  });

const revokeToken: DiscordEmulatorRouteHandler = ({ state, request }) =>
  Either.gen(function* () {
    yield* authenticateBasic(request);

    const body = yield* decodeBody(TokenRevokeBody, request.body);

    return transition(
      {
        ...state,
        tokens: Array.map(state.tokens, (token) =>
          token.accessToken === body.token ? { ...token, revoked: true } : token,
        ),
      },
      ok({}),
    );
  });

export const APPLICATION_ROUTES: ReadonlyArray<DiscordEmulatorRoute> = [
  {
    method: "POST",
    path: "/interactions/:interactionId/:token/callback",
    handle: interactionCallback,
  },
  {
    method: "PATCH",
    path: "/webhooks/:applicationId/:token/messages/@original",
    handle: editOriginalResponse,
  },
  { method: "PUT", path: "/applications/:applicationId/commands", handle: overwriteCommands },
  { method: "POST", path: "/oauth2/token", handle: exchangeToken },
  { method: "POST", path: "/oauth2/token/revoke", handle: revokeToken },
];

import type { WebClient } from "@slack/web-api";
import type {
  SlackAuthorizeUrlOptions,
  SlackBotGrant,
  SlackBotMessageOptions,
  SlackChannelOptions,
  SlackExchangeCodeOptions,
  SlackFileInfoOptions,
  SlackMessageRefOptions,
  SlackReactionOptions,
  SlackToken,
  SlackUpdateMessageOptions,
  SlackUserInfoOptions,
} from "./types";
import { Array, Config, Effect, Either, Encoding, Option, pipe, Redacted, Schema } from "effect";
import {
  SlackApiError,
  SlackHttpStatusCause,
  type SlackOperation,
  SlackPlatformCause,
  type SlackRateLimitedError,
  SlackRequestCause,
} from "#errors/slack";
import { call, pages, read } from "./calls";
import { makeRecentMessages } from "./recentMessages";
import {
  ChatMessageResponse,
  ChatPostMessageResponse,
  ConversationsInfoResponse,
  ConversationsJoinResponse,
  ConversationsListResponse,
  EmptyResponse,
  FilesInfoResponse,
  nextCursor,
  OAuthBotAccessResponse,
  ReactionsGetResponse,
  scopeList,
  toBotUser,
  toConversation,
  toConversationInfo,
  toFileInfo,
  toMessageReactions,
  toUserGroups,
  UsergroupsListResponse,
  UsersInfoResponse,
} from "./schema";

export const SLACK_CONNECT_BOT_SCOPES = [
  "channels:history",
  "groups:history",
  "channels:read",
  "groups:read",
  "channels:join",
  "chat:write",
  "chat:write.customize",
  "users:read",
  "users:read.email",
  "usergroups:read",
  "files:read",
  "reactions:read",
  "reactions:write",
  "pins:write",
  "team:read",
  "commands",
] as const;

export const SLACK_CONNECT_OPENID_SCOPES = ["openid", "profile"] as const;

const OpenIdTokenResponse = Schema.Struct({
  access_token: Schema.Redacted(Schema.String),
  id_token: Schema.Redacted(Schema.String),
});

const OpenIdUserInfoResponse = Schema.Struct({
  "https://slack.com/user_id": Schema.String,
  "https://slack.com/team_id": Schema.String,
  name: Schema.optional(Schema.NullOr(Schema.String)),
  picture: Schema.optional(Schema.NullOr(Schema.String)),
});

const OpenIdTokenClaims = Schema.parseJson(
  Schema.Struct({ nonce: Schema.optional(Schema.String) }),
);

const idTokenNonce = (idToken: string) =>
  pipe(
    Array.get(idToken.split("."), 1),
    Option.flatMap((claims) => Either.getRight(Encoding.decodeBase64UrlString(claims))),
    Option.flatMap(Schema.decodeUnknownOption(OpenIdTokenClaims)),
    Option.flatMap(({ nonce }) => Option.fromNullable(nonce)),
  );

const present = (value: string | null | undefined) =>
  Option.filter(Option.fromNullable(value), (text) => text.length > 0);

export interface SlackOpenIdAuthorizeUrlOptions extends SlackAuthorizeUrlOptions {
  readonly nonce: string;
}

const logUnrevokedOpenIdToken = (cause: string) =>
  Effect.logWarning("The Slack Connect sign-in token could not be revoked").pipe(
    Effect.annotateLogs({ cause }),
  );

const unrevokedOpenIdToken = {
  SlackApiError: ({ cause }: SlackApiError) => logUnrevokedOpenIdToken(cause._tag),
  SlackTokenInvalidError: () => Effect.void,
  SlackRateLimitedError: ({ _tag }: SlackRateLimitedError) => logUnrevokedOpenIdToken(_tag),
};

const notConfigured = (operation: SlackOperation) =>
  new SlackApiError({
    operation,
    cause: new SlackRequestCause({
      message: "Slack Connect is not configured; SLACK_CONNECT_CLIENT_ID or its secret is unset.",
    }),
  });

const settledBy = (code: string) => (error: SlackApiError) =>
  Effect.if(error.cause._tag === "SlackPlatformCause" && error.cause.code === code, {
    onTrue: () => Effect.void,
    onFalse: () => Effect.fail(error),
  });

interface SlackBotOptions {
  readonly client: WebClient;
  readonly baseUrl: string;
}

export const makeSlackBot = ({ client, baseUrl }: SlackBotOptions) =>
  Effect.gen(function* () {
    const clientId = yield* Config.option(Config.string("SLACK_CONNECT_CLIENT_ID"));
    const clientSecret = yield* Config.option(Config.redacted("SLACK_CONNECT_CLIENT_SECRET"));

    const credentials = Option.all({ clientId, clientSecret });

    return {
      connectAuthorizeUrl: ({ state, redirectUri }: SlackAuthorizeUrlOptions) =>
        Effect.orElseFail(clientId, () => notConfigured("connectAuthorize")).pipe(
          Effect.map((id) => {
            const url = new URL(`${baseUrl}/oauth/v2/authorize`);

            url.searchParams.set("client_id", id);
            url.searchParams.set("scope", SLACK_CONNECT_BOT_SCOPES.join(","));
            url.searchParams.set("redirect_uri", redirectUri);
            url.searchParams.set("state", state);

            return url.toString();
          }),
        ),
      connectExchangeCode: ({ code, redirectUri }: SlackExchangeCodeOptions) =>
        Effect.orElseFail(credentials, () => notConfigured("connectOauthAccess")).pipe(
          Effect.flatMap((configured) =>
            call({
              operation: "connectOauthAccess",
              schema: OAuthBotAccessResponse,
              run: () =>
                client.oauth.v2.access({
                  client_id: configured.clientId,
                  client_secret: Redacted.value(configured.clientSecret),
                  code,
                  redirect_uri: redirectUri,
                }),
            }),
          ),
          Effect.catchTags({
            SlackTokenInvalidError: ({ code: platformCode }) =>
              Effect.fail(
                new SlackApiError({
                  operation: "connectOauthAccess",
                  cause: new SlackPlatformCause({ code: platformCode }),
                }),
              ),
            SlackRateLimitedError: () =>
              Effect.fail(
                new SlackApiError({
                  operation: "connectOauthAccess",
                  cause: new SlackHttpStatusCause({ status: 429 }),
                }),
              ),
          }),
          Effect.map(
            (response) =>
              ({
                accessToken: response.access_token,
                botUserId: response.bot_user_id,
                appId: response.app_id,
                teamId: response.team.id,
                teamName: response.team.name ?? "",
                enterpriseId: Option.fromNullable(response.enterprise).pipe(
                  Option.map(({ id }) => id),
                ),
                scopes: scopeList(response.scope),
                installedBySlackUserId: response.authed_user.id,
              }) satisfies SlackBotGrant,
          ),
        ),
      connectOpenIdAuthorizeUrl: ({ state, nonce, redirectUri }: SlackOpenIdAuthorizeUrlOptions) =>
        Effect.orElseFail(clientId, () => notConfigured("connectAuthorize")).pipe(
          Effect.map((id) => {
            const url = new URL(`${baseUrl}/openid/connect/authorize`);

            url.searchParams.set("response_type", "code");
            url.searchParams.set("client_id", id);
            url.searchParams.set("scope", SLACK_CONNECT_OPENID_SCOPES.join(" "));
            url.searchParams.set("redirect_uri", redirectUri);
            url.searchParams.set("state", state);
            url.searchParams.set("nonce", nonce);

            return url.toString();
          }),
        ),
      connectOpenIdExchange: ({ code, redirectUri }: SlackExchangeCodeOptions) =>
        Effect.orElseFail(credentials, () => notConfigured("connectOauthAccess")).pipe(
          Effect.flatMap((configured) =>
            Effect.acquireUseRelease(
              call({
                operation: "connectOauthAccess",
                schema: OpenIdTokenResponse,
                run: () =>
                  client.openid.connect.token({
                    client_id: configured.clientId,
                    client_secret: Redacted.value(configured.clientSecret),
                    code,
                    redirect_uri: redirectUri,
                    grant_type: "authorization_code",
                  }),
              }),
              (grant) =>
                call({
                  operation: "connectOpenIdUserInfo",
                  schema: OpenIdUserInfoResponse,
                  run: () =>
                    client.apiCall("openid.connect.userInfo", {
                      token: Redacted.value(grant.access_token),
                    }),
                }).pipe(
                  Effect.map((claims) => ({
                    userId: claims["https://slack.com/user_id"],
                    teamId: claims["https://slack.com/team_id"],
                    name: present(claims.name),
                    picture: present(claims.picture),
                    nonce: idTokenNonce(Redacted.value(grant.id_token)),
                  })),
                ),
              (grant) =>
                call({
                  operation: "authRevoke",
                  schema: Schema.Struct({}),
                  run: () => client.auth.revoke({ token: Redacted.value(grant.access_token) }),
                }).pipe(Effect.asVoid, Effect.catchTags(unrevokedOpenIdToken)),
            ),
          ),
        ),
      postBotMessage: ({
        token,
        channelId,
        text,
        blocks,
        threadTs,
        username,
        iconUrl,
        unfurl = false,
      }: SlackBotMessageOptions) =>
        call({
          operation: "chatPostMessage",
          schema: ChatMessageResponse,
          run: () =>
            client.apiCall("chat.postMessage", {
              token: Redacted.value(token),
              channel: channelId,
              text,
              blocks,
              thread_ts: threadTs,
              username,
              icon_url: iconUrl,
              unfurl_links: unfurl,
              unfurl_media: unfurl,
            }),
        }).pipe(Effect.map(({ ts, channel }) => ({ ts, channel }))),
      updateMessage: ({ token, channelId, ts, text, blocks }: SlackUpdateMessageOptions) =>
        call({
          operation: "chatUpdate",
          schema: ChatPostMessageResponse,
          run: () =>
            client.apiCall("chat.update", {
              token: Redacted.value(token),
              channel: channelId,
              ts,
              text,
              blocks,
            }),
        }).pipe(Effect.map((updated) => ({ ts: updated.ts }))),
      deleteMessage: ({ token, channelId, ts }: SlackMessageRefOptions) =>
        call({
          operation: "chatDelete",
          schema: EmptyResponse,
          run: () => client.chat.delete({ token: Redacted.value(token), channel: channelId, ts }),
        }).pipe(Effect.asVoid),
      joinConversation: ({ token, channelId }: SlackChannelOptions) =>
        call({
          operation: "conversationsJoin",
          schema: ConversationsJoinResponse,
          run: () =>
            client.conversations.join({ token: Redacted.value(token), channel: channelId }),
        }).pipe(
          Effect.map(({ channel }) => ({
            channelId: channel.id,
            name: channel.name ?? channel.id,
            isPrivate: channel.is_private ?? false,
          })),
        ),
      conversationInfo: ({ token, channelId }: SlackChannelOptions) =>
        read({
          operation: "conversationsInfo",
          schema: ConversationsInfoResponse,
          run: () =>
            client.conversations.info({ token: Redacted.value(token), channel: channelId }),
        }).pipe(Effect.map(toConversationInfo)),
      listBotConversations: (token: SlackToken) =>
        pages((cursor) =>
          read({
            operation: "conversationsList",
            schema: ConversationsListResponse,
            run: () =>
              client.conversations.list({
                token: Redacted.value(token),
                types: "public_channel,private_channel",
                exclude_archived: true,
                limit: 200,
                cursor,
              }),
          }).pipe(
            Effect.map((page) => [page.channels.map(toConversation), nextCursor(page)] as const),
          ),
        ),
      userInfo: ({ token, userId }: SlackUserInfoOptions) =>
        call({
          operation: "usersInfo",
          schema: UsersInfoResponse,
          run: () => client.users.info({ token: Redacted.value(token), user: userId }),
        }).pipe(Effect.map(toBotUser)),
      listUserGroups: (token: SlackToken) =>
        read({
          operation: "usergroupsList",
          schema: UsergroupsListResponse,
          run: () =>
            client.usergroups.list({ token: Redacted.value(token), include_disabled: false }),
        }).pipe(Effect.map(toUserGroups)),
      pinMessage: ({ token, channelId, ts }: SlackMessageRefOptions) =>
        call({
          operation: "pinsAdd",
          schema: EmptyResponse,
          run: () =>
            client.pins.add({ token: Redacted.value(token), channel: channelId, timestamp: ts }),
        }).pipe(Effect.asVoid, Effect.catchTag("SlackApiError", settledBy("already_pinned"))),
      unpinMessage: ({ token, channelId, ts }: SlackMessageRefOptions) =>
        call({
          operation: "pinsRemove",
          schema: EmptyResponse,
          run: () =>
            client.pins.remove({ token: Redacted.value(token), channel: channelId, timestamp: ts }),
        }).pipe(Effect.asVoid, Effect.catchTag("SlackApiError", settledBy("no_pin"))),
      reactionsAdd: ({ token, channelId, ts, name }: SlackReactionOptions) =>
        call({
          operation: "reactionsAdd",
          schema: EmptyResponse,
          run: () =>
            client.reactions.add({
              token: Redacted.value(token),
              channel: channelId,
              timestamp: ts,
              name,
            }),
        }).pipe(Effect.asVoid, Effect.catchTag("SlackApiError", settledBy("already_reacted"))),
      reactionsRemove: ({ token, channelId, ts, name }: SlackReactionOptions) =>
        call({
          operation: "reactionsRemove",
          schema: EmptyResponse,
          run: () =>
            client.reactions.remove({
              token: Redacted.value(token),
              channel: channelId,
              timestamp: ts,
              name,
            }),
        }).pipe(Effect.asVoid, Effect.catchTag("SlackApiError", settledBy("no_reaction"))),
      reactionsGet: ({ token, channelId, ts }: SlackMessageRefOptions) =>
        call({
          operation: "reactionsGet",
          schema: ReactionsGetResponse,
          run: () =>
            client.reactions.get({
              token: Redacted.value(token),
              channel: channelId,
              timestamp: ts,
              full: true,
            }),
        }).pipe(Effect.map(toMessageReactions)),
      recentMessages: makeRecentMessages(client),
      fileInfo: ({ token, fileId }: SlackFileInfoOptions) =>
        call({
          operation: "filesInfo",
          schema: FilesInfoResponse,
          run: () => client.files.info({ token: Redacted.value(token), file: fileId }),
        }).pipe(Effect.map(toFileInfo)),
    };
  });

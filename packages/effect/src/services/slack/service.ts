import type {
  SlackAuthorizeUrlOptions,
  SlackChannelOptions,
  SlackDownloadPrivateFileOptions,
  SlackExchangeCodeOptions,
  SlackPostMessageOptions,
  SlackPrivateFile,
  SlackSearchMessagesOptions,
  SlackToken,
  SlackUserGrant,
} from "./types";
import { HttpClient, HttpClientRequest } from "@effect/platform";
import { WebClient } from "@slack/web-api";
import { Array, Chunk, Config, Effect, Option, pipe, Redacted, Schema, Stream } from "effect";
import {
  SlackApiError,
  SlackDecodeCause,
  SlackHttpStatusCause,
  SlackPlatformCause,
  SlackRequestCause,
  SlackTokenInvalidError,
} from "#errors/slack";
import { makeSlackBot } from "./bot";
import { call, failOnStatus, pages, parseHeaderNumber, parseUrl, read } from "./calls";
import { makeImageDownloader } from "./image";
import { makeResponder } from "./respond";
import {
  BookmarksListResponse,
  ChatPostMessageResponse,
  ConversationsListResponse,
  ConversationsMembersResponse,
  EmojiListResponse,
  nextCursor,
  OAuthAccessResponse,
  PinsListResponse,
  SearchMessagesResponse,
  scopeList,
  TeamInfoResponse,
  toBookmark,
  toConversation,
  toMessageSearch,
  toTeamInfo,
  toUser,
  UsersListResponse,
} from "./schema";

export const SLACK_IMPORT_REQUIRED_USER_SCOPES = [
  "channels:read",
  "groups:read",
  "users:read",
  "users:read.email",
  "emoji:read",
  "bookmarks:read",
  "pins:read",
  "team:read",
  "chat:write",
  "files:read",
  "search:read",
] as const;

export const SLACK_IMPORT_BOT_SCOPES = ["chat:write", "chat:write.public"] as const;

const DEFAULT_SLACK_BASE_URL = "https://slack.com";

const isHtmlPath = (url: string) => /\.html?(?:$|[?#])/i.test(url);

const isSlackFileHost = (url: URL) =>
  url.protocol === "https:" && url.hostname.endsWith(".slack.com");

export class Slack extends Effect.Service<Slack>()("@reintersect/effect/services/Slack", {
  effect: Effect.gen(function* () {
    const platformHttpClient = yield* HttpClient.HttpClient;
    const configuredClientId = yield* Config.option(Config.string("SLACK_IMPORT_CLIENT_ID"));
    const configuredSecret = yield* Config.option(Config.redacted("SLACK_IMPORT_CLIENT_SECRET"));

    const baseUrl = yield* Config.string("SLACK_API_BASE_URL").pipe(
      Config.withDefault(DEFAULT_SLACK_BASE_URL),
      Config.map((configured) => configured.replace(/\/+$/, "")),
    );
    const httpClient = platformHttpClient.pipe(HttpClient.withScope);
    const fakeSlackOrigin = Option.liftPredicate(
      baseUrl,
      (configured) => configured !== DEFAULT_SLACK_BASE_URL,
    ).pipe(
      Option.flatMap(parseUrl),
      Option.map(({ origin }) => origin),
    );
    const downloadAllowed = (url: string) =>
      parseUrl(url).pipe(
        Option.exists(
          (parsed) => isSlackFileHost(parsed) || Option.contains(fakeSlackOrigin, parsed.origin),
        ),
      );
    const downloadImage = yield* makeImageDownloader(fakeSlackOrigin);
    const respond = yield* makeResponder(fakeSlackOrigin);
    const clientId = Option.getOrElse(configuredClientId, () => "");
    const clientSecret = Option.getOrElse(configuredSecret, () => Redacted.make(""));

    if (Option.isNone(configuredClientId)) {
      yield* Effect.logWarning("Slack import is not configured; SLACK_IMPORT_CLIENT_ID is unset");
    }

    const client = yield* Effect.try({
      try: () =>
        new WebClient(undefined, {
          slackApiUrl: `${baseUrl}/api/`,
          retryConfig: { retries: 0 },
          rejectRateLimitedCalls: true,
          timeout: 30_000,
        }),
      catch: () =>
        new SlackApiError({
          operation: "clientCreate",
          cause: new SlackRequestCause({ message: "The Slack client could not be created." }),
        }),
    });
    const bot = yield* makeSlackBot({ client, baseUrl });

    return {
      ...bot,
      authorizeUrl: ({ state, redirectUri }: SlackAuthorizeUrlOptions) => {
        const url = new URL(`${baseUrl}/oauth/v2/authorize`);

        url.searchParams.set("client_id", clientId);
        url.searchParams.set("scope", SLACK_IMPORT_BOT_SCOPES.join(","));
        url.searchParams.set("user_scope", SLACK_IMPORT_REQUIRED_USER_SCOPES.join(","));
        url.searchParams.set("redirect_uri", redirectUri);
        url.searchParams.set("state", state);

        return url.toString();
      },
      exchangeCode: ({ code, redirectUri }: SlackExchangeCodeOptions) =>
        call({
          operation: "oauthAccess",
          schema: OAuthAccessResponse,
          run: () =>
            client.oauth.v2.access({
              client_id: clientId,
              client_secret: Redacted.value(clientSecret),
              code,
              redirect_uri: redirectUri,
            }),
        }).pipe(
          Effect.catchTags({
            SlackTokenInvalidError: ({ code: platformCode }) =>
              Effect.fail(
                new SlackApiError({
                  operation: "oauthAccess",
                  cause: new SlackPlatformCause({ code: platformCode }),
                }),
              ),
            SlackRateLimitedError: () =>
              Effect.fail(
                new SlackApiError({
                  operation: "oauthAccess",
                  cause: new SlackHttpStatusCause({ status: 429 }),
                }),
              ),
          }),
          Effect.flatMap((response) =>
            pipe(
              Option.fromNullable(response.team),
              Option.orElse(() => Option.fromNullable(response.enterprise)),
              Option.match({
                onNone: () =>
                  Effect.fail(
                    new SlackApiError({
                      operation: "oauthAccess",
                      cause: new SlackDecodeCause({
                        message: "Unexpected Slack response at team",
                      }),
                    }),
                  ),
                onSome: (team) =>
                  Effect.succeed({
                    sourceUserId: response.authed_user.id,
                    accessToken: response.authed_user.access_token,
                    scopes: scopeList(response.authed_user.scope),
                    teamId: team.id,
                    teamName: team.name ?? "",
                    isEnterpriseInstall: response.is_enterprise_install ?? false,
                    bot: Option.all({
                      accessToken: Option.fromNullable(response.access_token),
                      botUserId: Option.fromNullable(response.bot_user_id),
                    }).pipe(
                      Option.map((granted) => ({ ...granted, scopes: scopeList(response.scope) })),
                    ),
                  } satisfies SlackUserGrant),
              }),
            ),
          ),
        ),
      revokeToken: (token: SlackToken) =>
        call({
          operation: "authRevoke",
          schema: Schema.Struct({}),
          run: () => client.auth.revoke({ token: Redacted.value(token) }),
        }).pipe(
          Effect.asVoid,
          Effect.catchTags({
            SlackTokenInvalidError: () => Effect.void,
            SlackRateLimitedError: () =>
              Effect.fail(
                new SlackApiError({
                  operation: "authRevoke",
                  cause: new SlackHttpStatusCause({ status: 429 }),
                }),
              ),
          }),
        ),
      teamInfo: (token: SlackToken, teamId?: string) =>
        read({
          operation: "teamInfo",
          schema: TeamInfoResponse,
          run: () => client.team.info({ token: Redacted.value(token), team: teamId }),
        }).pipe(Effect.map(toTeamInfo)),
      listConversations: (token: SlackToken) =>
        pages((cursor) =>
          read({
            operation: "conversationsList",
            schema: ConversationsListResponse,
            run: () =>
              client.conversations.list({
                token: Redacted.value(token),
                types: "public_channel,private_channel",
                exclude_archived: false,
                limit: 200,
                cursor,
              }),
          }).pipe(
            Effect.map((page) => [page.channels.map(toConversation), nextCursor(page)] as const),
          ),
        ),
      listConversationMembers: ({ token, channelId }: SlackChannelOptions) =>
        pages((cursor) =>
          read({
            operation: "conversationsMembers",
            schema: ConversationsMembersResponse,
            run: () =>
              client.conversations.members({
                token: Redacted.value(token),
                channel: channelId,
                limit: 1000,
                cursor,
              }),
          }).pipe(Effect.map((page) => [page.members, nextCursor(page)] as const)),
        ).pipe(Stream.runCollect, Effect.map(Chunk.toReadonlyArray)),
      listUsers: (token: SlackToken) =>
        pages((cursor) =>
          read({
            operation: "usersList",
            schema: UsersListResponse,
            run: () => client.users.list({ token: Redacted.value(token), limit: 200, cursor }),
          }).pipe(Effect.map((page) => [page.members.map(toUser), nextCursor(page)] as const)),
        ),
      listEmoji: (token: SlackToken) =>
        read({
          operation: "emojiList",
          schema: EmojiListResponse,
          run: () => client.emoji.list({ token: Redacted.value(token) }),
        }).pipe(Effect.map(({ emoji }) => emoji)),
      listBookmarks: ({ token, channelId }: SlackChannelOptions) =>
        read({
          operation: "bookmarksList",
          schema: BookmarksListResponse,
          run: () => client.bookmarks.list({ token: Redacted.value(token), channel_id: channelId }),
        }).pipe(Effect.map(({ bookmarks }) => bookmarks.map(toBookmark))),
      listPins: ({ token, channelId }: SlackChannelOptions) =>
        read({
          operation: "pinsList",
          schema: PinsListResponse,
          run: () => client.pins.list({ token: Redacted.value(token), channel: channelId }),
        }).pipe(
          Effect.map(({ items }) =>
            Array.filterMap(items, (item) =>
              Option.fromNullable(item.message).pipe(Option.map(({ ts }) => ts)),
            ),
          ),
        ),
      postMessage: ({ token, channelId, text }: SlackPostMessageOptions) =>
        call({
          operation: "chatPostMessage",
          schema: ChatPostMessageResponse,
          run: () =>
            client.chat.postMessage({
              token: Redacted.value(token),
              channel: channelId,
              text,
              unfurl_links: false,
              unfurl_media: false,
            }),
        }).pipe(Effect.map(({ ts }) => ({ ts }))),
      searchMessages: ({
        token,
        query,
        count,
        sort,
        sortDir,
        cursor,
      }: SlackSearchMessagesOptions) =>
        read({
          operation: "searchMessages",
          schema: SearchMessagesResponse,
          run: () =>
            client.search.messages({
              token: Redacted.value(token),
              query,
              count,
              sort,
              sort_dir: sortDir,
              cursor: Option.getOrUndefined(cursor),
            }),
        }).pipe(Effect.map(toMessageSearch)),
      downloadImage,
      respond,
      downloadPrivateFile: Effect.fn("slack.downloadPrivateFile")(function* ({
        token,
        url,
        maxBytes,
      }: SlackDownloadPrivateFileOptions) {
        if (!downloadAllowed(url)) {
          return yield* new SlackApiError({
            operation: "fileDownload",
            cause: new SlackPlatformCause({ code: "forbidden" }),
          });
        }

        const response = yield* httpClient
          .execute(HttpClientRequest.get(url).pipe(HttpClientRequest.bearerToken(token)))
          .pipe(
            Effect.mapError(
              (error) =>
                new SlackApiError({
                  operation: "fileDownload",
                  cause: new SlackRequestCause({
                    message: `Slack file request failed: ${error._tag}`,
                  }),
                }),
            ),
          );
        const contentType = response.headers["content-type"] ?? "application/octet-stream";
        const tokenInvalid = new SlackTokenInvalidError({
          operation: "fileDownload",
          code: "invalid_auth",
        });

        yield* Effect.when(Effect.fail(tokenInvalid), () => response.status === 401);
        yield* failOnStatus("fileDownload", response);
        yield* Effect.when(
          Effect.fail(tokenInvalid),
          () => contentType.toLowerCase().startsWith("text/html") && !isHtmlPath(url),
        );

        return {
          contentType,
          contentLength: parseHeaderNumber(response.headers["content-length"]),
          body: response.stream.pipe(
            Stream.mapError(
              () =>
                new SlackApiError({
                  operation: "fileDownload",
                  cause: new SlackRequestCause({ message: "The Slack file stream failed." }),
                }),
            ),
            Stream.mapAccumEffect(0, (total, chunk) =>
              Effect.if(total + chunk.length > maxBytes, {
                onTrue: () =>
                  Effect.fail(
                    new SlackApiError({
                      operation: "fileDownload",
                      cause: new SlackRequestCause({
                        message: `The Slack file is larger than ${maxBytes} bytes.`,
                      }),
                    }),
                  ),
                onFalse: () => Effect.succeed([total + chunk.length, chunk] as const),
              }),
            ),
          ),
        } satisfies SlackPrivateFile;
      }),
    };
  }),
}) {}

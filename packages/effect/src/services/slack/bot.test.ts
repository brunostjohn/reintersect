import type { SlackDeliveryFailure } from "./types";
import { HttpClient } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { Chunk, ConfigProvider, Effect, Exit, Layer, Option, Redacted, Stream } from "effect";
import { afterEach, vi } from "vitest";
import {
  SlackApiError,
  SlackDecodeCause,
  SlackHttpStatusCause,
  SlackPlatformCause,
  SlackRateLimitedError,
  SlackRequestCause,
  SlackTokenInvalidError,
} from "#errors/slack";
import { SLACK_CONNECT_BOT_SCOPES, SLACK_CONNECT_OPENID_SCOPES } from "./bot";
import { classifyDeliveryFailure } from "./calls";
import { Slack } from "./service";

const TOKEN = Redacted.make("xoxb-test");

const CONNECT_CONFIG: ReadonlyArray<readonly [string, string]> = [
  ["SLACK_CONNECT_CLIENT_ID", "connect-client"],
  ["SLACK_CONNECT_CLIENT_SECRET", "connect-secret"],
];

interface SentRequest {
  readonly url: string;
  readonly params: URLSearchParams;
}

const json = (body: unknown) =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
  });

const stubSlackApi = (responses: ReadonlyArray<() => Response>) => {
  const sent: Array<SentRequest> = [];
  const queue = [...responses];

  vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
    sent.push({ url: String(input), params: new URLSearchParams(String(init?.body ?? "")) });
    const next = queue.shift();
    if (next === undefined) return Promise.reject(new Error("No stubbed Slack response left"));

    return Promise.resolve(next());
  });

  return sent;
};

const unusedHttpClient = HttpClient.make(() => Effect.die("The HTTP client is not used here"));

const slackLayer = (
  httpClient: HttpClient.HttpClient = unusedHttpClient,
  config: ReadonlyArray<readonly [string, string]> = CONNECT_CONFIG,
) =>
  Slack.Default.pipe(
    Layer.provide(Layer.succeed(HttpClient.HttpClient, httpClient)),
    Layer.provide(Layer.setConfigProvider(ConfigProvider.fromMap(new Map(config)))),
  );

const notConfigured = (operation: SlackApiError["operation"]) =>
  Exit.fail(
    new SlackApiError({
      operation,
      cause: new SlackRequestCause({
        message: "Slack Connect is not configured; SLACK_CONNECT_CLIENT_ID or its secret is unset.",
      }),
    }),
  );

const platformFailure = (operation: SlackApiError["operation"], code: string) =>
  Exit.fail(new SlackApiError({ operation, cause: new SlackPlatformCause({ code }) }));

describe("Slack bot calls", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.effect("posts a customised bot message without unfurls", () => {
    const sent = stubSlackApi([() => json({ ok: true, channel: "C1", ts: "1700000000.000100" })]);
    const blocks = [{ type: "section", text: { type: "mrkdwn", text: "*Launch*" } }];

    return Effect.gen(function* () {
      const slack = yield* Slack;

      const posted = yield* slack.postBotMessage({
        token: TOKEN,
        channelId: "C1",
        text: "Launch",
        blocks,
        threadTs: "1699999999.000100",
        username: "Ada Lovelace",
        iconUrl: "https://api.test/connect/avatar/a1/key",
      });

      expect(posted).toEqual({ ts: "1700000000.000100", channel: "C1" });
      expect(sent[0]?.url).toBe("https://slack.com/api/chat.postMessage");
      expect(sent[0]?.params.get("channel")).toBe("C1");
      expect(sent[0]?.params.get("username")).toBe("Ada Lovelace");
      expect(sent[0]?.params.get("icon_url")).toBe("https://api.test/connect/avatar/a1/key");
      expect(sent[0]?.params.get("thread_ts")).toBe("1699999999.000100");
      expect(sent[0]?.params.has("reply_broadcast")).toBe(false);
      expect(sent[0]?.params.get("unfurl_links")).toBe("false");
      expect(sent[0]?.params.get("unfurl_media")).toBe("false");
      expect(JSON.parse(sent[0]?.params.get("blocks") ?? "null")).toEqual(blocks);
    }).pipe(Effect.provide(slackLayer()));
  });

  it.effect("leaves unset message options out of the request", () => {
    const sent = stubSlackApi([() => json({ ok: true, channel: "C1", ts: "1.1" })]);

    return Effect.gen(function* () {
      const slack = yield* Slack;

      yield* slack.postBotMessage({ token: TOKEN, channelId: "C1", text: "Hello", unfurl: true });

      expect(sent[0]?.params.get("unfurl_links")).toBe("true");
      expect(
        ["blocks", "thread_ts", "reply_broadcast", "username", "icon_url"].filter((key) =>
          sent[0]?.params.has(key),
        ),
      ).toEqual([]);
    }).pipe(Effect.provide(slackLayer()));
  });

  it.effect("posts a message once when Slack rate limits it", () => {
    const sent = stubSlackApi([
      () =>
        new Response(JSON.stringify({ ok: false }), {
          status: 429,
          headers: { "content-type": "application/json", "retry-after": "3" },
        }),
    ]);

    return Effect.gen(function* () {
      const slack = yield* Slack;

      const exit = yield* Effect.exit(
        slack.postBotMessage({ token: TOKEN, channelId: "C1", text: "Hello" }),
      );

      expect(exit).toStrictEqual(
        Exit.fail(new SlackRateLimitedError({ operation: "chatPostMessage", retryAfterMs: 3000 })),
      );
      expect(sent).toHaveLength(1);
    }).pipe(Effect.provide(slackLayer()));
  });

  it.effect("updates a message and surfaces a refused update as its platform code", () => {
    const sent = stubSlackApi([
      () => json({ ok: true, channel: "C1", ts: "1.1", text: "Edited" }),
      () => json({ ok: false, error: "cant_update_message" }),
    ]);

    return Effect.gen(function* () {
      const slack = yield* Slack;

      const updated = yield* slack.updateMessage({
        token: TOKEN,
        channelId: "C1",
        ts: "1.1",
        text: "Edited",
      });
      const refused = yield* Effect.exit(
        slack.updateMessage({ token: TOKEN, channelId: "C1", ts: "1.2", text: "Edited" }),
      );

      expect(updated).toEqual({ ts: "1.1" });
      expect(sent[0]?.url).toBe("https://slack.com/api/chat.update");
      expect(sent[0]?.params.get("ts")).toBe("1.1");
      expect(sent[0]?.params.get("text")).toBe("Edited");
      expect(refused).toStrictEqual(platformFailure("chatUpdate", "cant_update_message"));
    }).pipe(Effect.provide(slackLayer()));
  });

  it.effect("surfaces a missing message on delete", () => {
    const sent = stubSlackApi([
      () => json({ ok: true, channel: "C1", ts: "1.1" }),
      () => json({ ok: false, error: "message_not_found" }),
    ]);

    return Effect.gen(function* () {
      const slack = yield* Slack;

      yield* slack.deleteMessage({ token: TOKEN, channelId: "C1", ts: "1.1" });
      const missing = yield* Effect.exit(
        slack.deleteMessage({ token: TOKEN, channelId: "C1", ts: "1.2" }),
      );

      expect(sent[0]?.url).toBe("https://slack.com/api/chat.delete");
      expect(missing).toStrictEqual(platformFailure("chatDelete", "message_not_found"));
    }).pipe(Effect.provide(slackLayer()));
  });

  it.effect("joins a conversation and reads its details", () => {
    const sent = stubSlackApi([
      () => json({ ok: true, channel: { id: "C1", name: "launch", is_private: false } }),
      () =>
        json({
          ok: true,
          channel: {
            id: "C1",
            name: "launch",
            is_private: false,
            is_archived: false,
            is_ext_shared: true,
            is_member: true,
            context_team_id: "T1",
          },
        }),
    ]);

    return Effect.gen(function* () {
      const slack = yield* Slack;

      const joined = yield* slack.joinConversation({ token: TOKEN, channelId: "C1" });
      const info = yield* slack.conversationInfo({ token: TOKEN, channelId: "C1" });

      expect(joined).toEqual({ channelId: "C1", name: "launch", isPrivate: false });
      expect(info).toEqual({
        id: "C1",
        name: "launch",
        isPrivate: false,
        isArchived: false,
        isExtShared: true,
        isMember: true,
        teamId: Option.some("T1"),
      });
      expect(sent.map(({ url }) => url)).toEqual([
        "https://slack.com/api/conversations.join",
        "https://slack.com/api/conversations.info",
      ]);
    }).pipe(Effect.provide(slackLayer()));
  });

  it.effect("pages through the conversations the bot can see", () => {
    const sent = stubSlackApi([
      () =>
        json({
          ok: true,
          channels: [{ id: "C1", name: "general", is_member: true }],
          response_metadata: { next_cursor: "page-2" },
        }),
      () =>
        json({
          ok: true,
          channels: [{ id: "G1", name: "secret", is_private: true }],
          response_metadata: { next_cursor: "" },
        }),
    ]);

    return Effect.gen(function* () {
      const slack = yield* Slack;

      const conversations = yield* Stream.runCollect(slack.listBotConversations(TOKEN));

      expect(Chunk.toReadonlyArray(conversations).map(({ id }) => id)).toEqual(["C1", "G1"]);
      expect(sent[0]?.params.get("types")).toBe("public_channel,private_channel");
      expect(sent[0]?.params.get("exclude_archived")).toBe("true");
      expect(sent[0]?.params.get("limit")).toBe("200");
      expect(sent[1]?.params.get("cursor")).toBe("page-2");
    }).pipe(Effect.provide(slackLayer()));
  });

  it.effect("reads a user's profile with the 192 pixel avatar first", () => {
    const sent = stubSlackApi([
      () =>
        json({
          ok: true,
          user: {
            id: "U1",
            team_id: "T2",
            name: "ada",
            real_name: "Ada Lovelace",
            is_stranger: true,
            profile: {
              display_name: "ada",
              image_72: "https://avatars.slack-edge.com/ada-72.png",
              image_192: "https://avatars.slack-edge.com/ada-192.png",
              image_512: "https://avatars.slack-edge.com/ada-512.png",
            },
          },
        }),
    ]);

    return Effect.gen(function* () {
      const slack = yield* Slack;

      const user = yield* slack.userInfo({ token: TOKEN, userId: "U1" });

      expect(user).toEqual({
        id: "U1",
        teamId: "T2",
        name: "ada",
        realName: "Ada Lovelace",
        displayName: "ada",
        avatarUrl: Option.some("https://avatars.slack-edge.com/ada-192.png"),
        email: Option.none(),
        isBot: false,
        isDeleted: false,
        isStranger: true,
        isAdmin: false,
        isOwner: false,
        isPrimaryOwner: false,
      });
      expect(sent[0]?.params.get("user")).toBe("U1");
    }).pipe(Effect.provide(slackLayer()));
  });

  it.effect("reads a user's email and workspace role when Slack returns them", () => {
    stubSlackApi([
      () =>
        json({
          ok: true,
          user: {
            id: "U2",
            team_id: "T2",
            is_admin: true,
            is_owner: true,
            is_primary_owner: false,
            profile: { email: "grace@acme.test" },
          },
        }),
    ]);

    return Effect.gen(function* () {
      const slack = yield* Slack;

      const user = yield* slack.userInfo({ token: TOKEN, userId: "U2" });

      expect(user).toMatchObject({
        email: Option.some("grace@acme.test"),
        isAdmin: true,
        isOwner: true,
        isPrimaryOwner: false,
      });
    }).pipe(Effect.provide(slackLayer()));
  });

  it.effect("pins a message and treats an existing pin as done", () => {
    const sent = stubSlackApi([
      () => json({ ok: true }),
      () => json({ ok: false, error: "already_pinned" }),
      () => json({ ok: false, error: "not_in_channel" }),
    ]);

    return Effect.gen(function* () {
      const slack = yield* Slack;

      yield* slack.pinMessage({ token: TOKEN, channelId: "C1", ts: "1.1" });
      yield* slack.pinMessage({ token: TOKEN, channelId: "C1", ts: "1.1" });
      const refused = yield* Effect.exit(
        slack.pinMessage({ token: TOKEN, channelId: "C1", ts: "1.1" }),
      );

      expect(sent[0]?.url).toBe("https://slack.com/api/pins.add");
      expect(sent[0]?.params.get("timestamp")).toBe("1.1");
      expect(refused).toStrictEqual(platformFailure("pinsAdd", "not_in_channel"));
    }).pipe(Effect.provide(slackLayer()));
  });

  it.effect("unpins a message and treats a missing pin as done", () => {
    const sent = stubSlackApi([
      () => json({ ok: true }),
      () => json({ ok: false, error: "no_pin" }),
      () => json({ ok: false, error: "missing_scope" }),
    ]);

    return Effect.gen(function* () {
      const slack = yield* Slack;

      yield* slack.unpinMessage({ token: TOKEN, channelId: "C1", ts: "1.1" });
      yield* slack.unpinMessage({ token: TOKEN, channelId: "C1", ts: "1.1" });
      const refused = yield* Effect.exit(
        slack.unpinMessage({ token: TOKEN, channelId: "C1", ts: "1.1" }),
      );

      expect(sent[0]?.url).toBe("https://slack.com/api/pins.remove");
      expect(sent[0]?.params.get("channel")).toBe("C1");
      expect(sent[0]?.params.get("timestamp")).toBe("1.1");
      expect(refused).toStrictEqual(platformFailure("pinsRemove", "missing_scope"));
    }).pipe(Effect.provide(slackLayer()));
  });

  it.effect("adds a reaction and treats an existing one as done", () => {
    const sent = stubSlackApi([
      () => json({ ok: true }),
      () => json({ ok: false, error: "already_reacted" }),
      () => json({ ok: false, error: "missing_scope" }),
    ]);

    return Effect.gen(function* () {
      const slack = yield* Slack;

      const reaction = { token: TOKEN, channelId: "C1", ts: "1.1", name: "+1" };

      yield* slack.reactionsAdd(reaction);
      yield* slack.reactionsAdd(reaction);
      const refused = yield* Effect.exit(slack.reactionsAdd(reaction));

      expect(sent[0]?.url).toBe("https://slack.com/api/reactions.add");
      expect(sent[0]?.params.get("channel")).toBe("C1");
      expect(sent[0]?.params.get("timestamp")).toBe("1.1");
      expect(sent[0]?.params.get("name")).toBe("+1");
      expect(refused).toStrictEqual(platformFailure("reactionsAdd", "missing_scope"));
    }).pipe(Effect.provide(slackLayer()));
  });

  it.effect("removes a reaction and treats a missing one as done", () => {
    const sent = stubSlackApi([
      () => json({ ok: true }),
      () => json({ ok: false, error: "no_reaction" }),
      () => json({ ok: false, error: "message_not_found" }),
    ]);

    return Effect.gen(function* () {
      const slack = yield* Slack;

      const reaction = { token: TOKEN, channelId: "C1", ts: "1.1", name: "tada" };

      yield* slack.reactionsRemove(reaction);
      yield* slack.reactionsRemove(reaction);
      const refused = yield* Effect.exit(slack.reactionsRemove(reaction));

      expect(sent[0]?.url).toBe("https://slack.com/api/reactions.remove");
      expect(sent[0]?.params.get("name")).toBe("tada");
      expect(sent[0]?.params.get("timestamp")).toBe("1.1");
      expect(refused).toStrictEqual(platformFailure("reactionsRemove", "message_not_found"));
    }).pipe(Effect.provide(slackLayer()));
  });

  it.effect("reads a message's reactions in full, and none from a bare message", () => {
    const sent = stubSlackApi([
      () =>
        json({
          ok: true,
          type: "message",
          channel: "C1",
          message: {
            ts: "1.1",
            reactions: [
              { name: "+1", users: ["U1", "UBOT"], count: 2 },
              { name: "tada", count: 1 },
            ],
          },
        }),
      () => json({ ok: true, type: "message", channel: "C1", message: { ts: "1.2" } }),
    ]);

    return Effect.gen(function* () {
      const slack = yield* Slack;

      const reacted = yield* slack.reactionsGet({ token: TOKEN, channelId: "C1", ts: "1.1" });
      const bare = yield* slack.reactionsGet({ token: TOKEN, channelId: "C1", ts: "1.2" });

      expect(sent[0]?.url).toBe("https://slack.com/api/reactions.get");
      expect(sent[0]?.params.get("full")).toBe("true");
      expect(reacted).toEqual([
        { name: "+1", users: ["U1", "UBOT"], count: 2 },
        { name: "tada", users: [], count: 1 },
      ]);
      expect(bare).toEqual([]);
    }).pipe(Effect.provide(slackLayer()));
  });

  it.effect("reads file details", () => {
    stubSlackApi([
      () =>
        json({
          ok: true,
          file: {
            id: "F1",
            name: "plan.pdf",
            mimetype: "application/pdf",
            size: 2048,
            url_private_download: "https://files.slack.com/files-pri/T1-F1/download/plan.pdf",
            is_external: false,
            mode: "hosted",
          },
        }),
    ]);

    return Effect.gen(function* () {
      const slack = yield* Slack;

      const file = yield* slack.fileInfo({ token: TOKEN, fileId: "F1" });

      expect(file).toEqual({
        id: "F1",
        name: "plan.pdf",
        mimetype: "application/pdf",
        size: 2048,
        urlPrivateDownload: Option.some(
          "https://files.slack.com/files-pri/T1-F1/download/plan.pdf",
        ),
        isExternal: false,
        mode: Option.some("hosted"),
      });
    }).pipe(Effect.provide(slackLayer()));
  });

  it.effect("surfaces a rate-limited profile or file read at once instead of waiting", () => {
    const limited = () =>
      new Response(JSON.stringify({ ok: false }), {
        status: 429,
        headers: { "content-type": "application/json", "retry-after": "30" },
      });
    const sent = stubSlackApi([limited, limited]);

    return Effect.gen(function* () {
      const slack = yield* Slack;

      const user = yield* Effect.exit(slack.userInfo({ token: TOKEN, userId: "U1" }));
      const file = yield* Effect.exit(slack.fileInfo({ token: TOKEN, fileId: "F1" }));

      expect(user).toStrictEqual(
        Exit.fail(new SlackRateLimitedError({ operation: "usersInfo", retryAfterMs: 30_000 })),
      );
      expect(file).toStrictEqual(
        Exit.fail(new SlackRateLimitedError({ operation: "filesInfo", retryAfterMs: 30_000 })),
      );
      expect(sent).toHaveLength(2);
    }).pipe(Effect.provide(slackLayer()));
  });
});

describe("Slack Connect OAuth", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.effect("asks for the bot scopes on the authorize page", () =>
    Effect.gen(function* () {
      const slack = yield* Slack;

      const url = new URL(
        yield* slack.connectAuthorizeUrl({ state: "invite-1", redirectUri: "https://api.test/cb" }),
      );

      expect(url.origin + url.pathname).toBe("https://slack.com/oauth/v2/authorize");
      expect(url.searchParams.get("client_id")).toBe("connect-client");
      expect(url.searchParams.get("scope")).toBe(SLACK_CONNECT_BOT_SCOPES.join(","));
      expect(url.searchParams.get("scope")?.split(",")).toEqual(
        expect.arrayContaining(["commands", "users:read.email", "reactions:write"]),
      );
      expect(url.searchParams.has("user_scope")).toBe(false);
      expect(url.searchParams.get("state")).toBe("invite-1");
    }).pipe(Effect.provide(slackLayer())),
  );

  it.effect("exchanges a code for a bot grant", () => {
    const sent = stubSlackApi([
      () =>
        json({
          ok: true,
          access_token: "xoxb-granted",
          token_type: "bot",
          scope: "channels:history,chat:write,chat:write.customize",
          bot_user_id: "UBOT",
          app_id: "A1",
          team: { id: "T1", name: "Acme" },
          enterprise: null,
          authed_user: { id: "U1" },
          is_enterprise_install: false,
        }),
    ]);

    return Effect.gen(function* () {
      const slack = yield* Slack;

      const grant = yield* slack.connectExchangeCode({
        code: "code-1",
        redirectUri: "https://api.test/cb",
      });

      expect(Redacted.value(grant.accessToken)).toBe("xoxb-granted");
      expect(grant).toMatchObject({
        botUserId: "UBOT",
        appId: "A1",
        teamId: "T1",
        teamName: "Acme",
        enterpriseId: Option.none(),
        scopes: ["channels:history", "chat:write", "chat:write.customize"],
        installedBySlackUserId: "U1",
      });
      expect(sent[0]?.url).toBe("https://slack.com/api/oauth.v2.access");
      expect(sent[0]?.params.get("client_id")).toBe("connect-client");
      expect(sent[0]?.params.get("client_secret")).toBe("connect-secret");
    }).pipe(Effect.provide(slackLayer()));
  });

  it.effect("reports a grant without a team as a decode failure", () => {
    stubSlackApi([
      () =>
        json({
          ok: true,
          access_token: "xoxb-granted",
          bot_user_id: "UBOT",
          app_id: "A1",
          team: null,
          enterprise: { id: "E1", name: "Org" },
          authed_user: { id: "U1" },
        }),
    ]);

    return Effect.gen(function* () {
      const slack = yield* Slack;

      const exit = yield* Effect.exit(
        slack.connectExchangeCode({ code: "code-1", redirectUri: "https://api.test/cb" }),
      );

      expect(exit).toStrictEqual(
        Exit.fail(
          new SlackApiError({
            operation: "connectOauthAccess",
            cause: new SlackDecodeCause({ message: "Unexpected Slack response at team" }),
          }),
        ),
      );
    }).pipe(Effect.provide(slackLayer()));
  });

  it.effect("refuses the Connect flow while its client is unset", () => {
    const sent = stubSlackApi([]);

    return Effect.gen(function* () {
      const slack = yield* Slack;

      const authorize = yield* Effect.exit(
        slack.connectAuthorizeUrl({ state: "invite-1", redirectUri: "https://api.test/cb" }),
      );
      const exchange = yield* Effect.exit(
        slack.connectExchangeCode({ code: "code-1", redirectUri: "https://api.test/cb" }),
      );

      expect(authorize).toStrictEqual(notConfigured("connectAuthorize"));
      expect(exchange).toStrictEqual(notConfigured("connectOauthAccess"));
      expect(sent).toEqual([]);
    }).pipe(Effect.provide(slackLayer(unusedHttpClient, [])));
  });
});

const idToken = (claims: Readonly<Record<string, unknown>>) =>
  ["header", Buffer.from(JSON.stringify(claims)).toString("base64url"), "signature"].join(".");

describe("Sign in with Slack for the Connect viewer", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.effect("asks for the OpenID scopes without a team hint", () =>
    Effect.gen(function* () {
      const slack = yield* Slack;

      const url = new URL(
        yield* slack.connectOpenIdAuthorizeUrl({
          state: "state-1",
          nonce: "nonce-1",
          redirectUri: "https://api.test/connect/view/auth/slack/callback",
        }),
      );

      expect(url.origin + url.pathname).toBe("https://slack.com/openid/connect/authorize");
      expect(Object.fromEntries(url.searchParams)).toEqual({
        response_type: "code",
        client_id: "connect-client",
        scope: "openid profile",
        redirect_uri: "https://api.test/connect/view/auth/slack/callback",
        state: "state-1",
        nonce: "nonce-1",
      });
      expect(SLACK_CONNECT_OPENID_SCOPES).toEqual(["openid", "profile"]);
    }).pipe(Effect.provide(slackLayer())),
  );

  it.effect("exchanges a code for the person's Slack identity", () => {
    const sent = stubSlackApi([
      () =>
        json({
          ok: true,
          access_token: "xoxp-openid",
          token_type: "Bearer",
          id_token: idToken({ nonce: "nonce-1" }),
        }),
      () =>
        json({
          ok: true,
          sub: "U1",
          "https://slack.com/user_id": "U1",
          "https://slack.com/team_id": "T1",
          name: "Ada Lovelace",
          picture: "https://avatars.slack-edge.com/ada.png",
        }),
      () => json({ ok: true, revoked: true }),
    ]);

    return Effect.gen(function* () {
      const slack = yield* Slack;

      const identity = yield* slack.connectOpenIdExchange({
        code: "code-1",
        redirectUri: "https://api.test/cb",
      });

      expect(identity).toStrictEqual({
        userId: "U1",
        teamId: "T1",
        name: Option.some("Ada Lovelace"),
        picture: Option.some("https://avatars.slack-edge.com/ada.png"),
        nonce: Option.some("nonce-1"),
      });
      expect(sent[0]?.url).toBe("https://slack.com/api/openid.connect.token");
      expect(Object.fromEntries(sent[0]?.params ?? [])).toEqual({
        client_id: "connect-client",
        client_secret: "connect-secret",
        code: "code-1",
        redirect_uri: "https://api.test/cb",
        grant_type: "authorization_code",
      });
      expect(sent[1]?.url).toBe("https://slack.com/api/openid.connect.userInfo");
      expect(sent[2]?.url).toBe("https://slack.com/api/auth.revoke");
      expect(sent[2]?.params.get("token")).toBe("xoxp-openid");
      expect(sent).toHaveLength(3);
    }).pipe(Effect.provide(slackLayer()));
  });

  it.effect("still signs the person in when Slack won't revoke the sign-in token", () => {
    const sent = stubSlackApi([
      () => json({ ok: true, access_token: "xoxp-openid", id_token: idToken({}) }),
      () =>
        json({ ok: true, "https://slack.com/user_id": "U1", "https://slack.com/team_id": "T1" }),
      () => json({ ok: false, error: "internal_error" }),
    ]);

    return Effect.gen(function* () {
      const slack = yield* Slack;

      const identity = yield* slack.connectOpenIdExchange({
        code: "code-1",
        redirectUri: "https://api.test/cb",
      });

      expect(identity.userId).toBe("U1");
      expect(sent[2]?.url).toBe("https://slack.com/api/auth.revoke");
    }).pipe(Effect.provide(slackLayer()));
  });

  it.effect("returns no name, picture or nonce when Slack leaves them out", () => {
    stubSlackApi([
      () => json({ ok: true, access_token: "xoxp-openid", id_token: "not-a-jwt" }),
      () =>
        json({
          ok: true,
          "https://slack.com/user_id": "U1",
          "https://slack.com/team_id": "T1",
          name: "",
          picture: null,
        }),
      () => json({ ok: true, revoked: true }),
    ]);

    return Effect.gen(function* () {
      const slack = yield* Slack;

      const identity = yield* slack.connectOpenIdExchange({
        code: "code-1",
        redirectUri: "https://api.test/cb",
      });

      expect(identity).toStrictEqual({
        userId: "U1",
        teamId: "T1",
        name: Option.none(),
        picture: Option.none(),
        nonce: Option.none(),
      });
    }).pipe(Effect.provide(slackLayer()));
  });

  it.effect("surfaces a refused code and never asks for the profile", () => {
    const sent = stubSlackApi([() => json({ ok: false, error: "invalid_code" })]);

    return Effect.gen(function* () {
      const slack = yield* Slack;

      const exit = yield* Effect.exit(
        slack.connectOpenIdExchange({ code: "code-1", redirectUri: "https://api.test/cb" }),
      );

      expect(exit).toStrictEqual(platformFailure("connectOauthAccess", "invalid_code"));
      expect(sent).toHaveLength(1);
    }).pipe(Effect.provide(slackLayer()));
  });

  it.effect("reports a revoked sign-in token as an invalid token on the profile read", () => {
    const sent = stubSlackApi([
      () => json({ ok: true, access_token: "xoxp-openid", id_token: idToken({}) }),
      () => json({ ok: false, error: "token_revoked" }),
      () => json({ ok: false, error: "token_revoked" }),
    ]);

    return Effect.gen(function* () {
      const slack = yield* Slack;

      const exit = yield* Effect.exit(
        slack.connectOpenIdExchange({ code: "code-1", redirectUri: "https://api.test/cb" }),
      );

      expect(exit).toStrictEqual(
        Exit.fail(
          new SlackTokenInvalidError({ operation: "connectOpenIdUserInfo", code: "token_revoked" }),
        ),
      );
      expect(sent.map(({ url }) => url)).toEqual([
        "https://slack.com/api/openid.connect.token",
        "https://slack.com/api/openid.connect.userInfo",
        "https://slack.com/api/auth.revoke",
      ]);
    }).pipe(Effect.provide(slackLayer()));
  });

  it.effect("refuses to sign in while the Connect client is unset", () => {
    const sent = stubSlackApi([]);

    return Effect.gen(function* () {
      const slack = yield* Slack;

      const authorize = yield* Effect.exit(
        slack.connectOpenIdAuthorizeUrl({
          state: "state-1",
          nonce: "nonce-1",
          redirectUri: "https://api.test/cb",
        }),
      );
      const exchange = yield* Effect.exit(
        slack.connectOpenIdExchange({ code: "code-1", redirectUri: "https://api.test/cb" }),
      );

      expect(authorize).toStrictEqual(notConfigured("connectAuthorize"));
      expect(exchange).toStrictEqual(notConfigured("connectOauthAccess"));
      expect(sent).toEqual([]);
    }).pipe(Effect.provide(slackLayer(unusedHttpClient, [])));
  });
});

describe("classifyDeliveryFailure", () => {
  const platform = (code: string) =>
    new SlackApiError({ operation: "chatPostMessage", cause: new SlackPlatformCause({ code }) });

  it.each<[string, Parameters<typeof classifyDeliveryFailure>[0], SlackDeliveryFailure]>([
    [
      "a rate limit",
      new SlackRateLimitedError({ operation: "chatPostMessage", retryAfterMs: 4000 }),
      { kind: "rateLimited", retryAfterMs: 4000 },
    ],
    [
      "a revoked token",
      new SlackTokenInvalidError({ operation: "chatPostMessage", code: "token_revoked" }),
      { kind: "peerTerminal", code: "token_revoked" },
    ],
    [
      "a missing channel",
      platform("channel_not_found"),
      { kind: "peerTerminal", code: "channel_not_found" },
    ],
    ["an archived channel", platform("is_archived"), { kind: "peerTerminal", code: "is_archived" }],
    ["a removed bot", platform("not_in_channel"), { kind: "peerTerminal", code: "not_in_channel" }],
    ["a missing scope", platform("missing_scope"), { kind: "peerTerminal", code: "missing_scope" }],
    [
      "an account_inactive code",
      platform("account_inactive"),
      { kind: "peerTerminal", code: "account_inactive" },
    ],
    ["a long message", platform("msg_too_long"), { kind: "rowTerminal", code: "msg_too_long" }],
    ["invalid blocks", platform("invalid_blocks"), { kind: "rowTerminal", code: "invalid_blocks" }],
    [
      "malformed blocks",
      platform("invalid_blocks_format"),
      { kind: "rowTerminal", code: "invalid_blocks_format" },
    ],
    ["an empty message", platform("no_text"), { kind: "rowTerminal", code: "no_text" }],
    [
      "a missing message",
      platform("message_not_found"),
      { kind: "rowTerminal", code: "message_not_found" },
    ],
    [
      "a refused edit",
      platform("cant_update_message"),
      { kind: "rowTerminal", code: "cant_update_message" },
    ],
    [
      "an internal error",
      platform("internal_error"),
      { kind: "retryable", code: "internal_error" },
    ],
    [
      "a server error",
      new SlackApiError({
        operation: "chatUpdate",
        cause: new SlackHttpStatusCause({ status: 503 }),
      }),
      { kind: "retryable", code: "http_503" },
    ],
    [
      "a network failure",
      new SlackApiError({
        operation: "chatUpdate",
        cause: new SlackRequestCause({ message: "reset" }),
      }),
      { kind: "retryable", code: "request_failed" },
    ],
    [
      "an unexpected response",
      new SlackApiError({
        operation: "chatUpdate",
        cause: new SlackDecodeCause({ message: "ts" }),
      }),
      { kind: "retryable", code: "decode_failed" },
    ],
  ])("classifies %s", (_label, error, expected) => {
    expect(classifyDeliveryFailure(error)).toEqual(expected);
  });
});

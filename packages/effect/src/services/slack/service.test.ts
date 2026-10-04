import { HttpClient, type HttpClientRequest, HttpClientResponse } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import {
  Chunk,
  ConfigProvider,
  Effect,
  Exit,
  Fiber,
  Layer,
  Option,
  Redacted,
  Ref,
  Stream,
  TestClock,
} from "effect";
import { afterEach, vi } from "vitest";
import {
  SlackApiError,
  SlackDecodeCause,
  SlackPlatformCause,
  SlackRateLimitedError,
  SlackRequestCause,
  SlackTokenInvalidError,
} from "#errors/slack";
import { SLACK_IMPORT_BOT_SCOPES, SLACK_IMPORT_REQUIRED_USER_SCOPES, Slack } from "./service";

const TOKEN = Redacted.make("xoxp-test");

const BASE_CONFIG: ReadonlyArray<readonly [string, string]> = [
  ["SLACK_IMPORT_CLIENT_ID", "client-1"],
  ["SLACK_IMPORT_CLIENT_SECRET", "client-secret"],
];

interface SentRequest {
  readonly url: string;
  readonly params: URLSearchParams;
}

const json = (body: unknown, init?: ResponseInit) =>
  new Response(JSON.stringify(body), {
    status: 200,
    ...init,
    headers: { "content-type": "application/json", ...init?.headers },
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
  config: ReadonlyArray<readonly [string, string]> = [],
) =>
  Slack.Default.pipe(
    Layer.provide(Layer.succeed(HttpClient.HttpClient, httpClient)),
    Layer.provide(
      Layer.setConfigProvider(ConfigProvider.fromMap(new Map([...BASE_CONFIG, ...config]))),
    ),
  );

const fileClient = (
  response: () => Response,
  requests?: Ref.Ref<ReadonlyArray<HttpClientRequest.HttpClientRequest>>,
) =>
  HttpClient.make((request) =>
    Effect.as(
      requests === undefined ? Effect.void : Ref.update(requests, (sent) => [...sent, request]),
      HttpClientResponse.fromWeb(request, response()),
    ),
  );

const FILE_URL = "https://files.slack.com/files-pri/T1-F1/report.pdf";

interface DownloadTarget {
  readonly url?: string;
  readonly config?: ReadonlyArray<readonly [string, string]>;
}

const FORBIDDEN_DOWNLOAD = Exit.fail(
  new SlackApiError({
    operation: "fileDownload",
    cause: new SlackPlatformCause({ code: "forbidden" }),
  }),
);

describe("Slack Web API", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.effect("pages through conversations with the cursor", () => {
    const sent = stubSlackApi([
      () =>
        json({
          ok: true,
          channels: [
            {
              id: "C1",
              name: "general",
              is_general: true,
              is_member: true,
              num_members: 4,
              topic: { value: "Hello" },
              purpose: { value: "Everything" },
              created: 1_700_000_000,
            },
            { id: "C2", name: "secret", is_private: true },
          ],
          response_metadata: { next_cursor: "page-2" },
        }),
      () =>
        json({
          ok: true,
          channels: [{ id: "C3", name: "old", is_archived: true }],
          response_metadata: { next_cursor: "" },
        }),
    ]);

    return Effect.gen(function* () {
      const slack = yield* Slack;

      const conversations = yield* Stream.runCollect(slack.listConversations(TOKEN));

      expect(Chunk.toReadonlyArray(conversations)).toEqual([
        {
          id: "C1",
          name: "general",
          isPrivate: false,
          isArchived: false,
          isGeneral: true,
          isMember: true,
          memberCount: Option.some(4),
          topic: "Hello",
          purpose: "Everything",
          createdAt: Option.some(new Date(1_700_000_000_000)),
          sharedTeamIds: [],
        },
        expect.objectContaining({ id: "C2", isPrivate: true, memberCount: Option.none() }),
        expect.objectContaining({ id: "C3", isArchived: true, createdAt: Option.none() }),
      ]);
      expect(sent.map(({ url }) => url)).toEqual([
        "https://slack.com/api/conversations.list",
        "https://slack.com/api/conversations.list",
      ]);
      expect(sent[0]?.params.get("types")).toBe("public_channel,private_channel");
      expect(sent[0]?.params.get("exclude_archived")).toBe("false");
      expect(sent[0]?.params.get("cursor")).toBeNull();
      expect(sent[1]?.params.get("cursor")).toBe("page-2");
    }).pipe(Effect.provide(slackLayer()));
  });

  it.effect("reads the outside workspaces a Slack Connect channel is shared with", () => {
    stubSlackApi([
      () =>
        json({
          ok: true,
          channels: [
            {
              id: "C1",
              name: "ext-partner",
              is_ext_shared: true,
              context_team_id: "T1",
              shared_team_ids: ["TPARTNER", "T1", "TGRID"],
              connected_team_ids: ["TAGENCY", "TPARTNER"],
              internal_team_ids: ["TGRID"],
            },
            {
              id: "C2",
              name: "org-wide",
              is_ext_shared: false,
              context_team_id: "T1",
              shared_team_ids: ["T1", "TGRID"],
            },
            { id: "C3", name: "engineering" },
          ],
        }),
    ]);

    return Effect.gen(function* () {
      const slack = yield* Slack;

      const conversations = yield* Stream.runCollect(slack.listConversations(TOKEN));

      expect(
        Chunk.toReadonlyArray(
          Chunk.map(conversations, ({ id, sharedTeamIds }) => [id, sharedTeamIds]),
        ),
      ).toEqual([
        ["C1", ["TAGENCY", "TPARTNER"]],
        ["C2", []],
        ["C3", []],
      ]);
    }).pipe(Effect.provide(slackLayer()));
  });

  it.effect("pages through users and maps their profiles", () => {
    const sent = stubSlackApi([
      () =>
        json({
          ok: true,
          members: [
            {
              id: "U1",
              name: "ada",
              real_name: "Ada Lovelace",
              tz: "Europe/London",
              profile: {
                email: "ada@example.com",
                display_name: "ada",
                title: "Engineer",
                image_192: "https://avatars.slack-edge.com/ada-192.png",
              },
            },
          ],
          response_metadata: { next_cursor: "next" },
        }),
      () =>
        json({
          ok: true,
          members: [{ id: "USLACKBOT", name: "slackbot", is_bot: true, profile: {} }],
        }),
    ]);

    return Effect.gen(function* () {
      const slack = yield* Slack;

      const users = Chunk.toReadonlyArray(yield* Stream.runCollect(slack.listUsers(TOKEN)));

      expect(users).toEqual([
        {
          id: "U1",
          name: "ada",
          realName: "Ada Lovelace",
          displayName: "ada",
          title: "Engineer",
          email: Option.some("ada@example.com"),
          avatarUrl: Option.some("https://avatars.slack-edge.com/ada-192.png"),
          isBot: false,
          isDeleted: false,
          isAdmin: false,
          isRestricted: false,
          isUltraRestricted: false,
          tz: Option.some("Europe/London"),
        },
        expect.objectContaining({ id: "USLACKBOT", isBot: true, email: Option.none() }),
      ]);
      expect(sent[1]?.params.get("cursor")).toBe("next");
    }).pipe(Effect.provide(slackLayer()));
  });

  it.effect("counts bot, workflow and app bot users as bots but keeps app installers human", () => {
    stubSlackApi([
      () =>
        json({
          ok: true,
          members: [
            { id: "U_INSTALLER", name: "ada", is_app_user: true, profile: { bot_id: "" } },
            { id: "U_WORKFLOW", name: "standup", is_workflow_bot: true },
            {
              id: "U_GITHUB",
              name: "github",
              profile: { bot_id: "B_GITHUB", api_app_id: "A_GITHUB" },
            },
            { id: "U_DEPLOY", name: "deploy", is_bot: true },
            { id: "USLACKBOT", name: "slackbot", is_bot: false },
          ],
        }),
    ]);

    return Effect.gen(function* () {
      const slack = yield* Slack;

      const users = Chunk.toReadonlyArray(yield* Stream.runCollect(slack.listUsers(TOKEN)));

      expect(users.map(({ id, isBot }) => [id, isBot])).toEqual([
        ["U_INSTALLER", false],
        ["U_WORKFLOW", true],
        ["U_GITHUB", true],
        ["U_DEPLOY", true],
        ["USLACKBOT", true],
      ]);
    }).pipe(Effect.provide(slackLayer()));
  });

  it.effect("reports an unexpected response shape as a decode failure", () => {
    stubSlackApi([() => json({ ok: true, team: { id: "T1", name: "Acme" } })]);

    return Effect.gen(function* () {
      const slack = yield* Slack;

      const exit = yield* Effect.exit(slack.teamInfo(TOKEN));

      expect(exit).toStrictEqual(
        Exit.fail(
          new SlackApiError({
            operation: "teamInfo",
            cause: new SlackDecodeCause({ message: "Unexpected Slack response at team.domain" }),
          }),
        ),
      );
    }).pipe(Effect.provide(slackLayer()));
  });

  it.effect("maps a platform rate limit to its retry delay", () => {
    stubSlackApi([() => json({ ok: false }, { status: 429, headers: { "retry-after": "7" } })]);

    return Effect.gen(function* () {
      const slack = yield* Slack;

      const exit = yield* Effect.exit(
        slack.postMessage({ token: TOKEN, channelId: "C1", text: "We moved" }),
      );

      expect(exit).toStrictEqual(
        Exit.fail(new SlackRateLimitedError({ operation: "chatPostMessage", retryAfterMs: 7000 })),
      );
    }).pipe(Effect.provide(slackLayer()));
  });

  it.effect("waits out a rate limit and a server error before a read succeeds", () => {
    const sent = stubSlackApi([
      () => json({ ok: false }, { status: 429, headers: { "retry-after": "7" } }),
      () => new Response("unavailable", { status: 503 }),
      () =>
        json({
          ok: true,
          team: { id: "T1", name: "Acme", domain: "acme", email_domain: "", icon: {} },
        }),
    ]);

    return Effect.gen(function* () {
      const slack = yield* Slack;

      const fiber = yield* Effect.fork(slack.teamInfo(TOKEN));
      yield* TestClock.adjust("2 minutes");
      const team = yield* Fiber.join(fiber);

      expect(team).toEqual({
        id: "T1",
        name: "Acme",
        domain: "acme",
        emailDomain: Option.none(),
        iconUrl: Option.none(),
      });
      expect(sent).toHaveLength(3);
    }).pipe(Effect.provide(slackLayer()));
  });

  it.effect("looks up another workspace by its team id and the caller's own without one", () => {
    const sent = stubSlackApi([
      () =>
        json({
          ok: true,
          team: {
            id: "TPARTNER",
            name: "Partner Co",
            domain: "partner",
            icon: { image_230: "https://avatars.slack-edge.com/partner-230.png" },
          },
        }),
      () => json({ ok: true, team: { id: "T1", name: "Acme", domain: "acme" } }),
    ]);

    return Effect.gen(function* () {
      const slack = yield* Slack;

      const partner = yield* slack.teamInfo(TOKEN, "TPARTNER");
      const own = yield* slack.teamInfo(TOKEN);

      expect(partner).toMatchObject({
        id: "TPARTNER",
        name: "Partner Co",
        iconUrl: Option.some("https://avatars.slack-edge.com/partner-230.png"),
      });
      expect(own).toMatchObject({ id: "T1", name: "Acme" });
      expect(sent.map(({ params }) => params.get("team"))).toEqual(["TPARTNER", null]);
    }).pipe(Effect.provide(slackLayer()));
  });

  it.effect("searches messages newest first and reads the total and newest match", () => {
    const sent = stubSlackApi([
      () =>
        json({
          ok: true,
          query: "in:#general after:2026-07-01",
          messages: {
            total: 42,
            matches: [{ iid: "m1", ts: "1790000000.000200", text: "Shipped", type: "message" }],
            paging: { count: 1, total: 42, page: 1, pages: 42 },
          },
        }),
      () => json({ ok: true, messages: { total: 0, matches: [] } }),
    ]);

    return Effect.gen(function* () {
      const slack = yield* Slack;

      const search = (query: string) =>
        slack.searchMessages({
          token: TOKEN,
          query,
          count: 1,
          sort: "timestamp",
          sortDir: "desc",
          cursor: Option.none(),
        });
      const active = yield* search("in:#general after:2026-07-01");
      const quiet = yield* search("in:#old after:2026-07-01");

      expect(active).toEqual({
        total: 42,
        newestTs: Option.some("1790000000.000200"),
        matches: [
          {
            ts: "1790000000.000200",
            channelId: Option.none(),
            userId: Option.none(),
            username: Option.none(),
            botId: Option.none(),
            subtype: Option.none(),
          },
        ],
        nextCursor: Option.none(),
      });
      expect(quiet).toEqual({
        total: 0,
        newestTs: Option.none(),
        matches: [],
        nextCursor: Option.none(),
      });
      expect(sent[0]?.url).toBe("https://slack.com/api/search.messages");
      expect(Object.fromEntries(sent[0]?.params ?? [])).toMatchObject({
        query: "in:#general after:2026-07-01",
        count: "1",
        sort: "timestamp",
        sort_dir: "desc",
      });
      expect(sent[0]?.params.has("cursor")).toBe(false);
    }).pipe(Effect.provide(slackLayer()));
  });

  it.effect("pages a workspace search by cursor and keeps each match's author", () => {
    const sent = stubSlackApi([
      () =>
        json({
          ok: true,
          messages: {
            total: 3,
            matches: [
              {
                ts: "1790000300.000100",
                type: "message",
                user: "",
                username: "GitHub Actions",
                bot_id: "B_ACTIONS",
                subtype: "bot_message",
                channel: { id: "C_DEPLOYS", name: "deploys" },
              },
              {
                ts: "1790000200.000100",
                type: "message",
                user: "U_ADA",
                username: "ada",
                channel: { id: "C_INCIDENTS", name: "incidents" },
              },
            ],
            pagination: { page: 1, per_page: 2, total_count: 3 },
          },
          response_metadata: { next_cursor: "cursor-2" },
        }),
      () =>
        json({
          ok: true,
          messages: {
            total: 3,
            matches: [{ ts: "1790000100.000100", user: "U_GRACE", channel: { id: "" } }],
            pagination: { next_cursor: "" },
          },
          response_metadata: { next_cursor: "" },
        }),
      () =>
        json({
          ok: true,
          messages: { total: 3, matches: [], pagination: { next_cursor: "cursor-3" } },
        }),
    ]);

    return Effect.gen(function* () {
      const slack = yield* Slack;

      const page = (cursor: string) =>
        slack.searchMessages({
          token: TOKEN,
          query: "after:2026-07-01",
          count: 2,
          sort: "timestamp",
          sortDir: "desc",
          cursor: Option.some(cursor),
        });
      const first = yield* page("*");
      const last = yield* page("cursor-2");
      const nested = yield* page("cursor-3");

      expect(first.total).toBe(3);
      expect(first.newestTs).toEqual(Option.some("1790000300.000100"));
      expect(first.nextCursor).toEqual(Option.some("cursor-2"));
      expect(first.matches).toEqual([
        {
          ts: "1790000300.000100",
          channelId: Option.some("C_DEPLOYS"),
          userId: Option.none(),
          username: Option.some("GitHub Actions"),
          botId: Option.some("B_ACTIONS"),
          subtype: Option.some("bot_message"),
        },
        {
          ts: "1790000200.000100",
          channelId: Option.some("C_INCIDENTS"),
          userId: Option.some("U_ADA"),
          username: Option.some("ada"),
          botId: Option.none(),
          subtype: Option.none(),
        },
      ]);
      expect(last.nextCursor).toEqual(Option.none());
      expect(last.matches).toEqual([
        expect.objectContaining({ userId: Option.some("U_GRACE"), channelId: Option.none() }),
      ]);
      expect(nested.nextCursor).toEqual(Option.some("cursor-3"));
      expect(sent.map(({ params }) => params.get("cursor"))).toEqual(["*", "cursor-2", "cursor-3"]);
      expect(sent[0]?.params.get("query")).toBe("after:2026-07-01");
    }).pipe(Effect.provide(slackLayer()));
  });

  it.effect("surfaces a search rate limit once the read retries run out", () => {
    const limited = () => json({ ok: false }, { status: 429, headers: { "retry-after": "7" } });
    const sent = stubSlackApi([limited, limited, limited, limited, limited]);

    return Effect.gen(function* () {
      const slack = yield* Slack;

      const fiber = yield* Effect.fork(
        Effect.exit(
          slack.searchMessages({
            token: TOKEN,
            query: "in:#general",
            count: 1,
            sort: "timestamp",
            sortDir: "desc",
            cursor: Option.none(),
          }),
        ),
      );
      yield* TestClock.adjust("10 minutes");
      const exit = yield* Fiber.join(fiber);

      expect(exit).toStrictEqual(
        Exit.fail(new SlackRateLimitedError({ operation: "searchMessages", retryAfterMs: 7000 })),
      );
      expect(sent).toHaveLength(5);
    }).pipe(Effect.provide(slackLayer()));
  });

  it.effect("maps a revoked token to a token failure", () => {
    stubSlackApi([() => json({ ok: false, error: "invalid_auth" })]);

    return Effect.gen(function* () {
      const slack = yield* Slack;

      const exit = yield* Effect.exit(slack.listEmoji(TOKEN));

      expect(exit).toStrictEqual(
        Exit.fail(new SlackTokenInvalidError({ operation: "emojiList", code: "invalid_auth" })),
      );
    }).pipe(Effect.provide(slackLayer()));
  });

  it.effect("keeps other platform errors as their code", () => {
    stubSlackApi([() => json({ ok: false, error: "not_in_channel" })]);

    return Effect.gen(function* () {
      const slack = yield* Slack;

      const exit = yield* Effect.exit(slack.listBookmarks({ token: TOKEN, channelId: "C1" }));

      expect(exit).toStrictEqual(
        Exit.fail(
          new SlackApiError({
            operation: "bookmarksList",
            cause: new SlackPlatformCause({ code: "not_in_channel" }),
          }),
        ),
      );
    }).pipe(Effect.provide(slackLayer()));
  });

  it.effect("treats revoking an already dead token as done", () => {
    stubSlackApi([
      () => json({ ok: true, revoked: true }),
      () => json({ ok: false, error: "invalid_auth" }),
    ]);

    return Effect.gen(function* () {
      const slack = yield* Slack;

      yield* slack.revokeToken(TOKEN);
      yield* slack.revokeToken(TOKEN);
    }).pipe(Effect.provide(slackLayer()));
  });

  it.effect("exchanges an OAuth code for a user grant", () => {
    const sent = stubSlackApi([
      () =>
        json({
          ok: true,
          authed_user: {
            id: "U1",
            access_token: "xoxp-granted",
            scope: "channels:read,users:read",
          },
          team: { id: "T1", name: "Acme" },
          is_enterprise_install: false,
        }),
    ]);

    return Effect.gen(function* () {
      const slack = yield* Slack;

      const grant = yield* slack.exchangeCode({
        code: "code-1",
        redirectUri: "https://app.test/cb",
      });

      expect(Redacted.value(grant.accessToken)).toBe("xoxp-granted");
      expect(grant).toMatchObject({
        sourceUserId: "U1",
        scopes: ["channels:read", "users:read"],
        teamId: "T1",
        teamName: "Acme",
        isEnterpriseInstall: false,
        bot: Option.none(),
      });
      expect(sent[0]?.params.get("client_id")).toBe("client-1");
      expect(sent[0]?.params.get("redirect_uri")).toBe("https://app.test/cb");
    }).pipe(Effect.provide(slackLayer()));
  });

  it.effect("keeps the bot token Slack grants beside the user token", () => {
    stubSlackApi([
      () =>
        json({
          ok: true,
          access_token: "xoxb-granted",
          token_type: "bot",
          scope: "chat:write,chat:write.public",
          bot_user_id: "U_BOT",
          app_id: "A1",
          authed_user: {
            id: "U1",
            access_token: "xoxp-granted",
            scope: "channels:read,users:read",
            token_type: "user",
          },
          team: { id: "T1", name: "Acme" },
          enterprise: null,
          is_enterprise_install: false,
        }),
    ]);

    return Effect.gen(function* () {
      const slack = yield* Slack;

      const grant = yield* slack.exchangeCode({
        code: "code-1",
        redirectUri: "https://app.test/cb",
      });
      const bot = Option.getOrThrow(grant.bot);

      expect(Redacted.value(grant.accessToken)).toBe("xoxp-granted");
      expect(grant.scopes).toStrictEqual(["channels:read", "users:read"]);
      expect(Redacted.value(bot.accessToken)).toBe("xoxb-granted");
      expect(bot).toMatchObject({ botUserId: "U_BOT", scopes: [...SLACK_IMPORT_BOT_SCOPES] });
    }).pipe(Effect.provide(slackLayer()));
  });

  it.effect("points the API and the authorize page at an overridden base URL", () => {
    const sent = stubSlackApi([
      () => json({ ok: true, team: { id: "T1", name: "Acme", domain: "acme" } }),
    ]);

    return Effect.gen(function* () {
      const slack = yield* Slack;

      const authorizeUrl = new URL(
        slack.authorizeUrl({ state: "state-1", redirectUri: "https://app.test/cb" }),
      );
      yield* slack.teamInfo(TOKEN);

      expect(authorizeUrl.origin + authorizeUrl.pathname).toBe(
        "https://fake-slack.test/oauth/v2/authorize",
      );
      expect(authorizeUrl.searchParams.get("user_scope")).toBe(
        SLACK_IMPORT_REQUIRED_USER_SCOPES.join(","),
      );
      expect(SLACK_IMPORT_REQUIRED_USER_SCOPES).toContain("files:read");
      expect(SLACK_IMPORT_REQUIRED_USER_SCOPES).toContain("search:read");
      expect(authorizeUrl.searchParams.get("scope")).toBe("chat:write,chat:write.public");
      expect(SLACK_IMPORT_BOT_SCOPES).not.toContain("chat:write.customize");
      expect(authorizeUrl.searchParams.get("state")).toBe("state-1");
      expect(sent[0]?.url).toBe("https://fake-slack.test/api/team.info");
    }).pipe(
      Effect.provide(
        slackLayer(unusedHttpClient, [["SLACK_API_BASE_URL", "https://fake-slack.test/"]]),
      ),
    );
  });
});

describe("Slack private file downloads", () => {
  const download = (
    response: () => Response,
    maxBytes = 1024,
    { url = FILE_URL, config = [] }: DownloadTarget = {},
  ) =>
    Effect.gen(function* () {
      const requests = yield* Ref.make<ReadonlyArray<HttpClientRequest.HttpClientRequest>>([]);

      const result = yield* Effect.gen(function* () {
        const slack = yield* Slack;

        const file = yield* slack.downloadPrivateFile({ token: TOKEN, url, maxBytes });
        const bytes = yield* Stream.runCollect(file.body);

        return { file, bytes: Chunk.toReadonlyArray(bytes) };
      }).pipe(
        Effect.scoped,
        Effect.provide(slackLayer(fileClient(response, requests), config)),
        Effect.exit,
      );

      return { result, requests: yield* Ref.get(requests) };
    });

  it.effect("streams the body with the bearer token", () =>
    Effect.gen(function* () {
      const { result, requests } = yield* download(
        () =>
          new Response(new Uint8Array([1, 2, 3]), {
            headers: { "content-type": "application/pdf", "content-length": "3" },
          }),
      );

      expect(Exit.isSuccess(result)).toBe(true);
      if (Exit.isSuccess(result)) {
        expect(result.value.file.contentType).toBe("application/pdf");
        expect(result.value.file.contentLength).toEqual(Option.some(3));
        expect(result.value.bytes).toEqual([new Uint8Array([1, 2, 3])]);
      }
      expect(requests[0]?.headers.authorization).toBe("Bearer xoxp-test");
    }),
  );

  it.effect.each([
    ["a non-Slack host", "https://169.254.169.254/latest/meta-data"],
    ["plain http to Slack", "http://files.slack.com/files-pri/T1-F1/report.pdf"],
    ["a lookalike host", "https://files.slack.com.evil.test/report.pdf"],
    ["a malformed URL", "not a url"],
  ])("refuses %s before sending a request", ([, url]) =>
    Effect.gen(function* () {
      const { result, requests } = yield* download(() => new Response("secret"), 1024, { url });

      expect(result).toStrictEqual(FORBIDDEN_DOWNLOAD);
      expect(requests).toEqual([]);
    }),
  );

  it.effect("accepts Slack subdomains", () =>
    Effect.gen(function* () {
      const { result } = yield* download(() => new Response("ok"), 1024, {
        url: "https://acme.slack.com/files-pri/T1-F1/report.pdf",
      });

      expect(Exit.isSuccess(result)).toBe(true);
    }),
  );

  it.effect("accepts the configured fake Slack origin and nothing else on it", () =>
    Effect.gen(function* () {
      const config = [["SLACK_API_BASE_URL", "http://127.0.0.1:4555/"]] as const;
      const fake = yield* download(() => new Response("ok"), 1024, {
        url: "http://127.0.0.1:4555/files-pri/T1-F1/report.pdf",
        config,
      });
      const otherPort = yield* download(() => new Response("ok"), 1024, {
        url: "http://127.0.0.1:4556/files-pri/T1-F1/report.pdf",
        config,
      });

      expect(Exit.isSuccess(fake.result)).toBe(true);
      expect(otherPort.result).toStrictEqual(FORBIDDEN_DOWNLOAD);
    }),
  );

  it.effect("reads Retry-After from a rate limited download", () =>
    Effect.gen(function* () {
      const { result } = yield* download(
        () => new Response("slow down", { status: 429, headers: { "retry-after": "12" } }),
      );

      expect(result).toStrictEqual(
        Exit.fail(new SlackRateLimitedError({ operation: "fileDownload", retryAfterMs: 12_000 })),
      );
    }),
  );

  it.effect("falls back to a minute when a rate limit has no Retry-After", () =>
    Effect.gen(function* () {
      const { result } = yield* download(() => new Response("slow down", { status: 429 }));

      expect(result).toStrictEqual(
        Exit.fail(new SlackRateLimitedError({ operation: "fileDownload", retryAfterMs: 60_000 })),
      );
    }),
  );

  it.effect("treats a login page as a revoked token", () =>
    Effect.gen(function* () {
      const { result } = yield* download(
        () =>
          new Response("<html>Sign in</html>", {
            headers: { "content-type": "text/html; charset=utf-8" },
          }),
      );

      expect(result).toStrictEqual(
        Exit.fail(new SlackTokenInvalidError({ operation: "fileDownload", code: "invalid_auth" })),
      );
    }),
  );

  it.effect("treats a rejected token as revoked", () =>
    Effect.gen(function* () {
      const { result } = yield* download(() => new Response("no", { status: 401 }));

      expect(result).toStrictEqual(
        Exit.fail(new SlackTokenInvalidError({ operation: "fileDownload", code: "invalid_auth" })),
      );
    }),
  );

  it.effect("skips a forbidden file without failing the token", () =>
    Effect.gen(function* () {
      const { result } = yield* download(() => new Response("no", { status: 403 }));

      expect(result).toStrictEqual(FORBIDDEN_DOWNLOAD);
    }),
  );

  it.effect("treats a missing file as not found", () =>
    Effect.gen(function* () {
      const { result } = yield* download(() => new Response("missing", { status: 404 }));

      expect(result).toStrictEqual(
        Exit.fail(
          new SlackApiError({
            operation: "fileDownload",
            cause: new SlackPlatformCause({ code: "file_not_found" }),
          }),
        ),
      );
    }),
  );

  it.effect("fails the stream once the body passes the byte cap", () =>
    Effect.gen(function* () {
      const { result } = yield* download(
        () => new Response(new Uint8Array(16), { headers: { "content-type": "image/png" } }),
        8,
      );

      expect(result).toStrictEqual(
        Exit.fail(
          new SlackApiError({
            operation: "fileDownload",
            cause: new SlackRequestCause({ message: "The Slack file is larger than 8 bytes." }),
          }),
        ),
      );
    }),
  );
});

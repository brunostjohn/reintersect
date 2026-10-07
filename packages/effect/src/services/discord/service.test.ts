import type { RESTOptions, ResponseLike } from "@discordjs/rest";
import { describe, expect, it } from "@effect/vitest";
import {
  Chunk,
  ConfigProvider,
  Effect,
  Encoding,
  Exit,
  Fiber,
  Layer,
  Option,
  Stream,
  TestClock,
  Tracer,
} from "effect";
import { DiscordNotConfiguredError, DiscordRequestError } from "#errors/discord";
import { DISCORD_IMPORT_PERMISSIONS, Discord } from "./service";
import { DiscordTransport } from "./transport";

const BASE_CONFIG: ReadonlyArray<readonly [string, string]> = [
  ["DISCORD_IMPORT_CLIENT_ID", "client-1"],
  ["DISCORD_IMPORT_CLIENT_SECRET", "client-secret"],
  ["DISCORD_IMPORT_BOT_TOKEN", "bot-token"],
];

const API = "https://discord.com/api/v10";

const REDIRECT_URI = "https://api.reintersect.test/chat-import/discord/install/callback";

interface SentRequest {
  readonly url: string;
  readonly method: string;
  readonly headers: unknown;
  readonly body: unknown;
}

type Reply = () => ResponseLike | Promise<ResponseLike>;

const reply = (status: number, body?: unknown, headers: Record<string, string> = {}) => {
  const response = new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: body === undefined ? headers : { "content-type": "application/json", ...headers },
  });

  return {
    body: null,
    bodyUsed: false,
    headers: response.headers,
    ok: response.ok,
    status: response.status,
    statusText: response.statusText,
    arrayBuffer: () => response.arrayBuffer(),
    json: () => response.json(),
    text: () => response.text(),
  } satisfies ResponseLike;
};

const json = (body: unknown) => () => reply(200, body);

const stubDiscord = (replies: ReadonlyArray<Reply>) => {
  const sent: Array<SentRequest> = [];
  const queue = [...replies];
  const makeRequest: RESTOptions["makeRequest"] = (url, init) => {
    sent.push({ url, method: init.method ?? "GET", headers: init.headers, body: init.body });
    const next = queue.shift();

    return next === undefined
      ? Promise.reject(new Error("No stubbed Discord response left"))
      : Promise.resolve(next());
  };

  return { sent, makeRequest };
};

const withDiscord =
  (
    { makeRequest }: Pick<ReturnType<typeof stubDiscord>, "makeRequest">,
    config: ReadonlyArray<readonly [string, string]> = BASE_CONFIG,
  ) =>
  <A, E>(effect: Effect.Effect<A, E, Discord>) =>
    effect.pipe(
      Effect.provide(
        Discord.DefaultWithoutDependencies.pipe(
          Layer.provide(Layer.succeed(DiscordTransport, DiscordTransport.make({ makeRequest }))),
        ),
      ),
      Effect.withConfigProvider(ConfigProvider.fromMap(new Map(config))),
    );

const searchParams = (url: string | undefined) => new URL(url ?? "http://missing").searchParams;

const formOf = (request: SentRequest | undefined) =>
  Object.fromEntries(new URLSearchParams(String(request?.body)));

const wireMessage = (id: string) => ({
  id,
  channel_id: "C1",
  type: 0,
  content: `message ${id}`,
  author: { id: "U1", username: "ada", global_name: "Ada", avatar: null },
  timestamp: "2026-09-01T10:00:00.000000+00:00",
});

const wireThread = (id: string, archiveTimestamp: string) => ({
  id,
  type: 11,
  parent_id: "C1",
  name: `thread ${id}`,
  thread_metadata: { archived: true, archive_timestamp: archiveTimestamp, locked: false },
});

const wireMember = (id: string) => ({
  user: { id, username: `user-${id}` },
  roles: [],
  joined_at: "2026-01-01T00:00:00.000000+00:00",
});

const withRecordedSpans = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    const native = yield* Effect.tracer;

    const spans: Array<Tracer.Span> = [];
    const recording = Tracer.make({
      span: (...args) => {
        const span = native.span(...args);
        spans.push(span);
        return span;
      },
      context: (f, fiber) => native.context(f, fiber),
    });
    const result = yield* Effect.withTracer(effect, recording);

    return { result, spans };
  });

describe("Discord", () => {
  it.effect("builds the bot install URL with Administrator and the guild install type", () => {
    const stub = stubDiscord([]);

    return Effect.gen(function* () {
      const discord = yield* Discord;

      const url = new URL(
        yield* discord.installUrl({ state: "state-1", redirectUri: REDIRECT_URI }),
      );

      expect(`${url.origin}${url.pathname}`).toBe("https://discord.com/oauth2/authorize");
      expect(Object.fromEntries(url.searchParams)).toEqual({
        client_id: "client-1",
        scope: "bot identify",
        permissions: DISCORD_IMPORT_PERMISSIONS,
        response_type: "code",
        redirect_uri: REDIRECT_URI,
        state: "state-1",
        integration_type: "0",
      });
      expect(DISCORD_IMPORT_PERMISSIONS).toBe("8");
      expect(stub.sent).toEqual([]);
    }).pipe(withDiscord(stub));
  });

  it.effect("points the install URL and API calls at a configured fake Discord", () => {
    const stub = stubDiscord([json({ id: "G1", name: "Acme" })]);

    return Effect.gen(function* () {
      const discord = yield* Discord;

      const url = yield* discord.installUrl({ state: "state-1", redirectUri: REDIRECT_URI });
      yield* discord.guild("G1");

      expect(url.startsWith("http://127.0.0.1:4010/oauth2/authorize?")).toBe(true);
      expect(stub.sent[0]?.url).toBe("http://127.0.0.1:4010/api/v10/guilds/G1?with_counts=true");
    }).pipe(
      withDiscord(stub, [...BASE_CONFIG, ["DISCORD_API_BASE_URL", "http://127.0.0.1:4010/api/"]]),
    );
  });

  it.effect("fails with DiscordNotConfiguredError when a credential is missing", () => {
    const stub = stubDiscord([]);

    return Effect.gen(function* () {
      const discord = yield* Discord;

      const install = yield* Effect.exit(
        discord.installUrl({ state: "state-1", redirectUri: REDIRECT_URI }),
      );
      const guild = yield* Effect.exit(discord.guild("G1"));

      expect(install).toStrictEqual(
        Exit.fail(new DiscordNotConfiguredError({ credential: "clientId" })),
      );
      expect(guild).toStrictEqual(
        Exit.fail(new DiscordNotConfiguredError({ credential: "botToken" })),
      );
      expect(stub.sent).toEqual([]);
    }).pipe(withDiscord(stub, []));
  });

  it.effect("exchanges the install code, reads the installer and revokes their token", () => {
    const stub = stubDiscord([
      json({
        access_token: "user-token",
        token_type: "Bearer",
        expires_in: 604_800,
        refresh_token: "refresh-token",
        scope: "bot identify",
        guild: { id: "G1", name: "Acme", icon: "icon-hash", owner_id: "U9", roles: [] },
      }),
      json({ id: "U1", username: "ada", global_name: null }),
      () => reply(200, {}),
    ]);

    return Effect.gen(function* () {
      const discord = yield* Discord;

      const { result, spans } = yield* withRecordedSpans(
        discord.exchangeInstallCode({ code: "install-code", redirectUri: REDIRECT_URI }),
      );

      expect(result).toEqual({
        guild: {
          id: "G1",
          name: "Acme",
          icon: Option.some("icon-hash"),
          ownerId: Option.some("U9"),
        },
        installerUserId: "U1",
      });
      expect(stub.sent.map(({ method, url }) => `${method} ${url}`)).toEqual([
        `POST ${API}/oauth2/token`,
        `GET ${API}/users/@me`,
        `POST ${API}/oauth2/token/revoke`,
      ]);
      expect(formOf(stub.sent[0])).toEqual({
        grant_type: "authorization_code",
        code: "install-code",
        redirect_uri: REDIRECT_URI,
      });
      expect(stub.sent[0]?.headers).toMatchObject({
        Authorization: `Basic ${Encoding.encodeBase64("client-1:client-secret")}`,
        "Content-Type": "application/x-www-form-urlencoded",
      });
      expect(stub.sent[1]?.headers).toMatchObject({ Authorization: "Bearer user-token" });
      expect(formOf(stub.sent[2])).toEqual({
        token: "user-token",
        token_type_hint: "access_token",
      });

      const exchangeSpan = spans.find(({ name }) => name === "discord.exchangeInstallCode");
      const annotated = JSON.stringify(spans.flatMap((span) => [...span.attributes.values()]));

      expect(exchangeSpan?.attributes.get("discord.guild_id")).toBe("G1");
      expect(annotated).not.toContain("install-code");
      expect(annotated).not.toContain("user-token");
      expect(annotated).not.toContain("client-secret");
      expect(annotated).not.toContain("bot-token");
    }).pipe(withDiscord(stub));
  });

  it.effect("revokes the install token even when the installer lookup fails", () => {
    const stub = stubDiscord([
      json({ access_token: "user-token", guild: { id: "G1", name: "Acme" } }),
      () => reply(401, { message: "401: Unauthorized", code: 0 }),
      () => reply(200, {}),
    ]);

    return Effect.gen(function* () {
      const discord = yield* Discord;

      const exit = yield* Effect.exit(
        discord.exchangeInstallCode({ code: "install-code", redirectUri: REDIRECT_URI }),
      );

      expect(exit).toStrictEqual(
        Exit.fail(
          new DiscordRequestError({
            operation: "currentUser",
            reason: "unauthorized",
            status: 401,
            code: 0,
          }),
        ),
      );
      expect(stub.sent.map(({ url }) => url)).toEqual([
        `${API}/oauth2/token`,
        `${API}/users/@me`,
        `${API}/oauth2/token/revoke`,
      ]);
    }).pipe(withDiscord(stub));
  });

  it.effect.each([
    {
      case: "an invalid token",
      response: () => reply(401, { message: "401: Unauthorized", code: 0 }),
      reason: "unauthorized",
      status: 401,
      code: 0,
    },
    {
      case: "Missing Access",
      response: () => reply(403, { message: "Missing Access", code: 50_001 }),
      reason: "forbidden",
      status: 403,
      code: 50_001,
    },
    {
      case: "Missing Permissions",
      response: () => reply(403, { message: "Missing Permissions", code: 50_013 }),
      reason: "forbidden",
      status: 403,
      code: 50_013,
    },
    {
      case: "Unknown Guild",
      response: () => reply(404, { message: "Unknown Guild", code: 10_004 }),
      reason: "notFound",
      status: 404,
      code: 10_004,
    },
    {
      case: "Unknown Message outside a 404",
      response: () => reply(400, { message: "Unknown Message", code: 10_008 }),
      reason: "notFound",
      status: 400,
      code: 10_008,
    },
    {
      case: "an invalid form body",
      response: () => reply(400, { message: "Invalid Form Body", code: 50_035 }),
      reason: "invalidRequest",
      status: 400,
      code: 50_035,
    },
    {
      case: "an OAuth error",
      response: () => reply(400, { error: "invalid_grant" }),
      reason: "invalidRequest",
      status: 400,
      code: null,
    },
    {
      case: "a rate limit longer than the wait budget",
      response: () =>
        reply(
          429,
          { message: "You are being rate limited.", retry_after: 120, global: false },
          {
            "retry-after": "120",
          },
        ),
      reason: "rateLimited",
      status: 429,
      code: null,
    },
    {
      case: "a server error",
      response: () => reply(502),
      reason: "unavailable",
      status: 502,
      code: null,
    },
    {
      case: "a network failure",
      response: () => Promise.reject(new TypeError("fetch failed")),
      reason: "unavailable",
      status: null,
      code: null,
    },
  ] as const)(
    "maps $case to a $reason request error in one attempt",
    ({ response, reason, status, code }) => {
      const stub = stubDiscord([response]);

      return Effect.gen(function* () {
        const discord = yield* Discord;

        const error = yield* discord.leaveGuild("G1").pipe(Effect.flip);

        expect(error).toBeInstanceOf(DiscordRequestError);
        expect(error).toMatchObject({ operation: "leaveGuild", reason, status, code });
        expect(stub.sent).toHaveLength(1);
      }).pipe(withDiscord(stub));
    },
  );

  it.effect("retries an unavailable read with the bot token before it succeeds", () => {
    const stub = stubDiscord([
      () => reply(502),
      () => Promise.reject(new TypeError("fetch failed")),
      json({
        id: "G1",
        name: "Acme",
        icon: null,
        owner_id: "U9",
        system_channel_id: "C1",
        approximate_member_count: 42,
        roles: [{ id: "G1", name: "@everyone", permissions: "1024", position: 0, managed: false }],
        emojis: [{ id: "E1", name: "party", animated: true }],
        features: ["COMMUNITY"],
      }),
    ]);

    return Effect.gen(function* () {
      const discord = yield* Discord;

      const fiber = yield* Effect.fork(discord.guild("G1"));
      yield* TestClock.adjust("1 minute");
      const guild = yield* Fiber.join(fiber);

      expect(guild).toEqual({
        id: "G1",
        name: "Acme",
        icon: Option.none(),
        ownerId: Option.some("U9"),
        systemChannelId: Option.some("C1"),
        rulesChannelId: Option.none(),
        description: Option.none(),
        vanityUrlCode: Option.none(),
        approximateMemberCount: Option.some(42),
        roles: [{ id: "G1", name: "@everyone", permissions: "1024", position: 0, managed: false }],
        emojis: [{ id: "E1", name: Option.some("party"), animated: true, available: true }],
      });
      expect(stub.sent).toHaveLength(3);
      expect(stub.sent[2]?.url).toBe(`${API}/guilds/G1?with_counts=true`);
      expect(stub.sent[2]?.headers).toMatchObject({ Authorization: "Bot bot-token" });
    }).pipe(withDiscord(stub));
  });

  it.effect("pages messages newest to oldest until an empty page", () => {
    const stub = stubDiscord([
      json([wireMessage("M5"), wireMessage("M4")]),
      json([wireMessage("M3")]),
      json([]),
    ]);

    return Effect.gen(function* () {
      const discord = yield* Discord;

      const messages = yield* Stream.runCollect(
        discord.messages({ channelId: "C1", before: "M6" }),
      );

      expect(Chunk.toReadonlyArray(messages).map(({ id }) => id)).toEqual(["M5", "M4", "M3"]);
      expect(stub.sent.map(({ url }) => Object.fromEntries(searchParams(url)))).toEqual([
        { limit: "100", before: "M6" },
        { limit: "100", before: "M4" },
        { limit: "100", before: "M3" },
      ]);
      expect(stub.sent[0]?.url.startsWith(`${API}/channels/C1/messages?`)).toBe(true);
    }).pipe(withDiscord(stub));
  });

  it.effect("decodes a message leniently", () => {
    const stub = stubDiscord([
      json({
        ...wireMessage("M1"),
        type: 19,
        edited_timestamp: null,
        webhook_id: null,
        pinned: true,
        mention_everyone: false,
        mentions: [{ id: "U2", username: "grace", global_name: null }],
        mention_roles: ["R1"],
        attachments: [
          {
            id: "A1",
            filename: "plan.png",
            size: 2048,
            url: "https://cdn.discordapp.com/attachments/C1/A1/plan.png?ex=1",
            proxy_url: "https://media.discordapp.net/attachments/C1/A1/plan.png?ex=1",
            content_type: "image/png",
            width: 640,
            height: 480,
            placeholder: "abc",
          },
        ],
        embeds: [{ title: "Link", fields: [{ name: "Owner", value: "Ada", inline: true }] }],
        reactions: [
          {
            emoji: { id: null, name: "👍" },
            count: 3,
            count_details: { burst: 1, normal: 2 },
            me: false,
          },
        ],
        message_reference: { type: 0, message_id: "M0", channel_id: "C1", guild_id: "G1" },
        referenced_message: wireMessage("M0"),
        message_snapshots: [
          { message: { content: "forwarded", timestamp: "2026-08-01T00:00:00Z" } },
        ],
        thread: { id: "T1", name: "Follow-up", type: 11 },
        sticker_items: [{ id: "S1", name: "wave", format_type: 1 }],
        poll: {
          question: { text: "Ship it?" },
          answers: [{ answer_id: 1, poll_media: { text: "Yes" } }],
        },
        interaction_metadata: { id: "I1", type: 2 },
        components: [{ type: 1, components: [] }],
      }),
    ]);

    return Effect.gen(function* () {
      const discord = yield* Discord;

      const message = yield* discord.message({ channelId: "C1", messageId: "M1" });

      expect(stub.sent[0]?.url).toBe(`${API}/channels/C1/messages/M1`);
      expect(message).toMatchObject({
        id: "M1",
        channelId: "C1",
        type: 19,
        content: "message M1",
        author: {
          id: "U1",
          username: "ada",
          globalName: Option.some("Ada"),
          avatar: Option.none(),
          bot: false,
          system: false,
        },
        webhookId: Option.none(),
        editedTimestamp: Option.none(),
        pinned: true,
        mentionRoles: ["R1"],
        attachments: [
          {
            id: "A1",
            filename: "plan.png",
            title: Option.none(),
            description: Option.none(),
            contentType: Option.some("image/png"),
            size: 2048,
            url: "https://cdn.discordapp.com/attachments/C1/A1/plan.png?ex=1",
            proxyUrl: Option.some("https://media.discordapp.net/attachments/C1/A1/plan.png?ex=1"),
            width: Option.some(640),
            height: Option.some(480),
            flags: 0,
          },
        ],
        reactions: [
          {
            emoji: { id: Option.none(), name: Option.some("👍"), animated: false },
            count: 3,
            me: false,
            countDetails: Option.some({ burst: 1, normal: 2 }),
          },
        ],
        messageReference: Option.some({
          type: 0,
          messageId: Option.some("M0"),
          channelId: Option.some("C1"),
          guildId: Option.some("G1"),
        }),
        referencedMessage: Option.some({ id: "M0" }),
        thread: Option.some({ id: "T1", name: Option.some("Follow-up") }),
        stickerItems: [{ id: "S1", name: "wave" }],
        interactionMetadata: Option.some({}),
      });
      expect(message.embeds[0]?.fields).toEqual([{ name: "Owner", value: "Ada" }]);
      expect(message.messageSnapshots[0]?.message.content).toBe("forwarded");
      expect(Option.map(message.poll, ({ answers }) => answers[0]?.pollMedia.text)).toEqual(
        Option.some(Option.some("Yes")),
      );
    }).pipe(withDiscord(stub));
  });

  it.effect("pages archived threads by the last archive timestamp while more remain", () => {
    const stub = stubDiscord([
      json({
        threads: [
          wireThread("T3", "2026-09-03T00:00:00.000000+00:00"),
          wireThread("T2", "2026-09-02T00:00:00.000000+00:00"),
        ],
        members: [],
        has_more: true,
      }),
      json({
        threads: [wireThread("T1", "2026-09-01T00:00:00.000000+00:00")],
        members: [],
        has_more: false,
      }),
    ]);

    return Effect.gen(function* () {
      const discord = yield* Discord;

      const threads = yield* Stream.runCollect(
        discord.archivedThreads({ channelId: "C1", visibility: "private" }),
      );

      expect(Chunk.toReadonlyArray(threads).map(({ id }) => id)).toEqual(["T3", "T2", "T1"]);
      expect(stub.sent.map(({ url }) => url.split("?")[0])).toEqual([
        `${API}/channels/C1/threads/archived/private`,
        `${API}/channels/C1/threads/archived/private`,
      ]);
      expect(searchParams(stub.sent[0]?.url).get("before")).toBeNull();
      expect(searchParams(stub.sent[1]?.url).get("before")).toBe(
        "2026-09-02T00:00:00.000000+00:00",
      );
    }).pipe(withDiscord(stub));
  });

  it.effect("pages members by the last user id until a short page", () => {
    const fullPage = Array.from({ length: 1000 }, (_, index) => wireMember(`${index + 1}`));
    const stub = stubDiscord([json(fullPage), json([wireMember("1001"), wireMember("1002")])]);

    return Effect.gen(function* () {
      const discord = yield* Discord;

      const members = Chunk.toReadonlyArray(yield* Stream.runCollect(discord.members("G1")));

      expect(members).toHaveLength(1002);
      expect(members[1001]?.user.id).toBe("1002");
      expect(stub.sent.map(({ url }) => Object.fromEntries(searchParams(url)))).toEqual([
        { limit: "1000" },
        { limit: "1000", after: "1000" },
      ]);
    }).pipe(withDiscord(stub));
  });

  it.effect("posts an announcement with a link button and leaves the guild once", () => {
    const stub = stubDiscord([
      json({ id: "M9", channel_id: "C1", content: "We moved" }),
      () => reply(204),
    ]);

    return Effect.gen(function* () {
      const discord = yield* Discord;

      const created = yield* discord.createMessage({
        channelId: "C1",
        content: "We moved",
        components: [{ label: "Join", url: "https://app.reintersect.test/auth/join/token" }],
      });
      yield* discord.leaveGuild("G1");

      expect(created).toEqual({ id: "M9", channelId: "C1" });
      expect(stub.sent.map(({ method, url }) => `${method} ${url}`)).toEqual([
        `POST ${API}/channels/C1/messages`,
        `DELETE ${API}/users/@me/guilds/G1`,
      ]);
      expect(JSON.parse(String(stub.sent[0]?.body))).toEqual({
        content: "We moved",
        components: [
          {
            type: 1,
            components: [
              {
                type: 2,
                style: 5,
                label: "Join",
                url: "https://app.reintersect.test/auth/join/token",
              },
            ],
          },
        ],
      });
    }).pipe(withDiscord(stub));
  });
});

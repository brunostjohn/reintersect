import { HttpApiBuilder, HttpServer, HttpServerRequest } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "@reintersect/background-jobs/test";
import { PrismaService } from "@reintersect/database";
import {
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database/seedIds";
import { AnalyticsTestLayer, PosthogTest } from "@reintersect/effect/test";
import { appUrl } from "@reintersect/effect/utils";
import { Effect, Layer, Option } from "effect";
import {
  putDiscordInstallState,
  takeDiscordInstallHandoff,
} from "#chatImport/discord/installSession";
import {
  DISCORD_TEST_API,
  exchangeReplies,
  memoryRedisLayer,
  pglitePrismaLayer,
  seedDiscordImport,
  stubDiscord,
} from "#chatImport/discord/testing";
import { DiscordInstallCallbackApiLive } from "#routes/discordInstallCallback";

const harness = (replies: Parameters<typeof stubDiscord>[0] = []) => {
  const discord = stubDiscord(replies);

  const layer = DiscordInstallCallbackApiLive.pipe(
    Layer.provideMerge(HttpApiBuilder.Router.Live),
    Layer.provideMerge(
      Layer.mergeAll(
        memoryRedisLayer(),
        discord.layer,
        pglitePrismaLayer(),
        BackgroundJobsTestLayer,
      ),
    ),
    Layer.provideMerge(AnalyticsTestLayer),
    Layer.provideMerge(HttpServer.layerContext),
  );

  return { sent: discord.sent, layer };
};

const stateFor = (importId: string, reconnect = false) =>
  putDiscordInstallState({
    importId,
    memberId: AUSTIN_MEMBER_ID,
    orgId: REINTERSECT_ORG_ID,
    userId: AUSTIN_USER_ID,
    returnTo: new URL("/onboarding/discord?step=connect", appUrl).toString(),
    reconnect,
  });

const callback = Effect.fn("discordInstallCallback.test.request")(function* (query: string) {
  const router = yield* HttpApiBuilder.Router.router;

  const response = yield* router.pipe(
    Effect.provideService(
      HttpServerRequest.HttpServerRequest,
      HttpServerRequest.fromWeb(
        new Request(`http://localhost/chat-import/discord/install/callback?${query}`),
      ),
    ),
    Effect.scoped,
  );

  return { status: response.status, location: new URL(response.headers.location ?? "") };
});

const failures = Effect.flatMap(PosthogTest, (posthog) => posthog.getCapturedEvents).pipe(
  Effect.map((events) => events.filter(({ event }) => event === "import_failed")),
);

const requestsOf = (sent: ReturnType<typeof harness>["sent"]) =>
  sent.map(({ method, url }) => `${method} ${url}`);

describe("GET /chat-import/discord/install/callback", () => {
  it.effect("connects the server, queues the snapshot and hands off through a nonce", () => {
    const { sent, layer } = harness(exchangeReplies());

    return Effect.gen(function* () {
      const db = yield* PrismaService;
      const jobs = yield* BackgroundJobsTest;

      const chatImport = yield* seedDiscordImport();
      const state = yield* stateFor(chatImport.id);

      const { status, location } = yield* callback(
        `code=abc&state=${state}&guild_id=G1&permissions=8`,
      );

      expect(status).toBe(302);
      expect(location.pathname).toBe("/onboarding/discord");
      expect(location.searchParams.get("step")).toBe("connect");
      expect(requestsOf(sent)).toStrictEqual([
        `POST ${DISCORD_TEST_API}/oauth2/token`,
        `GET ${DISCORD_TEST_API}/users/@me`,
        `POST ${DISCORD_TEST_API}/oauth2/token/revoke`,
      ]);

      const connected = yield* db.chatImport.findUniqueOrThrow({
        where: { id: chatImport.id },
        include: { private: true },
      });

      expect(connected).toMatchObject({
        source: "oauth",
        wizardStep: "connect",
        snapshotStatus: "queued",
        sourceWorkspaceId: "G1",
        sourceWorkspaceName: "Acme",
        sourceWorkspaceIconUrl: expect.stringContaining("/icons/G1/icon-hash"),
        private: { sourceUserId: "U1" },
      });
      expect(connected.connectedAt).toBeInstanceOf(Date);
      expect(yield* jobs.getScheduledJobs).toMatchObject([
        { jobId: "chat-import-discord-snapshot", payload: { importId: chatImport.id } },
      ]);
      expect(
        yield* takeDiscordInstallHandoff(location.searchParams.get("discordHandoff") ?? ""),
      ).toStrictEqual(
        Option.some({
          importId: chatImport.id,
          memberId: AUSTIN_MEMBER_ID,
          orgId: REINTERSECT_ORG_ID,
        }),
      );

      const replay = yield* callback(`code=abc&state=${state}&permissions=8`);

      expect(replay.location.searchParams.get("chatImport")).toBe("expired");
      expect(sent).toHaveLength(3);
    }).pipe(Effect.provide(layer));
  });

  it.effect("returns a denied admin to the wizard and records the refusal", () => {
    const { sent, layer } = harness();

    return Effect.gen(function* () {
      const chatImport = yield* seedDiscordImport();
      const state = yield* stateFor(chatImport.id);

      const { location } = yield* callback(`error=access_denied&state=${state}`);

      expect(location.searchParams.get("chatImport")).toBe("denied");
      expect(sent).toStrictEqual([]);
      expect((yield* failures).map(({ properties }) => properties)).toMatchObject([
        {
          import_id: chatImport.id,
          provider: "discord",
          stage: "oauth",
          reason: "access_denied",
        },
      ]);
    }).pipe(Effect.provide(layer));
  });

  it.effect("fails the import and leaves a server the bot joined without Administrator", () => {
    const { sent, layer } = harness([
      ...exchangeReplies(),
      () => new Response(null, { status: 204 }),
    ]);

    return Effect.gen(function* () {
      const db = yield* PrismaService;
      const jobs = yield* BackgroundJobsTest;

      const chatImport = yield* seedDiscordImport();
      const state = yield* stateFor(chatImport.id);

      const { location } = yield* callback(`code=abc&state=${state}&permissions=3072`);

      expect(location.searchParams.get("chatImport")).toBe("missing_permissions");
      expect(location.searchParams.has("discordHandoff")).toBe(false);
      expect(requestsOf(sent)).toStrictEqual([
        `POST ${DISCORD_TEST_API}/oauth2/token`,
        `GET ${DISCORD_TEST_API}/users/@me`,
        `POST ${DISCORD_TEST_API}/oauth2/token/revoke`,
        `DELETE ${DISCORD_TEST_API}/users/@me/guilds/G1`,
      ]);

      const refused = yield* db.chatImport.findUniqueOrThrow({
        where: { id: chatImport.id },
        include: { private: true },
      });

      expect(refused).toMatchObject({
        status: "failed",
        failedStage: "oauth",
        failureCode: "missingPermissions",
        activeOrganizationId: REINTERSECT_ORG_ID,
        sourceWorkspaceId: "G1",
        sourceWorkspaceName: "Acme",
        connectedAt: null,
        private: { sourceUserId: "U1" },
      });
      expect(refused.botLeftAt).toBeInstanceOf(Date);
      expect(yield* jobs.getScheduledJobs).toStrictEqual([]);
      expect((yield* failures)[0]?.properties).toMatchObject({ reason: "missing_permissions" });
    }).pipe(Effect.provide(layer));
  });

  it.effect("keeps the failed stage when a reconnect still lacks Administrator", () => {
    const { layer } = harness([...exchangeReplies(), () => new Response(null, { status: 204 })]);

    return Effect.gen(function* () {
      const db = yield* PrismaService;

      const chatImport = yield* seedDiscordImport({
        status: "failed",
        wizardStep: "export",
        failedStage: "messages",
        failureCode: "botRemoved",
        sourceWorkspaceId: "G1",
        connectedAt: new Date("2026-10-01T00:00:00.000Z"),
      });
      const state = yield* stateFor(chatImport.id, true);

      const { location } = yield* callback(`code=abc&state=${state}&permissions=0`);

      expect(location.searchParams.get("chatImport")).toBe("missing_permissions");
      expect(
        yield* db.chatImport.findUniqueOrThrow({ where: { id: chatImport.id } }),
      ).toMatchObject({
        status: "failed",
        failedStage: "messages",
        failureCode: "missingPermissions",
        connectedAt: new Date("2026-10-01T00:00:00.000Z"),
      });
    }).pipe(Effect.provide(layer));
  });

  it.effect("picks the import back up once the bot comes back with Administrator", () => {
    const { layer } = harness(exchangeReplies());

    return Effect.gen(function* () {
      const db = yield* PrismaService;
      const jobs = yield* BackgroundJobsTest;

      const chatImport = yield* seedDiscordImport({
        status: "failed",
        failedStage: "oauth",
        failureCode: "missingPermissions",
        sourceWorkspaceId: "G1",
        botLeftAt: new Date("2026-10-01T00:00:00.000Z"),
      });
      const state = yield* stateFor(chatImport.id, true);

      const { location } = yield* callback(`code=abc&state=${state}&permissions=8`);

      expect(location.searchParams.has("discordHandoff")).toBe(true);

      const resumed = yield* db.chatImport.findUniqueOrThrow({ where: { id: chatImport.id } });

      expect(resumed).toMatchObject({
        status: "active",
        failedStage: null,
        failureCode: null,
        snapshotStatus: "queued",
        botLeftAt: null,
      });
      expect(resumed.connectedAt).toBeInstanceOf(Date);
      expect(yield* jobs.getScheduledJobs).toMatchObject([
        { jobId: "chat-import-discord-snapshot", payload: { importId: chatImport.id } },
      ]);
    }).pipe(Effect.provide(layer));
  });

  it.effect("keeps the bot in a server another workspace is already importing", () => {
    const { sent, layer } = harness(exchangeReplies());

    return Effect.gen(function* () {
      const chatImport = yield* seedDiscordImport();

      yield* seedDiscordImport({
        organizationId: SANDBOX_ORG_ID,
        activeOrganizationId: SANDBOX_ORG_ID,
        createdByMemberId: null,
        sourceWorkspaceId: "G1",
      });

      const state = yield* stateFor(chatImport.id);
      const { location } = yield* callback(`code=abc&state=${state}&permissions=8`);

      expect(location.searchParams.get("chatImport")).toBe("failed");
      expect(requestsOf(sent)).not.toContain(`DELETE ${DISCORD_TEST_API}/users/@me/guilds/G1`);
      expect((yield* failures)[0]?.properties).toMatchObject({ reason: "workspace_mismatch" });
    }).pipe(Effect.provide(layer));
  });

  it.effect("leaves a different server than the one this import already reads", () => {
    const { sent, layer } = harness([
      ...exchangeReplies(),
      () => new Response(null, { status: 204 }),
    ]);

    return Effect.gen(function* () {
      const chatImport = yield* seedDiscordImport({ sourceWorkspaceId: "G2" });
      const state = yield* stateFor(chatImport.id);

      const { location } = yield* callback(`code=abc&state=${state}&permissions=8`);

      expect(location.searchParams.get("chatImport")).toBe("failed");
      expect(requestsOf(sent)).toContain(`DELETE ${DISCORD_TEST_API}/users/@me/guilds/G1`);
    }).pipe(Effect.provide(layer));
  });

  it.effect("brings a failed import back to life when the bot is added again", () => {
    const { layer } = harness(exchangeReplies());

    return Effect.gen(function* () {
      const db = yield* PrismaService;
      const jobs = yield* BackgroundJobsTest;

      const chatImport = yield* seedDiscordImport({
        status: "failed",
        wizardStep: "export",
        failedStage: "messages",
        failureCode: "botRemoved",
        sourceWorkspaceId: "G1",
      });
      const state = yield* stateFor(chatImport.id, true);

      const { location } = yield* callback(`code=abc&state=${state}&permissions=8`);

      expect(location.searchParams.has("discordHandoff")).toBe(true);
      expect(
        yield* db.chatImport.findUniqueOrThrow({ where: { id: chatImport.id } }),
      ).toMatchObject({
        status: "active",
        failedStage: null,
        failureCode: null,
        messagesStatus: "running",
        botLeftAt: null,
      });
      expect(yield* jobs.getScheduledJobs).toMatchObject([
        {
          jobId: "chat-import-discord-history",
          payload: { importId: chatImport.id, restartKey: expect.stringMatching(/^retry-/) },
        },
      ]);
    }).pipe(Effect.provide(layer));
  });

  it.effect("sends an unknown state to the default landing without touching Discord", () => {
    const { sent, layer } = harness();

    return Effect.gen(function* () {
      const { status, location } = yield* callback("code=abc&state=forged&permissions=8");

      expect(status).toBe(302);
      expect(location.pathname).toBe("/onboarding/discord");
      expect(location.searchParams.get("chatImport")).toBe("expired");
      expect(sent).toStrictEqual([]);
      expect(yield* failures).toStrictEqual([]);
    }).pipe(Effect.provide(layer));
  });
});

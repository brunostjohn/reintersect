import { describe, expect, it } from "@effect/vitest";
import { BackgroundJobsTestLayer } from "@reintersect/background-jobs/test";
import { PrismaService } from "@reintersect/database";
import {
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  FABIA_MEMBER_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/database/seedIds";
import { ChatImportStateError } from "@reintersect/effect/errors";
import { AnalyticsTestLayer, PosthogTest } from "@reintersect/effect/test";
import { appUrl } from "@reintersect/effect/utils";
import { Effect, Exit, Layer, Option } from "effect";
import { CurrentPaid } from "#middleware/paid/definition";
import { DiscordInstallHandoffInvalidError } from "./errors";
import {
  beginDiscordImport,
  completeDiscordInstall,
  DISCORD_INSTALL_REDIRECT_URI,
  reconnectDiscordImport,
} from "./install";
import { putDiscordInstallHandoff, takeDiscordInstallState } from "./installSession";
import {
  discordAdmin,
  memoryRedisLayer,
  pglitePrismaLayer,
  seedDiscordImport,
  stubDiscord,
} from "./testing";

const testLayer = () =>
  Layer.mergeAll(
    pglitePrismaLayer(),
    AnalyticsTestLayer,
    BackgroundJobsTestLayer,
    memoryRedisLayer(),
    stubDiscord([]).layer,
  );

const asAdmin = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  effect.pipe(Effect.provideService(CurrentPaid, discordAdmin), Effect.provide(testLayer()));

const installUrlOf = (url: Option.Option<string>) =>
  new URL(Option.getOrElse(url, () => "http://missing.test"));

describe("beginDiscordImport", () => {
  it.effect("starts a Discord import at the connect step and returns the bot install URL", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      const begun = yield* beginDiscordImport({ source: "oauth", returnTo: "/onboarding/discord" });
      const url = installUrlOf(begun.installUrl);

      expect(
        yield* db.chatImport.findUniqueOrThrow({ where: { id: begun.importId } }),
      ).toMatchObject({
        provider: "discord",
        source: "oauth",
        status: "active",
        wizardStep: "connect",
        activeOrganizationId: REINTERSECT_ORG_ID,
      });
      expect(url.pathname).toBe("/oauth2/authorize");
      expect(url.searchParams.get("permissions")).toBe("8");
      expect(url.searchParams.get("redirect_uri")).toBe(DISCORD_INSTALL_REDIRECT_URI);
      expect(DISCORD_INSTALL_REDIRECT_URI).toMatch(/\/chat-import\/discord\/install\/callback$/);
      expect(yield* takeDiscordInstallState(url.searchParams.get("state") ?? "")).toStrictEqual(
        Option.some({
          importId: begun.importId,
          memberId: AUSTIN_MEMBER_ID,
          orgId: REINTERSECT_ORG_ID,
          userId: AUSTIN_USER_ID,
          returnTo: new URL("/onboarding/discord", appUrl).toString(),
          reconnect: false,
        }),
      );

      const started = (yield* posthog.getCapturedEvents).filter(
        ({ event }) => event === "import_started",
      );

      expect(started.map(({ properties }) => properties)).toMatchObject([
        { import_id: begun.importId, provider: "discord", source: "oauth" },
      ]);
    }).pipe(asAdmin),
  );

  it.effect("switches a Slack import that is still connecting over to Discord", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const slack = yield* seedDiscordImport({ provider: "slack", source: "export" });

      const begun = yield* beginDiscordImport({ source: "oauth" });

      expect(begun.importId).toBe(slack.id);
      expect(yield* db.chatImport.findUniqueOrThrow({ where: { id: slack.id } })).toMatchObject({
        provider: "discord",
        source: "oauth",
      });
    }).pipe(asAdmin),
  );

  it.effect("returns no install URL for an archive import", () =>
    Effect.gen(function* () {
      const begun = yield* beginDiscordImport({ source: "export" });

      expect(begun.installUrl).toStrictEqual(Option.none());
    }).pipe(asAdmin),
  );

  it.effect("refuses a bot install once the import has moved past connect", () =>
    Effect.gen(function* () {
      yield* seedDiscordImport({ wizardStep: "people" });

      const exit = yield* Effect.exit(beginDiscordImport({ source: "oauth" }));

      expect(exit).toStrictEqual(Exit.fail(new ChatImportStateError({ expected: "connect" })));
    }).pipe(asAdmin),
  );
});

describe("reconnectDiscordImport", () => {
  it.effect("asks Discord to add the bot back to the same server after it was removed", () =>
    Effect.gen(function* () {
      const failed = yield* seedDiscordImport({
        status: "failed",
        failedStage: "messages",
        failureCode: "botRemoved",
        sourceWorkspaceId: "G1",
      });

      const { installUrl } = yield* reconnectDiscordImport({ importId: failed.id });
      const url = new URL(installUrl);

      expect(url.searchParams.get("guild_id")).toBe("G1");
      expect(url.searchParams.get("disable_guild_select")).toBe("true");
      expect(
        Option.map(
          yield* takeDiscordInstallState(url.searchParams.get("state") ?? ""),
          (state) => ({
            importId: state.importId,
            reconnect: state.reconnect,
          }),
        ),
      ).toStrictEqual(Option.some({ importId: failed.id, reconnect: true }));
    }).pipe(asAdmin),
  );

  it.effect("refuses an import that failed for a reason a new install cannot fix", () =>
    Effect.gen(function* () {
      const failed = yield* seedDiscordImport({
        status: "failed",
        failedStage: "proposal",
        failureCode: "internal",
        sourceWorkspaceId: "G1",
      });

      const exit = yield* Effect.exit(reconnectDiscordImport({ importId: failed.id }));

      expect(exit).toStrictEqual(Exit.fail(new ChatImportStateError({ expected: "reconnect" })));
    }).pipe(asAdmin),
  );
});

describe("completeDiscordInstall", () => {
  it.effect("accepts the handoff once for the admin who started the install", () =>
    Effect.gen(function* () {
      const chatImport = yield* seedDiscordImport();
      const handoff = yield* putDiscordInstallHandoff({
        importId: chatImport.id,
        memberId: AUSTIN_MEMBER_ID,
        orgId: REINTERSECT_ORG_ID,
      });

      expect(yield* completeDiscordInstall(handoff)).toStrictEqual({ importId: chatImport.id });
      expect(yield* Effect.exit(completeDiscordInstall(handoff))).toStrictEqual(
        Exit.fail(new DiscordInstallHandoffInvalidError()),
      );
    }).pipe(asAdmin),
  );

  it.effect("rejects a handoff that belongs to another member", () =>
    Effect.gen(function* () {
      const chatImport = yield* seedDiscordImport();
      const handoff = yield* putDiscordInstallHandoff({
        importId: chatImport.id,
        memberId: FABIA_MEMBER_ID,
        orgId: REINTERSECT_ORG_ID,
      });

      expect(yield* Effect.exit(completeDiscordInstall(handoff))).toStrictEqual(
        Exit.fail(new DiscordInstallHandoffInvalidError()),
      );
    }).pipe(asAdmin),
  );
});

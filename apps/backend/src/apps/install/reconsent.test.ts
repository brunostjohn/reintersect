import type { ReintersectAppManifestEncoded } from "@reintersect/api/apps";
import { Headers } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { ReintersectAppJsonObjectSchema } from "@reintersect/api/apps";
import { PrismaService } from "@reintersect/database";
import { openInstallConfigSecrets } from "@reintersect/effect/services";
import { PosthogTest } from "@reintersect/effect/test";
import { Effect, Exit, Schema } from "effect";
import { vi } from "vitest";
import { ADMIN, actingAs } from "#apps/registry/testFixtures";
import { AppInstallConfigInvalidError, AppReconsentNotRequiredError } from "./errors";
import { AppInstallsRPCLive } from "./handlers";
import { AppInstallsRPC } from "./rpc";
import { InstallTestLayer, installLink, seedAppVersion, seedInstallableApp } from "./testFixtures";

vi.mock("#apps/registry/flag", () => ({
  integrationsEnabled: () => Effect.succeed(true),
}));

const approveInstall = AppInstallsRPC.accessHandler("ApproveAppInstall").pipe(
  Effect.provide(AppInstallsRPCLive),
);
const approveReconsent = AppInstallsRPC.accessHandler("ApproveAppReconsent").pipe(
  Effect.provide(AppInstallsRPCLive),
);

const SAVED_CONFIG = { channel: "#deploys", retries: 2 };

const MISSING_TOKEN = new AppInstallConfigInvalidError({
  issues: [{ key: "token", problem: "missing" }],
});

const firstConfig = {
  type: "object",
  properties: { channel: { type: "string" }, retries: { type: "integer" } },
  required: ["channel"],
  additionalProperties: false,
} as const;

const widenedConfig = {
  type: "object",
  properties: {
    channel: { type: "string" },
    retries: { type: "integer" },
    token: { type: "string", writeOnly: true },
  },
  required: ["channel", "token"],
  additionalProperties: false,
} as const;

interface InitialInstall {
  readonly installConfig: NonNullable<ReintersectAppManifestEncoded["installConfig"]>;
  readonly config: Record<string, string | number>;
}

const SEALED = { $sealed: expect.any(String) };

const awaitingReconsent = Effect.fn("test.awaitingReconsent")(function* (
  installConfig: NonNullable<ReintersectAppManifestEncoded["installConfig"]>,
  initial: InitialInstall = { installConfig: firstConfig, config: SAVED_CONFIG },
) {
  const db = yield* PrismaService;

  const { app } = yield* seedInstallableApp({
    manifest: { installConfig: initial.installConfig },
  });
  const approve = yield* approveInstall.pipe(Effect.provide(actingAs(ADMIN)));
  const { installId } = yield* approve(
    { ...installLink(app.clientId), config: initial.config },
    Headers.empty,
  );

  yield* db.appVersion.updateMany({ where: { appId: app.id }, data: { status: "Superseded" } });

  const version = yield* seedAppVersion({
    appId: app.id,
    number: 2,
    status: "Published",
    manifest: {
      slug: "acme-deploys",
      scopes: ["replies:write", "notifications:write"],
      installConfig,
    },
  });

  yield* db.appInstall.update({ where: { id: installId }, data: { status: "AwaitingReconsent" } });

  const consent = yield* approveReconsent.pipe(Effect.provide(actingAs(ADMIN)));
  const savedSettings = db.appInstallConfig
    .findUniqueOrThrow({ where: { installId } })
    .pipe(Effect.map(({ settings }) => settings));
  const openedSettings = savedSettings.pipe(
    Effect.flatMap(Schema.decodeUnknown(ReintersectAppJsonObjectSchema)),
    Effect.flatMap((config) => openInstallConfigSecrets({ installId, config })),
  );

  return { app, installId, version, consent, savedSettings, openedSettings };
});

describe("AppInstallsRPC reconsent config", () => {
  it.effect("keeps saved settings when only the newly required keys are sent", () =>
    Effect.gen(function* () {
      const { installId, consent, savedSettings, openedSettings } =
        yield* awaitingReconsent(widenedConfig);

      const approved = yield* consent({ installId, config: { token: "tok_new" } }, Headers.empty);

      expect(approved).toMatchObject({ status: "active", versionNumber: 2 });
      expect(yield* savedSettings).toStrictEqual({ ...SAVED_CONFIG, token: SEALED });
      expect(yield* openedSettings).toStrictEqual({ ...SAVED_CONFIG, token: "tok_new" });
    }).pipe(Effect.provide(InstallTestLayer)),
  );

  it.effect("lets an explicit value replace a saved one", () =>
    Effect.gen(function* () {
      const { installId, consent, openedSettings } = yield* awaitingReconsent(widenedConfig);

      yield* consent({ installId, config: { token: "tok_new", channel: "#ops" } }, Headers.empty);

      expect(yield* openedSettings).toStrictEqual({
        channel: "#ops",
        retries: 2,
        token: "tok_new",
      });
    }).pipe(Effect.provide(InstallTestLayer)),
  );

  it.effect("keeps a saved secret sealed when reconsent sends only other keys", () =>
    Effect.gen(function* () {
      const { installId, consent, savedSettings, openedSettings } = yield* awaitingReconsent(
        widenedConfig,
        { installConfig: widenedConfig, config: { ...SAVED_CONFIG, token: "tok_saved" } },
      );

      yield* consent({ installId, config: { channel: "#ops" } }, Headers.empty);

      expect(yield* savedSettings).toStrictEqual({ channel: "#ops", retries: 2, token: SEALED });
      expect(yield* openedSettings).toStrictEqual({
        channel: "#ops",
        retries: 2,
        token: "tok_saved",
      });
    }).pipe(Effect.provide(InstallTestLayer)),
  );

  it.effect("still refuses when a required key is neither saved nor sent", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { installId, consent, savedSettings } = yield* awaitingReconsent(widenedConfig);

      const missing = yield* consent({ installId, config: {} }, Headers.empty).pipe(Effect.exit);
      const omitted = yield* consent({ installId }, Headers.empty).pipe(Effect.exit);
      const install = yield* db.appInstall.findUniqueOrThrow({ where: { id: installId } });

      expect(missing).toStrictEqual(Exit.fail(MISSING_TOKEN));
      expect(omitted).toStrictEqual(Exit.fail(MISSING_TOKEN));
      expect(install.status).toBe("AwaitingReconsent");
      expect(yield* savedSettings).toStrictEqual(SAVED_CONFIG);
    }).pipe(Effect.provide(InstallTestLayer)),
  );

  it.effect("drops saved keys the new version no longer declares", () =>
    Effect.gen(function* () {
      const { installId, consent, savedSettings } = yield* awaitingReconsent({
        type: "object",
        properties: { channel: { type: "string" } },
        required: ["channel"],
        additionalProperties: false,
      });

      yield* consent({ installId }, Headers.empty);

      expect(yield* savedSettings).toStrictEqual({ channel: "#deploys" });
    }).pipe(Effect.provide(InstallTestLayer)),
  );
});

describe("AppInstallsRPC reconsent analytics", () => {
  it.effect("captures app_reconsent_approved once, after the install moves", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      const { app, installId, version, consent } = yield* awaitingReconsent(widenedConfig);

      yield* consent({ installId, config: { token: "tok_new" } }, Headers.empty);

      const again = yield* Effect.exit(
        consent({ installId, config: { token: "tok_new" } }, Headers.empty),
      );
      const events = (yield* posthog.getCapturedEvents).filter(
        ({ event }) => event === "app_reconsent_approved",
      );

      expect(again).toStrictEqual(Exit.fail(new AppReconsentNotRequiredError({ installId })));
      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({
        distinctId: ADMIN.userId,
        properties: expect.objectContaining({
          app_id: app.id,
          install_id: installId,
          version_id: version.id,
          version_number: 2,
          previous_version_number: 1,
          scope_count: 2,
        }),
      });
      expect(JSON.stringify(events)).not.toContain("tok_new");
    }).pipe(Effect.provide(InstallTestLayer)),
  );

  it.effect("still re-consents when analytics capture fails", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      const { installId, version, consent } = yield* awaitingReconsent(widenedConfig);

      yield* posthog.failCaptures;
      yield* consent({ installId, config: { token: "tok_new" } }, Headers.empty);

      expect(yield* db.appInstall.findUniqueOrThrow({ where: { id: installId } })).toMatchObject({
        status: "Active",
        versionId: version.id,
      });
    }).pipe(Effect.provide(InstallTestLayer)),
  );
});

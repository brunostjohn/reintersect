import type { ReintersectAppJsonSchema } from "@reintersect/api/apps";
import { Headers } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { ReintersectAppJsonObjectSchema } from "@reintersect/api/apps";
import { PrismaService } from "@reintersect/database";
import { openInstallConfigSecrets } from "@reintersect/effect/services";
import { Effect, Layer, Schema } from "effect";
import { vi } from "vitest";
import { ADMIN, actingAs } from "#apps/registry/testFixtures";
import { secretInstallConfigKeys } from "./config";
import { AppInstallsRPCLive } from "./handlers";
import { AppInstallsRPC } from "./rpc";
import { InstallTestLayer, installLink, seedInstallableApp } from "./testFixtures";

vi.mock("#apps/registry/flag", () => ({ integrationsEnabled: () => Effect.succeed(true) }));

const API_TOKEN = "tok_live_never_stored_in_plaintext";

const PASSWORD = "hunter2-never-stored";

const installConfig = {
  type: "object",
  properties: {
    channel: { type: "string" },
    apiToken: { type: "string", writeOnly: true },
    password: { type: "string", format: "password" },
  },
  required: ["channel"],
  additionalProperties: false,
} as ReintersectAppJsonSchema;

const referencedConfig = {
  $defs: {
    Config: {
      type: "object",
      properties: {
        channel: { type: "string" },
        apiToken: { $ref: "#/$defs/Secret" },
        password: { allOf: [{ $ref: "#/$defs/Password" }], description: "Login password" },
        backupToken: { anyOf: [{ $ref: "#/$defs/Secret" }, { type: "null" }] },
      },
      additionalProperties: false,
    },
    Secret: { type: "string", writeOnly: true },
    Password: { type: "string", format: "password" },
  },
  $ref: "#/$defs/Config",
} as ReintersectAppJsonSchema;

const approveInstall = AppInstallsRPC.accessHandler("ApproveAppInstall").pipe(
  Effect.provide(AppInstallsRPCLive.pipe(Layer.provideMerge(actingAs(ADMIN)))),
);

const requestInstall = AppInstallsRPC.accessHandler("GetAppInstallRequest").pipe(
  Effect.provide(AppInstallsRPCLive.pipe(Layer.provideMerge(actingAs(ADMIN)))),
);

const openedSettings = (installId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const stored = yield* db.appInstallConfig.findUniqueOrThrow({ where: { installId } });
    const settings = yield* Schema.decodeUnknown(ReintersectAppJsonObjectSchema)(stored.settings);

    return {
      stored: stored.settings,
      opened: yield* openInstallConfigSecrets({ installId, config: settings }),
    };
  });

describe("install config secrets", () => {
  it("treats writeOnly and password fields as secrets", () => {
    const withPermissiveProperty = {
      ...installConfig,
      properties: { ...installConfig.properties, loose: {} },
    } as ReintersectAppJsonSchema;

    expect(secretInstallConfigKeys(installConfig)).toStrictEqual(["apiToken", "password"]);
    expect(secretInstallConfigKeys(withPermissiveProperty)).toStrictEqual(["apiToken", "password"]);
    expect(secretInstallConfigKeys(undefined)).toStrictEqual([]);
  });

  it("follows local $ref pointers and allOf wrappers to find secrets", () => {
    const dangling = {
      type: "object",
      properties: { apiToken: { $ref: "#/$defs/Missing" }, remote: { $ref: "https://x.test/s" } },
    } as ReintersectAppJsonSchema;

    expect(secretInstallConfigKeys(referencedConfig)).toStrictEqual([
      "apiToken",
      "password",
      "backupToken",
    ]);
    expect(secretInstallConfigKeys(dangling)).toStrictEqual([]);
  });

  it.effect("seals secrets declared behind $ref", () =>
    Effect.gen(function* () {
      const { app } = yield* seedInstallableApp({ manifest: { installConfig: referencedConfig } });
      const approve = yield* approveInstall;
      const config = { channel: "#deploys", apiToken: API_TOKEN, password: PASSWORD };
      const { installId } = yield* approve({ ...installLink(app.clientId), config }, Headers.empty);
      const { stored, opened } = yield* openedSettings(installId);

      expect(JSON.stringify(stored)).not.toContain(API_TOKEN);
      expect(JSON.stringify(stored)).not.toContain(PASSWORD);
      expect(opened).toStrictEqual(config);
    }).pipe(Effect.provide(InstallTestLayer)),
  );

  it.effect("keeps saved secrets when an admin approves the install link again", () =>
    Effect.gen(function* () {
      const { app } = yield* seedInstallableApp({ manifest: { installConfig } });
      const approve = yield* approveInstall;
      const request = yield* requestInstall;
      const link = installLink(app.clientId);
      const first = yield* approve(
        { ...link, config: { channel: "#deploys", apiToken: API_TOKEN, password: PASSWORD } },
        Headers.empty,
      );
      const pending = yield* request(link, Headers.empty);
      const second = yield* approve({ ...link, config: { channel: "#ops" } }, Headers.empty);
      const { opened } = yield* openedSettings(first.installId);

      expect(second.installId).toBe(first.installId);
      expect(pending.configuredKeys).toHaveLength(3);
      expect(pending.configuredKeys).toEqual(
        expect.arrayContaining(["channel", "apiToken", "password"]),
      );
      expect(opened).toStrictEqual({ channel: "#ops", apiToken: API_TOKEN, password: PASSWORD });
    }).pipe(Effect.provide(InstallTestLayer)),
  );

  it.effect("refuses to replace saved settings it cannot open", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { app } = yield* seedInstallableApp({ manifest: { installConfig } });
      const approve = yield* approveInstall;
      const link = installLink(app.clientId);
      const first = yield* approve(
        { ...link, config: { channel: "#deploys", apiToken: API_TOKEN, password: PASSWORD } },
        Headers.empty,
      );
      const unreadable = { channel: "#deploys", apiToken: { $sealed: "not-an-envelope" } };

      yield* db.appInstallConfig.update({
        where: { installId: first.installId },
        data: { settings: unreadable },
      });

      const error = yield* approve({ ...link, config: { channel: "#ops" } }, Headers.empty).pipe(
        Effect.flip,
      );
      const stored = yield* db.appInstallConfig.findUniqueOrThrow({
        where: { installId: first.installId },
      });

      expect(error._tag).toBe("DbError");
      expect(stored.settings).toStrictEqual(unreadable);
    }).pipe(Effect.provide(InstallTestLayer)),
  );

  it.effect("seals secret values at rest and in the stored app.installed payload", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { app } = yield* seedInstallableApp({
        manifest: { installConfig, events: ["app.installed"] },
      });
      const approve = yield* approveInstall;
      const config = { channel: "#deploys", apiToken: API_TOKEN, password: PASSWORD };
      const { installId } = yield* approve({ ...installLink(app.clientId), config }, Headers.empty);
      const stored = yield* db.appInstallConfig.findUniqueOrThrow({ where: { installId } });
      const deliveries = yield* db.appDelivery.findMany({ where: { installId } });
      const storedText = JSON.stringify(stored.settings);
      const payloadText = JSON.stringify(deliveries.map(({ payload }) => payload));
      const opened = yield* Schema.decodeUnknown(ReintersectAppJsonObjectSchema)(
        stored.settings,
      ).pipe(
        Effect.flatMap((settings) => openInstallConfigSecrets({ installId, config: settings })),
      );

      expect(storedText).not.toContain(API_TOKEN);
      expect(storedText).not.toContain(PASSWORD);
      expect(stored.settings).toMatchObject({
        channel: "#deploys",
        apiToken: { $sealed: expect.any(String) },
        password: { $sealed: expect.any(String) },
      });
      expect(deliveries).toHaveLength(1);
      expect(payloadText).not.toContain(API_TOKEN);
      expect(payloadText).not.toContain(PASSWORD);
      expect(opened).toStrictEqual(config);
    }).pipe(Effect.provide(InstallTestLayer)),
  );
});

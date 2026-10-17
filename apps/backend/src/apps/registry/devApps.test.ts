import type { ReintersectAppManifestEncoded } from "@reintersect/api/apps";
import { createHash } from "node:crypto";
import { NodeContext } from "@effect/platform-node";
import { describe, expect, it } from "@effect/vitest";
import { BRUNO_MEMBER_ID, FABIA_MEMBER_ID, PrismaService } from "@reintersect/database";
import { AppWebhookSigner } from "@reintersect/effect/services";
import { PosthogTest } from "@reintersect/effect/test";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import {
  cliBetterAuth,
  jsonRequest,
  MEMBER_KEY,
  makeCliHttpClient,
  memoryRedis,
  RateLimiterTestLayer,
} from "#cli/testFixtures";
import { devAppSlugBase } from "./devManifest";
import { RegistryRpcServicesTestLayer, RegistryTestLayer, seedRegistryApp } from "./testFixtures";

vi.mock("#services/index", async () => {
  const { Context: MockContext } = await import("effect");

  return {
    BetterAuth: MockContext.GenericTag("@reintersect/backend/services/betterAuth/BetterAuth"),
  };
});

interface DevAppBody {
  readonly appId: string;
  readonly slug: string;
  readonly devInstallId: string;
  readonly signingSecret?: string;
  readonly created: boolean;
  readonly playgroundUrl: string;
  readonly version: { readonly id: string; readonly number: number; readonly status: string };
}

const manifest = (overrides: Partial<ReintersectAppManifestEncoded> = {}) => ({
  schemaVersion: 1,
  name: "Launchpad",
  slug: "launchpad",
  hosting: "reintersect",
  scopes: ["replies:write"],
  egressHosts: [],
  domains: [],
  env: [],
  blocks: [],
  references: [],
  messageActions: [],
  events: [],
  ...overrides,
});

const DevAppsTestLayer = Layer.mergeAll(
  RegistryTestLayer,
  RegistryRpcServicesTestLayer,
  memoryRedis(new Map()),
  cliBetterAuth({ created: [] }),
  RateLimiterTestLayer,
  AppWebhookSigner.Default,
  NodeContext.layer,
);

const syncDev = (body: unknown, token = MEMBER_KEY, query = "") =>
  Effect.gen(function* () {
    const send = yield* makeCliHttpClient;

    const response = yield* send(`/v0/apps/dev${query}`, jsonRequest("PUT", body, token));

    return { status: response.status, body: response.body as unknown as DevAppBody };
  });

describe("PUT /v0/apps/dev", () => {
  it.scoped("creates a personal dev app with a dev install on the first run and reuses it", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      const first = yield* syncDev({ manifest: manifest() });
      const second = yield* syncDev({ manifest: manifest() });
      const changed = yield* syncDev({ manifest: manifest({ scopes: ["blocks:write"] }) });
      const revealed = yield* syncDev(
        { manifest: manifest({ scopes: ["blocks:write"] }) },
        MEMBER_KEY,
        "?reveal=signing-secret",
      );
      const app = yield* db.app.findUniqueOrThrow({ where: { id: first.body.appId } });
      const install = yield* db.appInstall.findUniqueOrThrow({
        where: { id: first.body.devInstallId },
      });
      const captured = yield* posthog.getCapturedEvents;
      const events = captured.map(({ event }) => event);

      expect(first.status).toBe(200);
      expect(first.body.slug).toMatch(/^launchpad-[0-9a-f]{6}$/);
      expect(first.body).toMatchObject({
        created: true,
        playgroundUrl: expect.stringContaining(`/dev/${first.body.appId}`),
        version: { number: 1, status: "preview" },
      });
      expect(first.body.signingSecret).toMatch(/^whsec_/);
      expect(app).toMatchObject({
        ownerMemberId: BRUNO_MEMBER_ID,
        hosting: "Hosted",
        distribution: "Private",
      });
      expect(second.body).toMatchObject({
        appId: first.body.appId,
        slug: first.body.slug,
        devInstallId: first.body.devInstallId,
        created: false,
        version: { id: first.body.version.id },
      });
      expect(second.body).not.toHaveProperty("signingSecret");
      expect(changed.body).not.toHaveProperty("signingSecret");
      expect(revealed.body).toMatchObject({
        appId: first.body.appId,
        signingSecret: first.body.signingSecret,
      });
      expect(changed.body).toMatchObject({
        devInstallId: first.body.devInstallId,
        version: { number: 2 },
      });
      expect(install).toMatchObject({
        kind: "DevMember",
        memberId: BRUNO_MEMBER_ID,
        versionId: changed.body.version.id,
        status: "Active",
      });
      expect(captured.filter(({ event }) => event === "app_created")).toEqual([
        expect.objectContaining({
          properties: expect.objectContaining({ app_id: first.body.appId, created_via: "cli" }),
        }),
      ]);
      expect(events.filter((event) => event === "app_installed")).toHaveLength(1);
    }).pipe(Effect.provide(DevAppsTestLayer)),
  );

  it.scoped("keeps working when another member holds a matching dev slug", () =>
    Effect.gen(function* () {
      const predictable = `launchpad-${createHash("sha256").update(BRUNO_MEMBER_ID).digest("hex").slice(0, 6)}`;

      const squatted = yield* seedRegistryApp({
        slug: predictable,
        ownerMemberId: FABIA_MEMBER_ID,
      });
      const first = yield* syncDev({ manifest: manifest() });
      const second = yield* syncDev({ manifest: manifest() });
      const anonymous = yield* syncDev({ manifest: manifest() }, "rei_unknown");

      expect(first.status).toBe(200);
      expect(first.body).toMatchObject({ created: true });
      expect(first.body.appId).not.toBe(squatted.id);
      expect(first.body.slug).not.toBe(predictable);
      expect(second.body).toMatchObject({ appId: first.body.appId, created: false });
      expect(anonymous.status).toBe(401);
    }).pipe(Effect.provide(DevAppsTestLayer)),
  );

  it.scoped("refuses app names that pose as Reintersect or a workspace role", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const branded = yield* syncDev({
        manifest: manifest({ name: "Reintersect Security", slug: "persona" }),
      });
      const role = yield* syncDev({ manifest: manifest({ name: "Admin", slug: "persona" }) });
      const created = yield* db.app.count({
        where: { ownerMemberId: BRUNO_MEMBER_ID, slug: { startsWith: "persona-" } },
      });

      expect(branded.status).toBe(422);
      expect(branded.body).toMatchObject({ reason: "reserved-name" });
      expect(role.status).toBe(422);
      expect(role.body).toMatchObject({ reason: "reserved-name" });
      expect(created).toBe(0);
    }).pipe(Effect.provide(DevAppsTestLayer)),
  );

  it.scoped("refuses a reserved dev slug base before creating an app", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const login = yield* syncDev({ manifest: manifest({ slug: "login" }) });
      const branded = yield* syncDev({ manifest: manifest({ slug: "reintersect-login" }) });
      const created = yield* db.app.count({ where: { ownerMemberId: BRUNO_MEMBER_ID } });

      expect(login).toMatchObject({ status: 422, body: { reason: "reserved-name" } });
      expect(branded).toMatchObject({ status: 422, body: { reason: "reserved-name" } });
      expect(created).toBe(0);
    }).pipe(Effect.provide(DevAppsTestLayer)),
  );

  it.scoped("switches dev hosting until the app is published, then refuses", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const selfHosted = manifest({
        hosting: "self",
        endpoint: { url: "https://launchpad.example.com/reintersect" },
      });
      const first = yield* syncDev({ manifest: manifest() });
      const switched = yield* syncDev({ manifest: selfHosted });

      yield* db.appVersion.updateMany({
        where: { id: switched.body.version.id },
        data: { status: "Published" },
      });

      const refused = yield* syncDev({ manifest: manifest() });
      const app = yield* db.app.findUniqueOrThrow({ where: { id: first.body.appId } });

      expect(switched).toMatchObject({ status: 200, body: { appId: first.body.appId } });
      expect(refused).toMatchObject({ status: 422, body: { reason: "hosting-mismatch" } });
      expect(app.hosting).toBe("SelfHosted");
    }).pipe(Effect.provide(DevAppsTestLayer)),
  );

  it.scoped("points a hosted dev app's MCP server at its own dev host", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const synced = yield* syncDev({
        manifest: manifest({
          mcp: { url: "https://launchpad.staging.reintersect.app/mcp", auth: "reintersect" },
        }),
      });
      const version = yield* db.appVersion.findUniqueOrThrow({
        where: { id: synced.body.version.id },
        select: { manifest: true },
      });

      expect(synced.status).toBe(200);
      expect(version.manifest).toMatchObject({
        slug: synced.body.slug,
        mcp: {
          url: `https://${synced.body.slug}.staging.reintersect.app/mcp`,
          auth: "reintersect",
        },
      });
    }).pipe(Effect.provide(DevAppsTestLayer)),
  );

  it.scoped("creates one dev app when two first runs race", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const [left, right] = yield* Effect.all(
        [syncDev({ manifest: manifest() }), syncDev({ manifest: manifest() })],
        { concurrency: 2 },
      );
      const apps = yield* db.app.count({
        where: { ownerMemberId: BRUNO_MEMBER_ID, slug: { startsWith: "launchpad-" } },
      });

      expect(left.status).toBe(200);
      expect(right.status).toBe(200);
      expect(left.body.appId).toBe(right.body.appId);
      expect(apps).toBe(1);
    }).pipe(Effect.provide(DevAppsTestLayer)),
  );

  it("derives a valid slug base for long and odd manifest slugs", () => {
    expect(devAppSlugBase("a".repeat(32))).toBe("a".repeat(25));
    expect(devAppSlugBase("launch-pad-----------------------")).toBe("launch-pad");
    expect(devAppSlugBase("---")).toBe("app");
  });
});

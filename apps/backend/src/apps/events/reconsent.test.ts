import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect } from "effect";
import { publishAppVersion } from "#apps/registry/publish";
import {
  OWNER,
  RegistryTestLayer,
  seedRegistryApp,
  seedRegistryInstall,
  testManifest,
} from "#apps/registry/testFixtures";

const author = { kind: "member" as const, memberId: OWNER.memberId, userId: OWNER.userId };

describe("app.reconsentRequired", () => {
  it.effect("queues the widened grants for subscribed installs held back by a publish", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const subscribedApp = yield* seedRegistryApp({ slug: "subscribed-app" });
      const quietApp = yield* seedRegistryApp({ slug: "quiet-app" });
      const subscribedManifest = testManifest({
        slug: "subscribed-app",
        events: ["app.reconsentRequired"],
      });
      const original = yield* publishAppVersion({
        app: subscribedApp,
        manifest: subscribedManifest,
        target: "production",
        author,
      });
      const quietOriginal = yield* publishAppVersion({
        app: quietApp,
        manifest: testManifest({ slug: "quiet-app" }),
        target: "production",
        author,
      });
      const subscribed = yield* seedRegistryInstall({
        appId: subscribedApp.id,
        versionId: original.version.id,
        kind: "Workspace",
        scopes: ["replies:write"],
      });
      const quiet = yield* seedRegistryInstall({
        appId: quietApp.id,
        versionId: quietOriginal.version.id,
        kind: "Workspace",
        scopes: ["replies:write"],
      });

      yield* publishAppVersion({
        app: subscribedApp,
        manifest: testManifest({
          slug: "subscribed-app",
          scopes: ["replies:write", "notifications:write"],
          egressHosts: ["api.example.com"],
          events: ["app.reconsentRequired", "post.created"],
        }),
        target: "production",
        author,
      });
      yield* publishAppVersion({
        app: quietApp,
        manifest: testManifest({ slug: "quiet-app", scopes: ["replies:write", "calls:read"] }),
        target: "production",
        author,
      });

      const rows = yield* db.appDelivery.findMany({
        where: { class: "Lifecycle", type: "app.reconsentRequired" },
        select: { installId: true, versionId: true, payload: true },
      });

      expect(rows).toEqual([
        {
          installId: subscribed.id,
          versionId: original.version.id,
          payload: {
            currentVersion: 1,
            pendingVersion: 2,
            addedScopes: ["notifications:write"],
            addedHosts: ["api.example.com"],
            addedEvents: ["post.created"],
            widened: ["egress_hosts", "events", "scopes"],
          },
        },
      ]);
      expect(rows.map(({ installId }) => installId)).not.toContain(quiet.id);
    }).pipe(Effect.provide(RegistryTestLayer)),
  );

  it.effect("names every widened access category, also ones the added lists do not cover", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const app = yield* seedRegistryApp({ slug: "actions-app" });
      const original = yield* publishAppVersion({
        app,
        manifest: testManifest({ slug: "actions-app", events: ["app.reconsentRequired"] }),
        target: "production",
        author,
      });
      const install = yield* seedRegistryInstall({
        appId: app.id,
        versionId: original.version.id,
        kind: "Workspace",
        scopes: ["replies:write"],
      });

      yield* publishAppVersion({
        app,
        manifest: testManifest({
          slug: "actions-app",
          events: ["app.reconsentRequired"],
          messageActions: [{ id: "file-issue", label: "File an issue" }],
        }),
        target: "production",
        author,
      });

      const rows = yield* db.appDelivery.findMany({
        where: { class: "Lifecycle", type: "app.reconsentRequired", installId: install.id },
        select: { payload: true },
      });

      expect(rows).toEqual([
        {
          payload: {
            currentVersion: 1,
            pendingVersion: 2,
            addedScopes: [],
            addedHosts: [],
            addedEvents: [],
            widened: ["message_actions"],
          },
        },
      ]);
    }).pipe(Effect.provide(RegistryTestLayer)),
  );
});

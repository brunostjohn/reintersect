import type { AppLifecycleEvent } from "@reintersect/effect/services";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect } from "effect";
import {
  RegistryTestLayer,
  seedRegistryApp,
  seedRegistryInstall,
} from "#apps/registry/testFixtures";
import { enqueueSubscribedLifecycleDelivery } from "./subscriptions";

const seedSubscriber = Effect.fn("test.appEvents.seedSubscriber")(function* (
  slug: string,
  events: ReadonlyArray<string>,
) {
  const db = yield* PrismaService;

  const app = yield* seedRegistryApp({ slug });
  const version = yield* db.appVersion.create({
    data: {
      appId: app.id,
      number: 1,
      manifest: { schemaVersion: 1, slug, events: [...events] },
      manifestHash: `manifest-${slug}`,
      accessDigest: "access-digest",
      status: "Published",
      createdVia: "Member",
    },
    select: { id: true },
  });
  const install = yield* seedRegistryInstall({
    appId: app.id,
    versionId: version.id,
    kind: "Workspace",
    scopes: [],
  });

  return install.id;
});

describe("enqueueSubscribedLifecycleDelivery", () => {
  it.effect("queues install events only for installs whose manifest lists them", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const subscribed = yield* seedSubscriber("subscribed-app", [
        "app.installed",
        "app.uninstalled",
      ]);
      const unsubscribed = yield* seedSubscriber("unsubscribed-app", ["post.created"]);
      const installed: AppLifecycleEvent = {
        type: "app.installed",
        data: { scopes: [], config: {}, version: 1 },
      };
      const uninstalled: AppLifecycleEvent = {
        type: "app.uninstalled",
        data: { reason: "uninstalled" },
      };

      yield* Effect.forEach(
        [subscribed, unsubscribed, "missing-install"],
        (installId) =>
          Effect.all([
            enqueueSubscribedLifecycleDelivery({ installId, event: installed }),
            enqueueSubscribedLifecycleDelivery({ installId, event: uninstalled }),
          ]),
        { discard: true },
      );

      const rows = yield* db.appDelivery.findMany({
        where: { class: "Lifecycle" },
        select: { installId: true, type: true },
        orderBy: { type: "asc" },
      });

      expect(rows).toEqual([
        { installId: subscribed, type: "app.installed" },
        { installId: subscribed, type: "app.uninstalled" },
      ]);
    }).pipe(Effect.provide(RegistryTestLayer)),
  );
});

import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { AnalyticsTestLayer, WebPushTestLayer } from "@reintersect/effect/test";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import { WorkspaceIntegrationNeedsReconnectNotification } from "./workspaceIntegrationNeedsReconnect";

vi.mock("#activity/signals/integrations", async (importOriginal) =>
  (await import("#testFixtures/activitySignals")).withoutActivitySignals(await importOriginal()),
);

const FAILED_AT = new Date("2026-10-02T09:00:00.000Z").getTime();

const PAYLOAD = { integrationId: "integration-linear", failedAt: FAILED_AT };

interface LostIntegration {
  readonly installedByMemberId: string | null;
  readonly organizationId: string;
  readonly provider: "Linear" | "Granola";
}

interface CreateManyArgs {
  readonly data: ReadonlyArray<{ readonly id?: string }>;
}

const LINEAR: LostIntegration = {
  installedByMemberId: "member-installer",
  organizationId: "org-1",
  provider: "Linear",
};

const fixture = (integration: LostIntegration | null = LINEAR) => {
  const stored = new Set<string>();
  const inserted: Array<number> = [];
  const findIntegration = vi.fn(() => Effect.succeed(integration));
  const findAdmins = vi.fn(() =>
    Effect.succeed([{ id: "member-installer" }, { id: "member-admin" }]),
  );
  const createManyAndReturn = vi.fn(({ data }: CreateManyArgs) =>
    Effect.sync(() => {
      const fresh = data.filter(({ id }) => id !== undefined && !stored.has(id));

      for (const { id } of fresh) stored.add(id ?? "");
      inserted.push(fresh.length);

      return fresh;
    }),
  );
  const layer = Layer.mergeAll(
    Layer.succeed(PrismaService, {
      workspaceIntegration: { findFirst: findIntegration },
      member: { findMany: findAdmins },
      notification: { createManyAndReturn },
    } as never),
    Layer.succeed(RedisClientService, {} as never),
    AnalyticsTestLayer,
    WebPushTestLayer,
  );

  return { createManyAndReturn, findAdmins, findIntegration, inserted, layer };
};

const run = (payload: typeof PAYLOAD = PAYLOAD) =>
  WorkspaceIntegrationNeedsReconnectNotification.run(payload, { deferDelivery: true });

describe("workspace integration reconnect notifications", () => {
  it.effect("tells the admin who connected it and links to the integration settings", () => {
    const { createManyAndReturn, findIntegration, layer } = fixture();

    return Effect.gen(function* () {
      yield* run();

      expect(findIntegration).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            id: "integration-linear",
            provider: { in: ["Linear", "Granola"] },
            status: "Active",
            refreshFailedAt: new Date(FAILED_AT),
          },
        }),
      );
      expect(createManyAndReturn).toHaveBeenCalledWith({
        skipDuplicates: true,
        data: [
          expect.objectContaining({
            memberId: "member-installer",
            notificationType: "workspace-integration-needs-reconnect",
            subject: "Linear needs reconnecting",
            body: expect.stringContaining("Reintersect lost access to Linear."),
            redirectUrl: expect.stringMatching(/\/settings\/workspace\/integrations\/linear$/),
          }),
        ],
      });
    }).pipe(Effect.provide(layer));
  });

  it.effect("tells every admin when the member who connected it can no longer reconnect it", () => {
    const { createManyAndReturn, layer } = fixture({
      ...LINEAR,
      installedByMemberId: "member-departed",
    });

    return Effect.gen(function* () {
      yield* run();

      expect(createManyAndReturn).toHaveBeenCalledWith(
        expect.objectContaining({
          data: [
            expect.objectContaining({ memberId: "member-installer" }),
            expect.objectContaining({ memberId: "member-admin" }),
          ],
        }),
      );
    }).pipe(Effect.provide(layer));
  });

  it.effect("creates one notification per lost connection however often it is queued", () => {
    const { createManyAndReturn, inserted, layer } = fixture();

    return Effect.gen(function* () {
      yield* run();
      yield* run();
      yield* run({ ...PAYLOAD, failedAt: FAILED_AT + 60_000 });

      const ids = createManyAndReturn.mock.calls.map(([{ data }]) => data[0]?.id);

      expect(ids[0]).toBe(ids[1]);
      expect(ids[2]).not.toBe(ids[0]);
      expect(inserted).toStrictEqual([1, 0, 1]);
    }).pipe(Effect.provide(layer));
  });

  it.effect("stays quiet once the connection was reconnected or removed", () => {
    const { createManyAndReturn, findAdmins, layer } = fixture(null);

    return Effect.gen(function* () {
      yield* run();

      expect(findAdmins).not.toHaveBeenCalled();
      expect(createManyAndReturn).not.toHaveBeenCalled();
    }).pipe(Effect.provide(layer));
  });
});

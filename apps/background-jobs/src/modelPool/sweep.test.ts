import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Exit, Layer, Order, TestClock } from "effect";
import { beforeEach, vi } from "vitest";
import { Notifications } from "#exports/services/notifications";
import { POOL_SWEEP_PAGE_SIZE } from "./config.ts";
import { sweepWorkspaceModelPools } from "./sweep.ts";

const pool = vi.hoisted(() => ({ refreshed: [] as string[], failing: [] as string[] }));

vi.mock("@reintersect/effect/services", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@reintersect/effect/services")>();
  const effect = await import("effect");

  return {
    ...actual,
    refreshWorkspacePoolStatus: (organizationId: string) =>
      pool.failing.includes(organizationId)
        ? effect.Effect.fail({ _tag: "UserModelCredentialsProviderError" })
        : effect.Effect.sync(() => {
            pool.refreshed.push(organizationId);

            return { claudeUsable: true, codexUsable: false, changed: false };
          }),
  };
});

const NOW = new Date("2026-10-02T12:00:00.000Z");
const FAILED_AT = new Date("2026-10-02T09:00:00.000Z");

interface LapsedAuth {
  readonly id: string;
  readonly refreshFailedAt: Date;
}

interface OrganizationArgs {
  readonly where: { readonly id?: { readonly gt: string } };
  readonly take: number;
}

interface LapseArgs {
  readonly where: { readonly organizationId: string };
}

interface Notice {
  readonly id: string;
  readonly options: unknown;
}

interface HarnessOptions {
  readonly organizations: readonly string[];
  readonly owned?: Readonly<Record<string, readonly LapsedAuth[]>>;
  readonly shared?: Readonly<Record<string, readonly LapsedAuth[]>>;
}

const harness = ({ organizations, owned = {}, shared = {} }: HarnessOptions) => {
  const notices: Notice[] = [];
  const organizationQueries: OrganizationArgs[] = [];
  const shareQueries: Record<string, unknown>[] = [];
  const ownedQueries: Record<string, unknown>[] = [];

  const layer = Layer.mergeAll(
    Layer.succeed(PrismaService, {
      organization: {
        findMany: (args: OrganizationArgs) =>
          Effect.sync(() => {
            organizationQueries.push(args);

            const after = args.where.id?.gt;

            return Array.map(
              Array.take(
                Array.filter(
                  Array.sort(organizations, Order.string),
                  (id) => after === undefined || id > after,
                ),
                args.take,
              ),
              (id) => ({ id }),
            );
          }),
      },
      thirdPartyModelAuth: {
        findMany: (args: LapseArgs) =>
          Effect.sync(() => {
            ownedQueries.push(args as unknown as Record<string, unknown>);

            return owned[args.where.organizationId] ?? [];
          }),
      },
      workspaceModelShare: {
        findMany: (args: LapseArgs) =>
          Effect.sync(() => {
            shareQueries.push(args as unknown as Record<string, unknown>);

            return Array.map(shared[args.where.organizationId] ?? [], (auth) => ({ auth }));
          }),
      },
    } as unknown as PrismaService),
    Layer.succeed(Notifications, ((id: string, options: unknown) =>
      Effect.sync(() => {
        notices.push({ id, options });
      })) as never),
  );

  return { layer, notices, organizationQueries, ownedQueries, shareQueries };
};

beforeEach(() => {
  pool.refreshed = [];
  pool.failing = [];
});

describe("sweepWorkspaceModelPools", () => {
  it.effect("refreshes the status of every workspace with a pool, one page at a time", () => {
    const organizations = Array.makeBy(
      POOL_SWEEP_PAGE_SIZE + 1,
      (index) => `org-${String(index).padStart(4, "0")}`,
    );
    const { layer, organizationQueries } = harness({ organizations });

    return Effect.gen(function* () {
      yield* sweepWorkspaceModelPools;

      expect(Array.sort(pool.refreshed, Order.string)).toStrictEqual(organizations);
      expect(organizationQueries).toHaveLength(2);
      expect(organizationQueries[0]?.where).toMatchObject({
        OR: [{ workspaceModelAccounts: { some: {} } }, { workspaceModelShares: { some: {} } }],
      });
      expect(organizationQueries[1]?.where.id).toStrictEqual({
        gt: organizations[POOL_SWEEP_PAGE_SIZE - 1],
      });
    }).pipe(Effect.provide(layer));
  });

  it.effect("queues one notice per lapsed workspace or shared account, keyed to its lapse", () => {
    const { layer, notices, ownedQueries, shareQueries } = harness({
      organizations: ["org-1"],
      owned: { "org-1": [{ id: "auth-team", refreshFailedAt: FAILED_AT }] },
      shared: { "org-1": [{ id: "auth-mia", refreshFailedAt: FAILED_AT }] },
    });

    return Effect.gen(function* () {
      yield* TestClock.setTime(NOW.getTime());
      yield* sweepWorkspaceModelPools;

      const since = new Date("2026-09-30T12:00:00.000Z");

      expect(notices).toStrictEqual([
        {
          id: "workspace-model-account-lapsed",
          options: {
            payload: { organizationId: "org-1", authId: "auth-team", lapsedOn: "2026-10-02" },
            idempotencyKey: "org-1-pool-auth-team-2026-10-02",
          },
        },
        {
          id: "workspace-model-account-lapsed",
          options: {
            payload: { organizationId: "org-1", authId: "auth-mia", lapsedOn: "2026-10-02" },
            idempotencyKey: "org-1-pool-auth-mia-2026-10-02",
          },
        },
      ]);
      expect(ownedQueries[0]).toMatchObject({
        where: { organizationId: "org-1", refreshFailedAt: { gte: since } },
      });
      expect(shareQueries[0]).toMatchObject({
        where: {
          organizationId: "org-1",
          sharedByMember: { deactivated: false },
          auth: { refreshFailedAt: { gte: since } },
        },
      });
    }).pipe(Effect.provide(layer));
  });

  it.effect("queues nothing for a pool without lapses", () => {
    const { layer, notices } = harness({ organizations: ["org-1"] });

    return Effect.gen(function* () {
      yield* sweepWorkspaceModelPools;

      expect(pool.refreshed).toStrictEqual(["org-1"]);
      expect(notices).toStrictEqual([]);
    }).pipe(Effect.provide(layer));
  });

  it.effect("keeps sweeping the other workspaces when one fails, then fails the run", () => {
    pool.failing = ["org-bad"];

    const { layer, notices } = harness({
      organizations: ["org-bad", "org-good"],
      owned: { "org-good": [{ id: "auth-team", refreshFailedAt: FAILED_AT }] },
    });

    return Effect.gen(function* () {
      const exit = yield* Effect.exit(sweepWorkspaceModelPools);

      expect(Exit.isFailure(exit)).toBe(true);
      expect(pool.refreshed).toStrictEqual(["org-good"]);
      expect(Array.map(notices, ({ options }) => options)).toStrictEqual([
        expect.objectContaining({
          idempotencyKey: expect.stringMatching(/^org-good-pool-auth-team-/),
        }),
      ]);
    }).pipe(Effect.provide(layer));
  });
});

import type { EnsureFreshForOrgOptions } from "@reintersect/effect/services";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { IntegrationProviderError, IntegrationRedisCause } from "@reintersect/effect/errors";
import { Integrations, WorkspaceIntegrations } from "@reintersect/effect/services";
import { Array, type Context, Duration, Effect, Layer, Option, Order } from "effect";
import { Notifications } from "#exports/services/notifications";
import { RefreshIntegrationTokens } from "./refreshIntegrationTokens";

interface DueRow {
  readonly memberId: string;
  readonly provider: "Github" | "Linear";
}

interface DueWorkspaceRow {
  readonly organizationId: string;
  readonly provider: "Github" | "Linear";
}

interface EnsureFreshArgs {
  readonly memberId: string;
  readonly provider: string;
  readonly horizon?: Duration.Duration;
}

interface DueQuery {
  readonly provider: { readonly not: string };
  readonly refreshFailedAt: null;
  readonly OR: readonly [{ tokenExpiresAt: null }, { tokenExpiresAt: { lte: Date } }];
}

interface LostWorkspaceRow {
  readonly id: string;
  readonly refreshFailedAt: Date;
}

interface WorkspaceQuery {
  readonly where?: { readonly refreshFailedAt?: { readonly gte?: Date } | null };
}

interface Notice {
  readonly id: string;
  readonly options: unknown;
}

interface HarnessOptions {
  readonly due?: readonly DueRow[];
  readonly dueWorkspace?: readonly DueWorkspaceRow[];
  readonly failingMembers?: readonly string[];
  readonly lostWorkspace?: readonly LostWorkspaceRow[];
}

interface Harness {
  readonly layer: Layer.Layer<Integrations | WorkspaceIntegrations | PrismaService | Notifications>;
  readonly refreshed: string[];
  readonly refreshedWorkspaces: string[];
  readonly horizons: Duration.Duration[];
  readonly credentialReads: string[];
  readonly notices: Notice[];
  readonly queries: Record<string, unknown>[];
  readonly workspaceQueries: Record<string, unknown>[];
}

const harness = ({
  due = [],
  dueWorkspace = [],
  failingMembers = [],
  lostWorkspace = [],
}: HarnessOptions = {}): Harness => {
  const refreshed: string[] = [];
  const refreshedWorkspaces: string[] = [];
  const horizons: Duration.Duration[] = [];
  const credentialReads: string[] = [];
  const notices: Notice[] = [];
  const queries: Record<string, unknown>[] = [];
  const workspaceQueries: Record<string, unknown>[] = [];

  const layer = Layer.mergeAll(
    Layer.succeed(PrismaService, {
      integrationConnection: {
        findMany: (args: Record<string, unknown>) => {
          queries.push(args);

          return Effect.succeed(due);
        },
      },
      workspaceIntegration: {
        findMany: (args: Record<string, unknown>) => {
          workspaceQueries.push(args);

          return Effect.succeed(
            (args as WorkspaceQuery).where?.refreshFailedAt?.gte === undefined
              ? dueWorkspace
              : lostWorkspace,
          );
        },
      },
    } as unknown as PrismaService),
    Layer.succeed(Notifications, ((id: string, options: unknown) =>
      Effect.sync(() => {
        notices.push({ id, options });
      })) as never),
    Layer.succeed(WorkspaceIntegrations, {
      ensureFreshForOrg: ({ orgId, providers }: EnsureFreshForOrgOptions) => {
        refreshedWorkspaces.push(`${providers?.join(",") ?? "all"}:${orgId}`);

        return Effect.succeed([]);
      },
    } as unknown as Context.Tag.Service<typeof WorkspaceIntegrations>),
    Layer.succeed(Integrations, {
      ensureFresh: ({ memberId, provider, horizon }: EnsureFreshArgs) => {
        refreshed.push(`${provider}:${memberId}`);
        horizons.push(horizon ?? Duration.zero);

        return failingMembers.includes(memberId)
          ? Effect.fail(
              new IntegrationProviderError({
                cause: new IntegrationRedisCause({ originalError: Option.none() }),
              }),
            )
          : Effect.succeed(Option.none());
      },
      getCredentials: ({ memberId, provider }: EnsureFreshArgs) => {
        credentialReads.push(`${provider}:${memberId}`);

        return Effect.die(new Error("the sweep must not read provider tokens"));
      },
    } as unknown as Context.Tag.Service<typeof Integrations>),
  );

  return {
    layer,
    refreshed,
    refreshedWorkspaces,
    horizons,
    credentialReads,
    notices,
    queries,
    workspaceQueries,
  };
};

const dueQuery = (queries: readonly Record<string, unknown>[]) => {
  const [query] = queries;

  return query?.where as DueQuery | undefined;
};

describe("RefreshIntegrationTokens", () => {
  it.effect(
    "sweeps unexpired-but-undated connections alongside the ones near expiry",
    Effect.fn(function* () {
      const { layer, queries } = harness();

      yield* RefreshIntegrationTokens.run({}, Option.none()).pipe(Effect.provide(layer));

      const where = dueQuery(queries);

      expect(where?.refreshFailedAt).toBeNull();
      expect(where?.OR[0]).toStrictEqual({ tokenExpiresAt: null });
      expect(where?.OR[1].tokenExpiresAt.lte).toBeInstanceOf(Date);
      expect(queries[0]?.select).toStrictEqual({ memberId: true, provider: true });
    }),
  );

  it.effect(
    "asks for exactly the horizon it selected rows against, wide enough to beat the cron period",
    Effect.fn(function* () {
      const { layer, horizons, queries } = harness({
        due: [{ memberId: "member_1", provider: "Github" }],
      });

      yield* RefreshIntegrationTokens.run({}, Option.none()).pipe(Effect.provide(layer));

      const bound = dueQuery(queries)?.OR[1].tokenExpiresAt.lte;
      const [horizon = Duration.zero] = horizons;

      expect(Duration.greaterThanOrEqualTo(horizon, Duration.hours(1))).toBe(true);
      expect(Duration.toMillis(horizon)).toBe(bound?.getTime());
    }),
  );

  it.effect(
    "refreshes every due connection through the same path an interactive read uses",
    Effect.fn(function* () {
      const { layer, refreshed } = harness({
        due: [
          { memberId: "member_1", provider: "Github" },
          { memberId: "member_2", provider: "Linear" },
        ],
      });

      yield* RefreshIntegrationTokens.run({}, Option.none()).pipe(Effect.provide(layer));

      expect(Array.sort(refreshed, Order.string)).toStrictEqual([
        "Github:member_1",
        "Linear:member_2",
      ]);
    }),
  );

  it.effect(
    "never pulls provider tokens into the job to decide a connection is stale",
    Effect.fn(function* () {
      const { layer, refreshed, credentialReads } = harness({
        due: [{ memberId: "member_1", provider: "Github" }],
      });

      yield* RefreshIntegrationTokens.run({}, Option.none()).pipe(Effect.provide(layer));

      expect(credentialReads).toStrictEqual([]);
      expect(refreshed).toStrictEqual(["Github:member_1"]);
    }),
  );

  it.effect(
    "keeps sweeping after one connection fails so a single bad token cannot stall the batch",
    Effect.fn(function* () {
      const { layer, refreshed } = harness({
        due: [
          { memberId: "member_1", provider: "Github" },
          { memberId: "member_2", provider: "Github" },
          { memberId: "member_3", provider: "Linear" },
        ],
        failingMembers: ["member_2"],
      });

      yield* RefreshIntegrationTokens.run({}, Option.none()).pipe(Effect.provide(layer));

      expect(refreshed).toHaveLength(3);
    }),
  );

  it.effect(
    "sweeps due workspace integrations per organization and provider",
    Effect.fn(function* () {
      const { layer, refreshedWorkspaces, workspaceQueries } = harness({
        dueWorkspace: [
          { organizationId: "org_1", provider: "Github" },
          { organizationId: "org_2", provider: "Linear" },
        ],
      });

      yield* RefreshIntegrationTokens.run({}, Option.none()).pipe(Effect.provide(layer));

      expect(Array.sort(refreshedWorkspaces, Order.string)).toStrictEqual([
        "Github:org_1",
        "Linear:org_2",
      ]);

      const [workspaceQuery] = workspaceQueries;
      const where = workspaceQuery?.where as { status?: string; refreshFailedAt?: null };
      expect(where?.status).toBe("Active");
      expect(where?.refreshFailedAt).toBeNull();
    }),
  );

  it.effect(
    "leaves the key-only provider out of both sweeps because it has no token to refresh",
    Effect.fn(function* () {
      const { layer, queries, workspaceQueries } = harness();

      yield* RefreshIntegrationTokens.run({}, Option.none()).pipe(Effect.provide(layer));

      const [workspaceQuery] = workspaceQueries;
      const workspaceWhere = workspaceQuery?.where as { provider?: { not?: string } };

      expect(dueQuery(queries)?.provider).toStrictEqual({ not: "Granola" });
      expect(workspaceWhere?.provider).toStrictEqual({ not: "Granola" });
    }),
  );

  it.effect(
    "does nothing when no connection is close to expiry",
    Effect.fn(function* () {
      const { layer, refreshed } = harness({ due: [] });

      yield* RefreshIntegrationTokens.run({}, Option.none()).pipe(Effect.provide(layer));

      expect(refreshed).toStrictEqual([]);
    }),
  );

  it.effect(
    "queues one reconnect notice per lost Linear or Granola connection, keyed to the loss",
    Effect.fn(function* () {
      const failedAt = new Date("2026-10-02T09:00:00.000Z");
      const { layer, notices, workspaceQueries } = harness({
        lostWorkspace: [{ id: "integration_linear", refreshFailedAt: failedAt }],
      });

      yield* RefreshIntegrationTokens.run({}, Option.none()).pipe(Effect.provide(layer));
      yield* RefreshIntegrationTokens.run({}, Option.none()).pipe(Effect.provide(layer));

      const notice = {
        id: "workspace-integration-needs-reconnect",
        options: {
          payload: { integrationId: "integration_linear", failedAt: failedAt.getTime() },
          idempotencyKey: `integration_linear-${failedAt.getTime()}`,
        },
      };
      const lostQuery = workspaceQueries.find(
        (query) => (query as WorkspaceQuery).where?.refreshFailedAt?.gte !== undefined,
      );

      expect(notices).toStrictEqual([notice, notice]);
      expect(lostQuery?.where).toMatchObject({
        provider: { in: ["Linear", "Granola"] },
        status: "Active",
        refreshFailedAt: { gte: expect.any(Date) },
      });
    }),
  );
});

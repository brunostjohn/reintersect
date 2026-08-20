import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { IntegrationProviderError, IntegrationRedisCause } from "@reintersect/effect/errors";
import { Integrations } from "@reintersect/effect/services";
import { Array, type Context, Duration, Effect, Layer, Option, Order } from "effect";
import { RefreshIntegrationTokens } from "./refreshIntegrationTokens";

interface DueRow {
  readonly memberId: string;
  readonly provider: "Github" | "Linear";
}

interface EnsureFreshArgs {
  readonly memberId: string;
  readonly provider: string;
  readonly horizon?: Duration.Duration;
}

interface DueQuery {
  readonly refreshFailedAt: null;
  readonly OR: readonly [{ tokenExpiresAt: null }, { tokenExpiresAt: { lte: Date } }];
}

interface HarnessOptions {
  readonly due?: readonly DueRow[];
  readonly failingMembers?: readonly string[];
}

interface Harness {
  readonly layer: Layer.Layer<Integrations | PrismaService>;
  readonly refreshed: string[];
  readonly horizons: Duration.Duration[];
  readonly credentialReads: string[];
  readonly queries: Record<string, unknown>[];
}

const harness = ({ due = [], failingMembers = [] }: HarnessOptions = {}): Harness => {
  const refreshed: string[] = [];
  const horizons: Duration.Duration[] = [];
  const credentialReads: string[] = [];
  const queries: Record<string, unknown>[] = [];

  const layer = Layer.mergeAll(
    Layer.succeed(PrismaService, {
      integrationConnection: {
        findMany: (args: Record<string, unknown>) => {
          queries.push(args);

          return Effect.succeed(due);
        },
      },
    } as unknown as PrismaService),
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

  return { layer, refreshed, horizons, credentialReads, queries };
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
    "does nothing when no connection is close to expiry",
    Effect.fn(function* () {
      const { layer, refreshed } = harness({ due: [] });

      yield* RefreshIntegrationTokens.run({}, Option.none()).pipe(Effect.provide(layer));

      expect(refreshed).toStrictEqual([]);
    }),
  );
});

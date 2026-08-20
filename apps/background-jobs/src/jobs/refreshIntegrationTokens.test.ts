import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { IntegrationProviderError, IntegrationRedisCause } from "@reintersect/effect/errors";
import { Integrations } from "@reintersect/effect/services";
import { Array, type Context, Effect, Layer, Option, Order } from "effect";
import { RefreshIntegrationTokens } from "./refreshIntegrationTokens";

interface DueRow {
  readonly memberId: string;
  readonly provider: "Github" | "Linear";
}

interface HarnessOptions {
  readonly due?: readonly DueRow[];
  readonly failingMembers?: readonly string[];
}

interface Harness {
  readonly layer: Layer.Layer<Integrations | PrismaService>;
  readonly refreshed: string[];
  readonly queries: Record<string, unknown>[];
}

const harness = ({ due = [], failingMembers = [] }: HarnessOptions = {}): Harness => {
  const refreshed: string[] = [];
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
      getCredentials: ({ memberId, provider }: { memberId: string; provider: string }) => {
        refreshed.push(`${provider}:${memberId}`);

        return failingMembers.includes(memberId)
          ? Effect.fail(
              new IntegrationProviderError({
                cause: new IntegrationRedisCause({ originalError: Option.none() }),
              }),
            )
          : Effect.succeed(Option.none());
      },
    } as unknown as Context.Tag.Service<typeof Integrations>),
  );

  return { layer, refreshed, queries };
};

describe("RefreshIntegrationTokens", () => {
  it.effect(
    "only asks for connections that are near expiry and not already failing",
    Effect.fn(function* () {
      const { layer, queries } = harness();

      yield* RefreshIntegrationTokens.run({}, Option.none()).pipe(Effect.provide(layer));

      const [query] = queries;
      const where = query?.where as { tokenExpiresAt: { lte: Date } } | undefined;

      expect(query?.where).toMatchObject({ refreshFailedAt: null });
      expect(where?.tokenExpiresAt.lte).toBeInstanceOf(Date);
      expect(query?.select).toStrictEqual({ memberId: true, provider: true });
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

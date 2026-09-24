import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect, Layer, Ref } from "effect";
import { Composio } from "#services/composio/index";
import { syncWorkspaceComposio } from "#services/workspaceIntegrations/composioLink";

const ORG_ID = "organization-1";
const INTEGRATION_ID = "workspace-integration-1";

type Calls = Ref.Ref<ReadonlyArray<string>>;

const harness = (calls: Calls) =>
  Layer.mergeAll(
    Layer.succeed(Composio, {
      connectedAccounts: {
        initiate: () =>
          Ref.update(calls, (seen) => [...seen, "initiate"]).pipe(
            Effect.as({ id: "connected-account-1" }),
          ),
        patchBearerToken: () => Ref.update(calls, (seen) => [...seen, "patchBearerToken"]),
      },
    } as unknown as Composio),
    Layer.succeed(PrismaService, {
      workspaceIntegration: {
        update: () => Ref.update(calls, (seen) => [...seen, "recordComposioAccount"]),
      },
    } as unknown as PrismaService),
  );

describe("syncWorkspaceComposio", () => {
  it.effect("leaves Composio alone for a provider it does not serve", () =>
    Effect.gen(function* () {
      const calls: Calls = yield* Ref.make<ReadonlyArray<string>>([]);

      yield* syncWorkspaceComposio({
        orgId: ORG_ID,
        provider: "Granola",
        integrationId: INTEGRATION_ID,
        composioConnectedAccountId: null,
        accessToken: "granola-workspace-key",
      }).pipe(Effect.provide(harness(calls)));

      expect(yield* Ref.get(calls)).toStrictEqual([]);
    }),
  );

  it.effect("still links a Composio account for an OAuth provider", () =>
    Effect.gen(function* () {
      const calls: Calls = yield* Ref.make<ReadonlyArray<string>>([]);

      yield* syncWorkspaceComposio({
        orgId: ORG_ID,
        provider: "Linear",
        integrationId: INTEGRATION_ID,
        composioConnectedAccountId: "connected-account-1",
        accessToken: "linear-access",
      }).pipe(Effect.provide(harness(calls)));

      expect(yield* Ref.get(calls)).toStrictEqual(["patchBearerToken"]);
    }),
  );
});

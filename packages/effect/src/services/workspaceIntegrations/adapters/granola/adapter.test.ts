import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { getWorkspaceAdapter } from "#services/workspaceIntegrations/adapters/getAdapter";
import { GranolaWorkspaceAdapter } from "#services/workspaceIntegrations/adapters/granola/adapter";

describe("GranolaWorkspaceAdapter", () => {
  it.effect("is the adapter Granola picks, and it neither refreshes nor reconciles", () =>
    Effect.gen(function* () {
      expect(getWorkspaceAdapter("Granola")).toBe(GranolaWorkspaceAdapter);
      expect(yield* GranolaWorkspaceAdapter.needsRefresh()).toBe(false);
      expect(yield* GranolaWorkspaceAdapter.reconcileWebhook()).toStrictEqual({ reconciled: 0 });
    }),
  );

  it.effect("fails the OAuth and refresh entry points as misconfigured", () =>
    Effect.gen(function* () {
      const authorize = yield* Effect.flip(GranolaWorkspaceAdapter.buildAuthorizeUrl());
      const complete = yield* Effect.flip(GranolaWorkspaceAdapter.complete());
      const refresh = yield* Effect.flip(GranolaWorkspaceAdapter.refreshUnderLock());

      expect(authorize.cause._tag).toBe("IntegrationAdapterMisconfiguredCause");
      expect(complete.cause._tag).toBe("IntegrationAdapterMisconfiguredCause");
      expect(refresh.cause._tag).toBe("IntegrationAdapterMisconfiguredCause");
    }),
  );
});

import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect, Layer } from "effect";
import { AnalyticsService } from "#services/analytics/index";
import {
  clearWorkspaceRefreshFailure,
  recordWorkspaceRefreshFailure,
  UNAUTHENTICATED_REFRESH_REASON,
} from "#services/workspaceIntegrations/persist";

const ORG_ID = "org-reintersect";
const MEMBER_ID = "member-bruno";
const USER_ID = "user-bruno";

interface Capture {
  readonly event: string;
  readonly properties: Record<string, unknown>;
}

interface StubOptions {
  readonly captures: Array<Capture>;
  readonly owner?: unknown;
  readonly stamped?: number;
  readonly updates: Array<unknown>;
}

const stubLayer = ({
  captures,
  owner = { id: MEMBER_ID, userId: USER_ID },
  stamped = 1,
  updates,
}: StubOptions) =>
  Layer.mergeAll(
    Layer.succeed(PrismaService, {
      workspaceIntegration: {
        updateMany: (call: unknown) => {
          updates.push(call);

          return Effect.succeed({ count: stamped });
        },
      },
      member: { findFirst: () => Effect.succeed(owner) },
    } as unknown as PrismaService),
    Layer.succeed(AnalyticsService, {
      forSubject: () => ({
        capture: (event: string, properties: Record<string, unknown>) =>
          Effect.sync(() => {
            captures.push({ event, properties });
          }),
      }),
    } as never),
  );

const recordWith = (reason: string, options: StubOptions) =>
  recordWorkspaceRefreshFailure({ orgId: ORG_ID, provider: "Linear", reason }).pipe(
    Effect.provide(stubLayer(options)),
  );

describe("recordWorkspaceRefreshFailure", () => {
  it.effect("asks the workspace to reconnect when the provider rejected the grant", () =>
    Effect.gen(function* () {
      const captures: Array<Capture> = [];

      yield* recordWith("IntegrationProviderRejectedGrantCause", { captures, updates: [] });

      expect(captures).toHaveLength(1);
      expect(captures[0]?.event).toBe("connection_refresh_failed");
      expect(captures[0]?.properties).toMatchObject({
        toolkit_slug: "linear",
        scope: "workspace",
        reason: "reauthentication_required",
      });
    }),
  );

  it.effect("asks the workspace to reconnect when the API will not accept the token", () =>
    Effect.gen(function* () {
      const captures: Array<Capture> = [];

      yield* recordWith(UNAUTHENTICATED_REFRESH_REASON, { captures, updates: [] });

      expect(captures[0]?.properties).toMatchObject({ reason: "reauthentication_required" });
    }),
  );

  it.effect("reports anything else as the provider being unavailable", () =>
    Effect.gen(function* () {
      const captures: Array<Capture> = [];

      yield* recordWith("IntegrationFailedToExecuteRequestCause", { captures, updates: [] });

      expect(captures[0]?.properties).toMatchObject({ reason: "provider_unavailable" });
    }),
  );

  it.effect("stamps only a connection that was still healthy and stays quiet otherwise", () =>
    Effect.gen(function* () {
      const captures: Array<Capture> = [];
      const updates: Array<unknown> = [];

      yield* recordWith("IntegrationProviderRejectedGrantCause", {
        captures,
        stamped: 0,
        updates,
      });

      expect(updates[0]).toMatchObject({
        where: { organizationId: ORG_ID, provider: "Linear", refreshFailedAt: null },
      });
      expect(captures).toHaveLength(0);
    }),
  );

  it.effect("keeps quiet when the workspace has no owner to attribute the failure to", () =>
    Effect.gen(function* () {
      const captures: Array<Capture> = [];

      yield* recordWith("IntegrationProviderRejectedGrantCause", {
        captures,
        owner: null,
        updates: [],
      });

      expect(captures).toHaveLength(0);
    }),
  );
});

describe("clearWorkspaceRefreshFailure", () => {
  it.effect("lifts lost access from a connection that answered again", () =>
    Effect.gen(function* () {
      const captures: Array<Capture> = [];
      const updates: Array<unknown> = [];

      yield* clearWorkspaceRefreshFailure({ orgId: ORG_ID, provider: "Linear" }).pipe(
        Effect.provide(stubLayer({ captures, updates })),
      );

      expect(updates).toHaveLength(1);
      expect(updates[0]).toStrictEqual({
        where: { organizationId: ORG_ID, provider: "Linear", refreshFailedAt: { not: null } },
        data: { refreshFailedAt: null },
      });
      expect(captures).toStrictEqual([]);
    }),
  );

  it.effect("touches nothing when the connection was never marked as lost", () =>
    Effect.gen(function* () {
      const captures: Array<Capture> = [];
      const updates: Array<unknown> = [];

      yield* clearWorkspaceRefreshFailure({ orgId: ORG_ID, provider: "Linear" }).pipe(
        Effect.provide(stubLayer({ captures, stamped: 0, updates })),
      );

      expect(captures).toStrictEqual([]);
    }),
  );
});

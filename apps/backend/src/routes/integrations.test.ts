import type { BeginWorkspaceIntegrationOptions } from "@reintersect/effect/services";
import { describe, expect, it } from "@effect/vitest";
import { Integrations, WorkspaceIntegrations } from "@reintersect/effect/services";
import { type Context, Effect, Layer } from "effect";
import { CurrentPaid, Paid } from "#middleware/paid/definition";
import { IntegrationsRPCLive } from "#routes/integrations";
import { IntegrationsRPC } from "#rpc";

const paidFor = (role: string) =>
  new Paid({
    paid: true,
    org: { id: "org_1", name: "Reintersect" },
    member: {
      id: "member_1",
      role,
      userId: "user_1",
      organizationId: "org_1",
      createdAt: new Date(0),
    },
    session: { userId: "user_1", activeOrganizationId: "org_1" },
    user: { id: "user_1", email: "owner@example.com" },
  });

const stubLayers = (onBegin: (call: BeginWorkspaceIntegrationOptions) => void) =>
  Layer.mergeAll(
    Layer.succeed(Integrations, {
      listForMember: () => Effect.succeed([]),
    } as unknown as Context.Tag.Service<typeof Integrations>),
    Layer.succeed(WorkspaceIntegrations, {
      begin: (call: BeginWorkspaceIntegrationOptions) => {
        onBegin(call);

        return Effect.succeed({ authorizeUrl: "https://github.com/apps/test/installations/new" });
      },
    } as unknown as Context.Tag.Service<typeof WorkspaceIntegrations>),
  );

const runBegin = (role: string, onBegin: (call: BeginWorkspaceIntegrationOptions) => void) =>
  IntegrationsRPC.accessHandler("BeginWorkspaceIntegration").pipe(
    Effect.flatMap((handler) =>
      (
        handler as unknown as (payload: {
          provider: string;
        }) => Effect.Effect<{ authorizeUrl: string }, { _tag: string }>
      )({ provider: "Github" }),
    ),
    Effect.provide(IntegrationsRPCLive.pipe(Layer.provide(stubLayers(onBegin)))),
    Effect.provideService(CurrentPaid, paidFor(role)),
  );

describe("integrations.beginWorkspaceIntegration", () => {
  it.effect("lets an owner begin a workspace integration for their org", () =>
    Effect.gen(function* () {
      const calls: BeginWorkspaceIntegrationOptions[] = [];

      const result = yield* runBegin("owner", (call) => calls.push(call));

      expect(result.authorizeUrl).toContain("installations/new");
      expect(calls).toStrictEqual([
        { orgId: "org_1", memberId: "member_1", provider: "Github", returnTo: null },
      ]);
    }),
  );

  it.effect("lets an admin begin a workspace integration", () =>
    Effect.gen(function* () {
      const calls: BeginWorkspaceIntegrationOptions[] = [];

      yield* runBegin("admin", (call) => calls.push(call));

      expect(calls).toHaveLength(1);
    }),
  );

  it.effect("refuses a plain member before touching the provider", () =>
    Effect.gen(function* () {
      const calls: BeginWorkspaceIntegrationOptions[] = [];

      const error = yield* runBegin("member", (call) => calls.push(call)).pipe(Effect.flip);

      expect(error._tag).toBe("UnauthorizedError");
      expect(calls).toHaveLength(0);
    }),
  );
});

import type { ComposioConnections } from "./catalogTypes";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Option } from "effect";
import { RedisClientService } from "#services/redis";
import { RedisTestLayer } from "#testFixtures/redis";
import { connectionStateKey } from "./catalogConnections";
import {
  clearConnectorAuthFailure,
  connectorHealthKey,
  readToolkitHealth,
  recordConnectorAuthFailure,
} from "./health";

const actor = { memberId: "member1", orgId: "org1" };

const connectionsWith = (personalAccountId: string): ComposioConnections =>
  new Map([
    [
      "linear",
      {
        toolkit: "linear",
        authType: "both" as const,
        personalAccountId: Option.some(personalAccountId),
        workspaceAccountId: Option.some("ca_workspace"),
      },
    ],
  ]);

const healthOf = (personalAccountId: string) =>
  readToolkitHealth({
    actor,
    connections: connectionsWith(personalAccountId),
    toolkits: ["linear"],
  }).pipe(Effect.map((health) => health.get("linear")));

describe("connector health", () => {
  it("shares its key format with the execute-side writer", () => {
    expect(connectorHealthKey({ actor, toolkit: "linear", scope: "personal" })).toBe(
      "reintersect::connected-tools::health::{org1}::member1::linear",
    );
    expect(connectorHealthKey({ actor, toolkit: "linear", scope: "workspace" })).toBe(
      "reintersect::connected-tools::health::{org1}::workspace::linear",
    );
  });

  it.effect("marks the failing scope unhealthy until the member reconnects", () =>
    Effect.gen(function* () {
      yield* recordConnectorAuthFailure({
        actor,
        toolkit: "linear",
        scope: "personal",
        connectedAccountId: "ca_old",
        reason: "unauthorized",
      });

      expect(yield* healthOf("ca_old")).toEqual({ user: false, workspace: true });
      expect(yield* healthOf("ca_new")).toEqual({ user: true, workspace: true });

      yield* clearConnectorAuthFailure({ actor, toolkit: "linear", scope: "personal" });

      expect(yield* healthOf("ca_old")).toEqual({ user: true, workspace: true });
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.effect("drops the cached connection state and flags a connection Composio no longer has", () =>
    Effect.gen(function* () {
      const redis = yield* RedisClientService;

      const key = connectionStateKey({ actor, scope: "workspace" });
      yield* redis.set(key, JSON.stringify([{ id: "ca_workspace", toolkit: "linear" }]));
      yield* recordConnectorAuthFailure({
        actor,
        toolkit: "linear",
        scope: "workspace",
        connectedAccountId: "ca_workspace",
        reason: "missing",
      });

      expect(yield* redis.has(key)).toBe(false);
      expect(yield* healthOf("ca_personal")).toEqual({ user: true, workspace: false });
    }).pipe(Effect.provide(RedisTestLayer)),
  );
});

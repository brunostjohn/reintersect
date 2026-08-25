import { describe, expect, it } from "@effect/vitest";
import { Effect, Option } from "effect";
import {
  clearWorkspaceSetupSession,
  findWorkspaceSetupSession,
  putWorkspaceSetupSession,
  readWorkspaceSetupSession,
} from "#services/workspaceIntegrations/setupSession";
import { RedisTestLayer } from "#testFixtures/redis";

const SESSION = {
  orgId: "org_workspace_test",
  memberId: "mem_workspace_test",
  provider: "Github",
  returnTo: null,
} as const;

describe("workspace setup sessions", () => {
  it.live("round-trips a session keyed by its state value", () =>
    Effect.gen(function* () {
      const state = `state-${Date.now()}-roundtrip`;

      yield* putWorkspaceSetupSession({ state, ...SESSION });

      const found = yield* findWorkspaceSetupSession(state);
      expect(Option.getOrNull(found)).toStrictEqual(SESSION);

      const read = yield* readWorkspaceSetupSession(state);
      expect(read.orgId).toBe(SESSION.orgId);

      yield* clearWorkspaceSetupSession(state);

      const afterClear = yield* findWorkspaceSetupSession(state);
      expect(Option.isNone(afterClear)).toBe(true);
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.live("reports an unknown state as absent when finding and as a failure when reading", () =>
    Effect.gen(function* () {
      const state = `state-${Date.now()}-unknown`;

      const found = yield* findWorkspaceSetupSession(state);
      expect(Option.isNone(found)).toBe(true);

      const error = yield* readWorkspaceSetupSession(state).pipe(Effect.flip);
      expect(error.cause._tag).toBe("IntegrationSetupStateNotFoundCause");
    }).pipe(Effect.provide(RedisTestLayer)),
  );
});

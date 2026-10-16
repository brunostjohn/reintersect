import { describe, expect, it } from "@effect/vitest";
import { Effect, Record } from "effect";
import { beforeEach, vi } from "vitest";
import { loadIntegrationAgentTools } from "./toolset";

const loaders = vi.hoisted(() => ({ blocks: vi.fn() }));

vi.mock("#memory/flag", () => ({
  evaluateOrganizationFlag: () => Effect.succeed(true),
}));

vi.mock("./blockTools", () => ({ loadIntegrationBlockTools: loaders.blocks }));

const user = { memberId: "member-1", orgId: "org-1", userId: "user-1" };

const load = () =>
  loadIntegrationAgentTools({
    user,
    mode: "unattended",
    insertHost: { kind: "reply", circleId: "circle-1", conversationId: "post-1" },
  }).pipe(Effect.map(Record.keys)) as unknown as Effect.Effect<ReadonlyArray<string>>;

beforeEach(() => {
  loaders.blocks.mockReset();
  loaders.blocks.mockReturnValue(
    Effect.succeed({ integration_action_acme_deploy_rollback: { description: "Roll back" } }),
  );
});

describe("loadIntegrationAgentTools", () => {
  it.effect("offers app block tools and leaves MCP connector tools to the connected tools", () =>
    Effect.gen(function* () {
      expect(yield* load()).toEqual(["integration_action_acme_deploy_rollback"]);
      expect(loaders.blocks).toHaveBeenCalledWith(
        expect.objectContaining({ user, mode: "unattended" }),
      );
    }),
  );

  it.effect("continues without block tools when they fail to load", () =>
    Effect.gen(function* () {
      loaders.blocks.mockReturnValue(Effect.dieMessage("The app registry is down"));

      expect(yield* load()).toEqual([]);
    }),
  );
});

import type { McpPrincipal } from "#mcp/types";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Duration, Effect, Layer, TestClock } from "effect";
import { MCP_ACTIVITY_THROTTLE, recordActivity } from "#mcp/utils/recordActivity";

const NOW = 1_787_313_600_000;

interface UpdateManyCall {
  readonly where: Record<string, unknown>;
  readonly data: Record<string, unknown>;
}

const principal = (overrides: Partial<McpPrincipal> = {}): McpPrincipal => ({
  userId: "user_1",
  clientId: "client_claude",
  clientName: "claude-code",
  clientVersion: "2.1.4",
  sessionId: null,
  tokenId: null,
  scopes: "",
  protocolVersion: null,
  clientUserAgent: null,
  vendorClient: null,
  apiKeyAccess: null,
  allowedTools: null,
  workspace: null,
  ...overrides,
});

const prismaStub = (calls: UpdateManyCall[]) =>
  Layer.succeed(PrismaService, {
    mcpWorkspaceSelection: {
      updateMany: (call: UpdateManyCall) =>
        Effect.sync(() => {
          calls.push(call);

          return { count: 1 };
        }),
    },
  } as unknown as PrismaService);

const run = (target: McpPrincipal, calls: UpdateManyCall[]) =>
  recordActivity(target).pipe(Effect.provide(prismaStub(calls)));

describe("recordActivity", () => {
  it.effect(
    "stamps the connection and only touches rows older than the throttle",
    Effect.fn(function* () {
      const calls: UpdateManyCall[] = [];

      yield* TestClock.setTime(NOW);
      yield* run(principal(), calls);

      expect(calls).toStrictEqual([
        {
          where: {
            userId: "user_1",
            clientId: "client_claude",
            OR: [
              { lastUsedAt: null },
              { lastUsedAt: { lt: new Date(NOW - Duration.toMillis(MCP_ACTIVITY_THROTTLE)) } },
            ],
          },
          data: {
            lastUsedAt: new Date(NOW),
            clientName: "claude-code",
            clientVersion: "2.1.4",
          },
        },
      ]);
    }),
  );

  it.effect(
    "leaves stored labels alone when the request carries none",
    Effect.fn(function* () {
      const calls: UpdateManyCall[] = [];

      yield* TestClock.setTime(NOW);
      yield* run(principal({ clientName: null, clientVersion: "   " }), calls);

      expect(calls[0]?.data).toStrictEqual({
        lastUsedAt: new Date(NOW),
        clientName: undefined,
        clientVersion: undefined,
      });
    }),
  );

  it.effect(
    "caps an over-long client label",
    Effect.fn(function* () {
      const calls: UpdateManyCall[] = [];

      yield* TestClock.setTime(NOW);
      yield* run(principal({ clientName: "c".repeat(500) }), calls);

      expect(calls[0]?.data.clientName).toBe("c".repeat(128));
    }),
  );

  it.effect(
    "surfaces a database failure as a DbError",
    Effect.fn(function* () {
      const failing = Layer.succeed(PrismaService, {
        mcpWorkspaceSelection: {
          updateMany: () => Effect.fail(new Error("connection reset")),
        },
      } as unknown as PrismaService);

      yield* TestClock.setTime(NOW);

      const error = yield* recordActivity(principal()).pipe(Effect.provide(failing), Effect.flip);

      expect(error._tag).toBe("DbError");
    }),
  );
});

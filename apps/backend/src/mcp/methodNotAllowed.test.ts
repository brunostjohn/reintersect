import { HttpLayerRouter } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { McpDeleteNotAllowed, McpGetNotAllowed } from "#mcp/methodNotAllowed";

const TestRoutes = Layer.mergeAll(HttpLayerRouter.addAll([McpGetNotAllowed, McpDeleteNotAllowed]));

const runRequest = Effect.fn("mcp.methodNotAllowed.testRequest")(function* (request: Request) {
  return yield* Effect.acquireUseRelease(
    Effect.sync(() => HttpLayerRouter.toWebHandler(TestRoutes, { disableLogger: true })),
    ({ handler }) => Effect.promise(() => handler(request)),
    ({ dispose }) => Effect.promise(dispose),
  );
});

describe("MCP method fallbacks", () => {
  it.effect("answers 405 with the allowed method for SSE probes", () =>
    Effect.gen(function* () {
      const response = yield* runRequest(new Request("http://localhost/mcp", { method: "GET" }));

      expect(response.status).toBe(405);
      expect(response.headers.get("allow")).toBe("POST");
    }),
  );

  it.effect("answers 405 for session termination requests", () =>
    Effect.gen(function* () {
      const response = yield* runRequest(new Request("http://localhost/mcp", { method: "DELETE" }));

      expect(response.status).toBe(405);
      expect(response.headers.get("allow")).toBe("POST");
    }),
  );
});

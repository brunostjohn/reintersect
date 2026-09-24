import { HttpLayerRouter } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { BackgroundJobs } from "@reintersect/background-jobs";
import { Context, Effect } from "effect";
import { vi } from "vitest";
import { AgentAttachmentRoutes } from "#routes/agentAttachments";
import { AgentAttachments } from "#services/agentAttachments";

vi.mock("#services/agentAttachments", async () => {
  const effect = await import("effect");
  return { AgentAttachments: effect.Context.GenericTag("AgentAttachmentRouteTest") };
});

const requestContent = (location: string, authenticated = true) =>
  Effect.acquireUseRelease(
    Effect.sync(() =>
      HttpLayerRouter.toWebHandler(HttpLayerRouter.addAll(AgentAttachmentRoutes), {
        disableLogger: true,
      }),
    ),
    ({ handler }) =>
      Effect.promise(() =>
        handler(
          new Request("https://api.test/agent-attachments/file-one/content?final=true"),
          Context.make(AgentAttachments, {
            authenticate: () =>
              authenticated ? Effect.succeed({}) : Effect.fail({ _tag: "UnauthorizedError" }),
            content: () => Effect.succeed(location),
          } as never).pipe(Context.add(BackgroundJobs, {} as never)),
        ),
      ),
    ({ dispose }) => Effect.promise(dispose),
  );

describe("attachment content redirect caching", () => {
  it.effect("does not cache provisional or final redirects across the storage handoff", () =>
    Effect.gen(function* () {
      const provisional = yield* requestContent("https://storage.test/unfinished/file-one");
      const final = yield* requestContent("https://storage.test/final/file-one");

      expect(provisional.status).toBe(302);
      expect(provisional.headers.get("cache-control")).toBe("private, no-store");
      expect(provisional.headers.get("location")).toBe("https://storage.test/unfinished/file-one");
      expect(final.status).toBe(302);
      expect(final.headers.get("cache-control")).toBe("private, no-store");
      expect(final.headers.get("location")).toBe("https://storage.test/final/file-one");
    }),
  );

  it.effect("still rejects unauthenticated final-marked requests", () =>
    Effect.gen(function* () {
      const response = yield* requestContent("https://storage.test/final/file-one", false);

      expect(response.status).toBe(403);
      expect(response.headers.has("location")).toBe(false);
    }),
  );
});

const requestDownload = (query: string) =>
  Effect.acquireUseRelease(
    Effect.sync(() =>
      HttpLayerRouter.toWebHandler(HttpLayerRouter.addAll(AgentAttachmentRoutes), {
        disableLogger: true,
      }),
    ),
    ({ handler }) =>
      Effect.promise(() =>
        handler(
          new Request(`https://api.test/agent-attachments/file-one/download${query}`, {
            method: "POST",
          }),
          Context.make(AgentAttachments, {
            authenticate: () => Effect.succeed({}),
            download: (options: { id: string; variant: string | undefined }) =>
              Effect.succeed({ id: options.id, variant: options.variant ?? null }),
          } as never).pipe(Context.add(BackgroundJobs, {} as never)),
        ),
      ),
    ({ dispose }) => Effect.promise(dispose),
  );

describe("attachment download variant", () => {
  it.effect("forwards the jpeg variant to the service", () =>
    Effect.gen(function* () {
      const response = yield* requestDownload("?variant=jpeg");
      const body = yield* Effect.promise(() => response.json());

      expect(response.status).toBe(200);
      expect(body).toEqual({ id: "file-one", variant: "jpeg" });
    }),
  );

  it.effect("requests the original without a variant", () =>
    Effect.gen(function* () {
      const response = yield* requestDownload("");
      const body = yield* Effect.promise(() => response.json());

      expect(body).toEqual({ id: "file-one", variant: null });
    }),
  );

  it.effect("rejects an unknown variant", () =>
    Effect.gen(function* () {
      const response = yield* requestDownload("?variant=png");

      expect(response.status).toBe(400);
    }),
  );
});

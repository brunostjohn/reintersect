import { Headers, HttpLayerRouter } from "@effect/platform";
import { beforeEach, describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { VercelSandbox } from "@reintersect/effect/services";
import { ConfigProvider, Effect, Layer } from "effect";
import { vi } from "vitest";
import { authorizePreview } from "#previews/authorize";
import { PreviewRoutes } from "#routes/previews";
import { BetterAuth } from "#services/betterAuth";

const mocks = vi.hoisted(() => ({ getSession: vi.fn() }));

vi.mock("#auth/index", () => ({ auth: { api: { getSession: mocks.getSession } } }));
vi.mock("#utils", async () => {
  const { Effect: MockEffect } = await import("effect");

  return {
    extractHeaders: (headers: Record<string, string>) =>
      MockEffect.succeed(new globalThis.Headers(headers)),
  };
});

const HOSTNAME = "3000-app-workspace-abc123.previews.reintersect.com";
const SOURCE = "https://4000-api-workspace-abc123.previews.reintersect.com";
const configuration = ConfigProvider.fromMap(
  new Map([
    ["PREVIEW_PROXY_ROOT", "previews.reintersect.com"],
    ["PREVIEW_PROXY_SERVICE_SECRET", "service-test-secret"],
  ]),
);

const preview = {
  id: "preview-1",
  repositoryId: "repo-1",
  port: 3000,
  protocol: "http",
  state: "Active",
  commandId: "command-1",
  runtimeSessionId: "runtime-1",
  personalEnvironmentIncluded: false,
  sandbox: {
    id: "sandbox-1",
    state: "Running",
    conversationId: "conversation-1",
    conversation: { organizationId: "preview-workspace" },
    runtimeSessionId: "runtime-1",
    previewGatewayOrigin: "https://gateway.vercel.run",
    previewIdleUntil: new Date(30 * 60 * 1000),
    previewMaxUntil: new Date(8 * 60 * 60 * 1000),
    secret: { ingressSecret: "sandbox-test-secret" },
  },
};

const repositoryless = { ...preview, repositoryId: null };

interface FixtureOptions {
  readonly config?: ConfigProvider.ConfigProvider;
  readonly record?: unknown;
  readonly member?: boolean;
  readonly access?: boolean;
  readonly source?: boolean;
}

const fixtures = (options: FixtureOptions = {}) => {
  const membership = vi.fn(() =>
    Effect.succeed(options.member === false ? null : { id: "member-1" }),
  );
  const access = vi.fn(() => Effect.succeed(options.access === false ? 0 : 1));
  const records = vi.fn(() =>
    Effect.succeed(
      (options.record === undefined ? preview : options.record) as typeof preview | null,
    ),
  );
  const registered = vi.fn(() =>
    Effect.succeed([{ port: 3000, protocol: "http", hostname: HOSTNAME }]),
  );
  const source = vi.fn(() => Effect.succeed(options.source === false ? 0 : 1));
  const layer = Layer.mergeAll(
    BetterAuth.Default,
    Layer.setConfigProvider(options.config ?? configuration),
    Layer.succeed(PrismaService, {
      member: { findFirst: membership },
      memberAgentConversation: { count: access },
      memberAgentConversationCodingPreview: {
        count: source,
        findMany: registered,
        findUnique: records,
      },
    } as unknown as PrismaService),
    Layer.succeed(VercelSandbox, {} as VercelSandbox),
  );

  return { layer, membership, access, records, source, registered };
};

beforeEach(() => {
  mocks.getSession.mockReset();
  mocks.getSession.mockResolvedValue({
    session: { expiresAt: new Date(60 * 60 * 1000), activeOrganizationId: "different-workspace" },
    user: { id: "user-1" },
  });
});

describe("preview authorization", () => {
  it.effect(
    "rechecks permissions and the live session on repeated requests to the same preview",
    () =>
      Effect.gen(function* () {
        const fixture = fixtures();
        const request = authorizePreview(
          { hostname: HOSTNAME, origin: null, purpose: "request" },
          Headers.empty,
        ).pipe(Effect.provide(fixture.layer));

        expect((yield* request).status).toBe("authorized");
        fixture.access.mockImplementation(() => Effect.succeed(0));
        expect(yield* request).toStrictEqual({ status: "unavailable", reason: "forbidden" });
        mocks.getSession.mockResolvedValue(null);
        expect((yield* request).status).toBe("login");
        expect(mocks.getSession).toHaveBeenCalledTimes(3);
        expect(fixture.records).toHaveBeenCalledTimes(3);
        expect(fixture.registered).toHaveBeenCalledOnce();
      }),
  );

  it.effect(
    "uses a live session and membership in the preview workspace before returning the secret",
    () => {
      const fixture = fixtures();

      return Effect.gen(function* () {
        const result = yield* authorizePreview(
          { hostname: HOSTNAME, origin: null, purpose: "request" },
          Headers.fromInput({ cookie: "better-auth.session_token=session" }),
        );

        expect(result).toMatchObject({
          status: "authorized",
          target: { secret: "sandbox-test-secret", port: 3000 },
        });
        expect(mocks.getSession).toHaveBeenCalledWith(
          expect.objectContaining({ query: { disableCookieCache: true } }),
        );
        expect(fixture.membership).toHaveBeenCalledWith({
          where: { userId: "user-1", organizationId: "preview-workspace", deactivated: false },
          select: { id: true },
        });
        expect(fixture.access).toHaveBeenCalledWith(
          expect.objectContaining({
            where: expect.objectContaining({
              organizationId: "preview-workspace",
              AND: [expect.objectContaining({ deletedAt: null, OR: expect.any(Array) })],
            }),
          }),
        );
      }).pipe(Effect.provide(fixture.layer));
    },
  );

  it.effect(
    "denies missing membership or revoked conversation access without loading credentials",
    () =>
      Effect.forEach(
        [
          { member: false },
          { access: false },
          { record: repositoryless, member: false },
          { record: repositoryless, access: false },
        ],
        (options) => {
          const fixture = fixtures(options);

          return authorizePreview(
            { hostname: HOSTNAME, origin: null, purpose: "request" },
            Headers.empty,
          ).pipe(
            Effect.tap((result) =>
              Effect.sync(() => {
                expect(result).toStrictEqual({ status: "unavailable", reason: "forbidden" });
                expect(fixture.registered).not.toHaveBeenCalled();
              }),
            ),
            Effect.provide(fixture.layer),
          );
        },
      ),
  );

  it.effect("rejects a foreign preview origin before returning login or a session failure", () => {
    const fixture = fixtures({ source: false });
    mocks.getSession.mockRejectedValue(new Error("Session lookup failed"));

    return authorizePreview(
      { hostname: HOSTNAME, origin: SOURCE, purpose: "request" },
      Headers.empty,
    ).pipe(
      Effect.tap((result) =>
        Effect.sync(() => {
          expect(result).toStrictEqual({ status: "unavailable", reason: "forbidden" });
          expect(mocks.getSession).not.toHaveBeenCalled();
          expect(fixture.source).toHaveBeenCalledWith({
            where: {
              hostname: new URL(SOURCE).hostname,
              sandbox: { conversationId: "conversation-1" },
            },
          });
        }),
      ),
      Effect.provide(fixture.layer),
    );
  });

  it.effect("answers same-conversation preflight without a session or secret", () => {
    const fixture = fixtures();

    return authorizePreview(
      { hostname: HOSTNAME, origin: SOURCE, purpose: "preflight" },
      Headers.empty,
    ).pipe(
      Effect.tap((result) =>
        Effect.sync(() => {
          expect(result).toStrictEqual({ status: "preflight", allowedOrigin: SOURCE });
          expect(mocks.getSession).not.toHaveBeenCalled();
          expect(fixture.registered).not.toHaveBeenCalled();
        }),
      ),
      Effect.provide(fixture.layer),
    );
  });

  it.effect("requires current privacy when a preview included personal environment", () => {
    const fixture = fixtures({
      record: { ...preview, personalEnvironmentIncluded: true },
      access: false,
    });

    return authorizePreview(
      { hostname: HOSTNAME, origin: null, purpose: "request" },
      Headers.empty,
    ).pipe(
      Effect.tap((result) =>
        Effect.sync(() => {
          expect(result).toStrictEqual({ status: "unavailable", reason: "forbidden" });
          expect(fixture.access).toHaveBeenCalledWith(
            expect.objectContaining({
              where: expect.objectContaining({
                AND: expect.arrayContaining([
                  {
                    hasMultipleParticipants: false,
                    sharedWithMembers: { none: {} },
                    sharedWithCircles: { none: {} },
                  },
                ]),
              }),
            }),
          );
          expect(fixture.registered).not.toHaveBeenCalled();
        }),
      ),
      Effect.provide(fixture.layer),
    );
  });

  it.effect("keeps routing after the owning command exits", () => {
    const fixture = fixtures({ record: { ...preview, commandId: null } });

    return authorizePreview(
      { hostname: HOSTNAME, origin: null, purpose: "request" },
      Headers.empty,
    ).pipe(
      Effect.tap((result) =>
        Effect.sync(() => {
          expect(result).toMatchObject({
            status: "authorized",
            target: { secret: "sandbox-test-secret", port: 3000 },
          });
        }),
      ),
      Effect.provide(fixture.layer),
    );
  });

  it.effect(
    "conceals credentials after stop, expiry, a replaced runtime session or a missing gateway secret",
    () =>
      Effect.forEach(
        [
          { ...preview, state: "Stopped" },
          { ...preview, runtimeSessionId: null },
          { ...preview, runtimeSessionId: "runtime-0" },
          { ...preview, sandbox: { ...preview.sandbox, previewMaxUntil: new Date(0) } },
          { ...preview, sandbox: { ...preview.sandbox, previewIdleUntil: new Date(0) } },
          { ...preview, sandbox: { ...preview.sandbox, secret: null } },
        ],
        (record) => {
          const fixture = fixtures({ record });

          return authorizePreview(
            { hostname: HOSTNAME, origin: null, purpose: "request" },
            Headers.empty,
          ).pipe(
            Effect.tap((result) =>
              Effect.sync(() => {
                expect(result.status).toBe("unavailable");
                expect(fixture.registered).not.toHaveBeenCalled();
              }),
            ),
            Effect.provide(fixture.layer),
          );
        },
      ),
  );

  it.effect("returns the existing auth page for a missing or expired platform session", () => {
    const fixture = fixtures();
    mocks.getSession.mockResolvedValue(null);

    return authorizePreview(
      { hostname: HOSTNAME, origin: null, purpose: "request" },
      Headers.empty,
    ).pipe(
      Effect.tap((result) =>
        Effect.sync(() => {
          expect(result).toStrictEqual({ status: "login" });
          expect(fixture.registered).not.toHaveBeenCalled();
        }),
      ),
      Effect.provide(fixture.layer),
    );
  });

  it.effect("requires service authentication for control endpoints", () => {
    const fixture = fixtures();
    const localDev = fixtures({
      config: ConfigProvider.fromMap(
        new Map([
          ["PREVIEW_PROXY_ROOT", "previews.reintersect.com"],
          ["PREVIEW_PROXY_SERVICE_SECRET", "service-test-secret"],
          ["APP_STAGE", "local-dev"],
        ]),
      ),
    });
    const routes = HttpLayerRouter.addAll(PreviewRoutes).pipe(Layer.provideMerge(fixture.layer));
    const localDevRoutes = HttpLayerRouter.addAll(PreviewRoutes).pipe(
      Layer.provideMerge(localDev.layer),
    );

    return Effect.acquireUseRelease(
      Effect.sync(() => vi.stubGlobal("COMMIT_SHORT_SHA", "a".repeat(40))),
      () =>
        Effect.acquireUseRelease(
          Effect.sync(() => HttpLayerRouter.toWebHandler(routes, { disableLogger: true })),
          ({ handler }) =>
            Effect.gen(function* () {
              const rejected = yield* Effect.promise(() =>
                handler(
                  new Request("https://api.reintersect.com/internal/previews/authorize", {
                    method: "POST",
                  }),
                ),
              );
              const ready = yield* Effect.promise(() =>
                handler(
                  new Request("https://api.reintersect.com/internal/previews/ready", {
                    headers: { authorization: "Bearer service-test-secret" },
                  }),
                ),
              );

              const hidden = yield* Effect.promise(() =>
                handler(
                  new Request("https://api.reintersect.com/internal/previews/registry", {
                    headers: { authorization: "Bearer service-test-secret" },
                  }),
                ),
              );

              expect(rejected.status).toBe(401);
              expect(ready.status).toBe(200);
              expect(yield* Effect.promise(() => ready.json())).toStrictEqual({
                releaseSha: "a".repeat(40),
                contractVersion: 1,
              });
              expect(hidden.status).toBe(404);

              yield* Effect.acquireUseRelease(
                Effect.sync(() =>
                  HttpLayerRouter.toWebHandler(localDevRoutes, { disableLogger: true }),
                ),
                (local) =>
                  Effect.gen(function* () {
                    const registry = yield* Effect.promise(() =>
                      local.handler(
                        new Request("https://api.reintersect.com/internal/previews/registry", {
                          headers: { authorization: "Bearer service-test-secret" },
                        }),
                      ),
                    );

                    expect(registry.status).toBe(200);
                    expect(yield* Effect.promise(() => registry.json())).toStrictEqual({
                      hostnames: [HOSTNAME],
                    });
                  }),
                ({ dispose }) => Effect.promise(dispose),
              );
            }),
          ({ dispose }) => Effect.promise(dispose),
        ),
      () => Effect.sync(() => vi.unstubAllGlobals()),
    );
  });
});

import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { PREVIEW_IDLE_LEASE_MS } from "@reintersect/effect/previewUrls";
import { VercelSandbox, VercelSandboxTimedOutError } from "@reintersect/effect/services";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import { renewPreviewLease } from "#previews/lease";

const lease = {
  sandboxId: "sandbox-1",
  sandboxName: "provider-sandbox-1",
  runtimeSessionId: "session-1",
  idleUntil: new Date(60_000),
  maxUntil: new Date(8 * 60 * 60 * 1000),
};
const releasedLease = {
  where: { id: "sandbox-1", previewIdleUntil: new Date(PREVIEW_IDLE_LEASE_MS) },
  data: { previewIdleUntil: lease.idleUntil },
};

interface FixtureOptions {
  readonly claimed?: boolean;
  readonly sessionId?: string;
  readonly failure?: boolean;
  readonly concurrentDeadline?: number;
}

const fixtures = (options: FixtureOptions = {}) => {
  const update = vi.fn((_request: unknown) => ({ count: options.claimed === false ? 0 : 1 }));
  const failure = new VercelSandboxTimedOutError({
    message: "Timed out",
    operation: "sandbox.extendTimeout",
  });
  const extend = vi.fn(() => (options.failure ? Effect.fail(failure) : Effect.void));
  const get = vi.fn(() =>
    Effect.succeed({
      runtimeSession: Effect.succeed({ id: options.sessionId ?? "session-1", status: "running" }),
      extendTimeout: extend,
    }),
  );
  const layer = Layer.mergeAll(
    Layer.succeed(PrismaService, {
      memberAgentConversationCodingSandbox: {
        updateMany: (args: unknown) => Effect.sync(() => update(args)),
        count: () => Effect.succeed(1),
        findFirst: () =>
          Effect.succeed(
            options.concurrentDeadline === undefined
              ? null
              : {
                  previewIdleUntil: new Date(options.concurrentDeadline),
                  previewMaxUntil: lease.maxUntil,
                },
          ),
      },
    } as unknown as PrismaService),
    Layer.succeed(VercelSandbox, { getSandboxWithoutResume: get } as unknown as VercelSandbox),
  );

  return { update, get, extend, failure, layer };
};

describe("preview lease renewal", () => {
  it.effect("extends only the observed running generation and idle deadline", () => {
    const fixture = fixtures();

    return renewPreviewLease(lease).pipe(
      Effect.tap((deadline) =>
        Effect.sync(() => {
          expect(deadline).toBe(PREVIEW_IDLE_LEASE_MS);
          expect(fixture.update).toHaveBeenCalledWith({
            where: {
              id: "sandbox-1",
              state: "Running",
              runtimeSessionId: "session-1",
              previewIdleUntil: { equals: lease.idleUntil, gt: new Date(0) },
              previewMaxUntil: { gt: new Date(0) },
            },
            data: { previewIdleUntil: new Date(PREVIEW_IDLE_LEASE_MS) },
          });
          expect(fixture.get).toHaveBeenCalledWith("provider-sandbox-1");
          expect(fixture.extend).toHaveBeenCalledWith(PREVIEW_IDLE_LEASE_MS);
          expect(fixture.update).toHaveBeenCalledOnce();
        }),
      ),
      Effect.provide(fixture.layer),
    );
  });

  it.effect("does not contact or resume a sandbox when stopping won the lease comparison", () => {
    const fixture = fixtures({ claimed: false });

    return renewPreviewLease(lease).pipe(
      Effect.tap((deadline) =>
        Effect.sync(() => {
          expect(deadline).toBeNull();
          expect(fixture.get).not.toHaveBeenCalled();
        }),
      ),
      Effect.provide(fixture.layer),
    );
  });

  it.effect("shares the winning lease when another concurrent request already renewed it", () => {
    const fixture = fixtures({ claimed: false, concurrentDeadline: PREVIEW_IDLE_LEASE_MS });

    return renewPreviewLease(lease).pipe(
      Effect.tap((deadline) =>
        Effect.sync(() => {
          expect(deadline).toBe(PREVIEW_IDLE_LEASE_MS);
          expect(fixture.get).not.toHaveBeenCalled();
        }),
      ),
      Effect.provide(fixture.layer),
    );
  });

  it.effect(
    "releases the claimed lease without extending when the provider session changed",
    () => {
      const fixture = fixtures({ sessionId: "new-session" });

      return renewPreviewLease(lease).pipe(
        Effect.tap((deadline) =>
          Effect.sync(() => {
            expect(deadline).toBeNull();
            expect(fixture.extend).not.toHaveBeenCalled();
            expect(fixture.update).toHaveBeenCalledTimes(2);
            expect(fixture.update).toHaveBeenLastCalledWith(releasedLease);
          }),
        ),
        Effect.provide(fixture.layer),
      );
    },
  );

  it.effect("propagates a provider failure after releasing the claimed lease", () => {
    const fixture = fixtures({ failure: true });

    return renewPreviewLease(lease).pipe(
      Effect.flip,
      Effect.tap((error) =>
        Effect.sync(() => {
          expect(error).toEqual(fixture.failure);
          expect(fixture.update).toHaveBeenCalledTimes(2);
          expect(fixture.update).toHaveBeenLastCalledWith(releasedLease);
        }),
      ),
      Effect.provide(fixture.layer),
    );
  });

  it.effect("caps extensions at the actual provider-session deadline", () => {
    const fixture = fixtures();

    return renewPreviewLease({ ...lease, maxUntil: new Date(120_000) }).pipe(
      Effect.tap((deadline) =>
        Effect.sync(() => {
          expect(deadline).toBe(120_000);
          expect(fixture.extend).toHaveBeenCalledWith(120_000);
        }),
      ),
      Effect.provide(fixture.layer),
    );
  });

  it.effect("coalesces subresource traffic while the current lease remains fresh", () => {
    const fixture = fixtures();

    return renewPreviewLease({ ...lease, idleUntil: new Date(PREVIEW_IDLE_LEASE_MS) }).pipe(
      Effect.tap((deadline) =>
        Effect.sync(() => {
          expect(deadline).toBe(PREVIEW_IDLE_LEASE_MS);
          expect(fixture.update).not.toHaveBeenCalled();
          expect(fixture.get).not.toHaveBeenCalled();
        }),
      ),
      Effect.provide(fixture.layer),
    );
  });
});

import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  TERMINAL_IDLE_LEASE_MS,
  TERMINAL_LEASE_REAUTHORIZE_MS,
} from "@reintersect/effect/codingTerminal";
import { PREVIEW_IDLE_LEASE_MS } from "@reintersect/effect/previewUrls";
import { VercelSandbox, VercelSandboxTimedOutError } from "@reintersect/effect/services";
import { Effect, Layer, TestClock } from "effect";
import { vi } from "vitest";
import { renewSandboxLease } from "#sandboxLeases/renew";

const lease = {
  kind: "preview" as const,
  sandboxId: "sandbox-1",
  sandboxName: "provider-sandbox-1",
  runtimeSessionId: "session-1",
  idleUntil: new Date(60_000),
  maxUntil: new Date(8 * 60 * 60 * 1000),
};
const terminalLease = { ...lease, kind: "terminal" as const, idleUntil: null };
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
  const concurrent =
    options.concurrentDeadline === undefined ? null : new Date(options.concurrentDeadline);
  const layer = Layer.mergeAll(
    Layer.succeed(PrismaService, {
      memberAgentConversationCodingSandbox: {
        updateMany: (args: unknown) => Effect.sync(() => update(args)),
        count: () => Effect.succeed(1),
        findFirst: () =>
          Effect.succeed(
            concurrent === null
              ? null
              : {
                  previewIdleUntil: concurrent,
                  terminalIdleUntil: concurrent,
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

    return renewSandboxLease(lease).pipe(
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

    return renewSandboxLease(lease).pipe(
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

    return renewSandboxLease(lease).pipe(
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

      return renewSandboxLease(lease).pipe(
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

    return renewSandboxLease(lease).pipe(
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

    return renewSandboxLease({ ...lease, maxUntil: new Date(120_000) }).pipe(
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

    return renewSandboxLease({ ...lease, idleUntil: new Date(PREVIEW_IDLE_LEASE_MS) }).pipe(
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

describe("terminal lease renewal", () => {
  it.effect("claims the first terminal lease from an empty column", () => {
    const fixture = fixtures();

    return renewSandboxLease(terminalLease).pipe(
      Effect.tap((deadline) =>
        Effect.sync(() => {
          expect(deadline).toBe(TERMINAL_IDLE_LEASE_MS);
          expect(fixture.update).toHaveBeenCalledWith({
            where: {
              id: "sandbox-1",
              state: "Running",
              runtimeSessionId: "session-1",
              terminalIdleUntil: { equals: null },
              previewMaxUntil: { gt: new Date(0) },
            },
            data: { terminalIdleUntil: new Date(TERMINAL_IDLE_LEASE_MS) },
          });
          expect(fixture.extend).toHaveBeenCalledWith(TERMINAL_IDLE_LEASE_MS);
          expect(fixture.update).toHaveBeenCalledOnce();
        }),
      ),
      Effect.provide(fixture.layer),
    );
  });

  it.effect("renews an expired but unclaimed terminal lease on a running sandbox", () => {
    const fixture = fixtures();
    const expired = new Date(60_000);

    return Effect.gen(function* () {
      yield* TestClock.adjust("2 minutes");

      const deadline = yield* renewSandboxLease({ ...terminalLease, idleUntil: expired });

      expect(deadline).toBe(120_000 + TERMINAL_IDLE_LEASE_MS);
      expect(fixture.update).toHaveBeenCalledWith({
        where: {
          id: "sandbox-1",
          state: "Running",
          runtimeSessionId: "session-1",
          terminalIdleUntil: { equals: expired },
          previewMaxUntil: { gt: new Date(120_000) },
        },
        data: { terminalIdleUntil: new Date(120_000 + TERMINAL_IDLE_LEASE_MS) },
      });
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("releases the terminal lease when the provider session changed", () => {
    const fixture = fixtures({ sessionId: "new-session" });

    return renewSandboxLease(terminalLease).pipe(
      Effect.tap((deadline) =>
        Effect.sync(() => {
          expect(deadline).toBeNull();
          expect(fixture.extend).not.toHaveBeenCalled();
          expect(fixture.update).toHaveBeenLastCalledWith({
            where: { id: "sandbox-1", terminalIdleUntil: new Date(TERMINAL_IDLE_LEASE_MS) },
            data: { terminalIdleUntil: null },
          });
        }),
      ),
      Effect.provide(fixture.layer),
    );
  });

  it.effect("caps the terminal lease at the runtime session maximum", () => {
    const fixture = fixtures();

    return renewSandboxLease({ ...terminalLease, maxUntil: new Date(120_000) }).pipe(
      Effect.tap((deadline) =>
        Effect.sync(() => {
          expect(deadline).toBe(120_000);
          expect(fixture.extend).toHaveBeenCalledWith(120_000);
        }),
      ),
      Effect.provide(fixture.layer),
    );
  });

  it.effect("keeps a terminal lease inside its own reauthorization window without writing", () => {
    const fixture = fixtures();
    const fresh = new Date(TERMINAL_IDLE_LEASE_MS - TERMINAL_LEASE_REAUTHORIZE_MS);

    return renewSandboxLease({ ...terminalLease, idleUntil: fresh }).pipe(
      Effect.tap((deadline) =>
        Effect.sync(() => {
          expect(deadline).toBe(fresh.getTime());
          expect(fixture.update).not.toHaveBeenCalled();
          expect(fixture.get).not.toHaveBeenCalled();
        }),
      ),
      Effect.provide(fixture.layer),
    );
  });

  it.effect("shares a terminal lease another socket already renewed", () => {
    const fixture = fixtures({ claimed: false, concurrentDeadline: TERMINAL_IDLE_LEASE_MS });

    return renewSandboxLease(terminalLease).pipe(
      Effect.tap((deadline) =>
        Effect.sync(() => {
          expect(deadline).toBe(TERMINAL_IDLE_LEASE_MS);
          expect(fixture.get).not.toHaveBeenCalled();
        }),
      ),
      Effect.provide(fixture.layer),
    );
  });
});

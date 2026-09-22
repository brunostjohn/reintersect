import type { VercelSandboxInstance } from "@reintersect/effect/services";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Fiber, Option, Ref, TestClock } from "effect";
import { previewReady } from "./codingPreviewReadiness";

const stubWrapper = (exitCode: number, calls: Ref.Ref<ReadonlyArray<string>>) =>
  ({
    executeCommand: ({ command }: { command: string }) =>
      Ref.update(calls, (current) => [...current, command]).pipe(
        Effect.as({ exitCode, stdout: "", stderr: "", output: "" }),
      ),
  }) as unknown as VercelSandboxInstance;

const probe = (exitCode: number, attempts?: number) =>
  Effect.gen(function* () {
    const calls = yield* Ref.make<ReadonlyArray<string>>([]);

    const running = yield* Effect.fork(
      previewReady({
        wrapper: stubWrapper(exitCode, calls),
        port: 5173,
        protocol: "http",
        attempts,
      }),
    );

    yield* Effect.repeatN(TestClock.adjust("1 second"), 20);

    return { readiness: yield* Fiber.join(running), calls: yield* Ref.get(calls) };
  });

describe("preview readiness", () => {
  it.effect("reports a ready listener after a single loopback probe", () =>
    Effect.gen(function* () {
      const { readiness, calls } = yield* probe(0);

      expect(readiness).toStrictEqual(Option.none());
      expect(calls).toHaveLength(1);
      expect(calls[0]).toContain("curl --silent --insecure");
      expect(calls[0]).toContain("http://127.0.0.1:5173/");
    }),
  );

  it.effect("retries a refused connection for every configured attempt", () =>
    Effect.gen(function* () {
      const { readiness, calls } = yield* probe(7);

      expect(readiness).toStrictEqual(Option.some("connection_refused"));
      expect(calls).toHaveLength(8);
    }),
  );

  it.effect("retries a timeout and reports it", () =>
    Effect.gen(function* () {
      const { readiness, calls } = yield* probe(28, 3);

      expect(readiness).toStrictEqual(Option.some("timeout"));
      expect(calls).toHaveLength(3);
    }),
  );

  it.effect("short-circuits a TLS mismatch without retrying", () =>
    Effect.gen(function* () {
      const { readiness, calls } = yield* probe(35);

      expect(readiness).toStrictEqual(Option.some("tls_failed"));
      expect(calls).toHaveLength(1);
    }),
  );

  it.effect("probes once when a single attempt is requested", () =>
    Effect.gen(function* () {
      const { readiness, calls } = yield* probe(7, 1);

      expect(readiness).toStrictEqual(Option.some("connection_refused"));
      expect(calls).toHaveLength(1);
    }),
  );
});

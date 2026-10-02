import type {
  VercelSandboxCommandOptions,
  VercelSandboxCommandResult,
  VercelSandboxInstance,
} from "@reintersect/effect/services";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { PREVIEW_GATEWAY_PORT } from "@reintersect/effect/previewUrls";
import { Effect, Fiber, Layer, Ref, TestClock } from "effect";
import {
  ensurePreviewGateway,
  PREVIEW_GATEWAY_PATH,
  PREVIEW_GATEWAY_SOCKET_PATH,
} from "./codingPreviewGateway";

const INGRESS_SECRET = "test-ingress-secret";

interface FixtureOptions {
  readonly answering: boolean;
  readonly startable: boolean;
}

const probeResult = (exitCode: number): VercelSandboxCommandResult => ({
  commandId: "probe",
  exitCode,
  output: "",
  stderr: "",
  stdout: "",
});

const fixture = ({ answering, startable }: FixtureOptions) =>
  Effect.gen(function* () {
    const listening = yield* Ref.make(answering);
    const started = yield* Ref.make<ReadonlyArray<VercelSandboxCommandOptions>>([]);
    const probes = yield* Ref.make<ReadonlyArray<string>>([]);
    const exposed = yield* Ref.make<ReadonlyArray<ReadonlyArray<number>>>([]);

    const wrapper = {
      ensurePorts: (ports: ReadonlyArray<number>) =>
        Ref.update(exposed, (calls) => [...calls, ports]),
      executeCommand: ({ command }: { readonly command: string }) =>
        Ref.update(probes, (calls) => [...calls, command]).pipe(
          Effect.zipRight(Ref.get(listening)),
          Effect.map((answers) => probeResult(answers ? 0 : 1)),
        ),
      startCommand: (options: VercelSandboxCommandOptions) =>
        Ref.update(started, (calls) => [...calls, options]).pipe(
          Effect.zipRight(Ref.set(listening, startable)),
        ),
    } as unknown as VercelSandboxInstance;
    const prisma = Layer.succeed(PrismaService, {
      memberAgentConversationCodingSandboxSecret: {
        createMany: () => Effect.succeed({ count: 0 }),
        findUniqueOrThrow: () => Effect.succeed({ ingressSecret: INGRESS_SECRET }),
      },
    } as unknown as PrismaService);
    const ensure = ensurePreviewGateway({ sandboxId: "sandbox", wrapper }).pipe(
      Effect.provide(prisma),
    );

    return { ensure, started, probes, exposed };
  });

describe("ensurePreviewGateway", () => {
  it.scoped("starts the baked Node gateway with its secret and control socket", () =>
    Effect.gen(function* () {
      const test = yield* fixture({ answering: false, startable: true });

      yield* test.ensure;
      const probes = yield* Ref.get(test.probes);

      expect(yield* Ref.get(test.started)).toStrictEqual([
        {
          command: "node",
          args: [PREVIEW_GATEWAY_PATH],
          environment: {
            REINTERSECT_PREVIEW_SECRET: INGRESS_SECRET,
            REINTERSECT_PREVIEW_GATEWAY_SOCKET: PREVIEW_GATEWAY_SOCKET_PATH,
          },
          ownership: "background",
        },
      ]);
      expect(PREVIEW_GATEWAY_PATH).toBe("/opt/reintersect/runtime/preview-gateway.mjs");
      expect(PREVIEW_GATEWAY_SOCKET_PATH).toBe(
        "/reintersect/sandbox/.reintersect/preview-gateway/control.sock",
      );
      expect(yield* Ref.get(test.exposed)).toStrictEqual([[PREVIEW_GATEWAY_PORT]]);
      expect(probes).toHaveLength(2);
      expect(probes[0]).toContain(`http://127.0.0.1:${PREVIEW_GATEWAY_PORT}/`);
      expect(probes[0]).toMatch(/= 403$/u);
    }),
  );

  it.scoped("does not start another gateway when the probe already answers 403", () =>
    Effect.gen(function* () {
      const test = yield* fixture({ answering: true, startable: true });

      yield* test.ensure;

      expect(yield* Ref.get(test.started)).toStrictEqual([]);
      expect(yield* Ref.get(test.probes)).toHaveLength(1);
    }),
  );

  it.scoped("fails with PREVIEW_UNAVAILABLE after bounded readiness probes", () =>
    Effect.gen(function* () {
      const test = yield* fixture({ answering: false, startable: false });

      const fiber = yield* Effect.fork(test.ensure.pipe(Effect.flip));
      yield* TestClock.adjust("1 minute");
      const error = yield* Fiber.join(fiber);

      expect(error).toMatchObject({
        code: "PREVIEW_UNAVAILABLE",
        message: "The managed preview gateway did not become ready.",
      });
      expect(yield* Ref.get(test.started)).toHaveLength(1);
      expect(yield* Ref.get(test.probes)).toHaveLength(10);
    }),
  );
});

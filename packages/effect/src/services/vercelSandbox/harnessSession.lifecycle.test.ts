import type { Sandbox as SdkSandbox } from "@vercel/sandbox";
import { Tracer as OtelTracer } from "@effect/opentelemetry";
import { describe, expect, it } from "@effect/vitest";
import {
  InMemorySpanExporter,
  NodeTracerProvider,
  SimpleSpanProcessor,
} from "@opentelemetry/sdk-trace-node";
import {
  Context,
  Effect,
  Exit,
  Fiber,
  FiberRef,
  FiberRefs,
  HashMap,
  Layer,
  Logger,
  Option,
  Redacted,
  Tracer,
} from "effect";
import { makeHarnessSandboxSession } from "./harnessSession";

interface LogMessage {
  readonly stream: "stderr" | "stdout";
  readonly data: string;
}

const TurnPayload = Context.GenericTag<object>("test/harness-turn-payload");

const makeSandbox = () => {
  const output = Promise.withResolvers<ReadableStreamDefaultController<LogMessage>>();
  const stream = new ReadableStream<LogMessage>({ start: output.resolve });
  const state = { readers: 0, spawned: 0, killed: 0 };
  const native = {
    name: "sandbox",
    routes: [],
    currentSession: () => ({ cwd: "/workspace", networkPolicy: "allow-all" }),
    runCommand: () => {
      state.spawned += 1;

      return Promise.resolve({
        logs: async function* () {
          state.readers += 1;

          try {
            for await (const message of stream) yield message;
          } finally {
            state.readers -= 1;
          }
        },
        wait: () => Promise.resolve({ exitCode: 0 }),
        kill: () => {
          state.killed += 1;

          return Promise.resolve();
        },
      });
    },
  } as unknown as SdkSandbox;

  return { native, state, output: output.promise };
};

const open = (native: SdkSandbox) =>
  makeHarnessSandboxSession(native, {
    credential: Redacted.make("fixture-credential"),
    environment: {},
    workingDirectory: "/workspace",
    logAnnotations: { conversationId: "conversation" },
  });

const drain = (stream: ReadableStream<Uint8Array>) => new Response(stream).text();

describe("harness bridge log lifetime", () => {
  for (const [outcome, completion] of [
    ["success", Effect.void],
    ["failure", Effect.fail("fixture failure")],
    ["interruption", Effect.interrupt],
  ] as const) {
    it.scopedLive(
      `keeps one reader across turns after ${outcome}, without retaining turn context`,
      () =>
        Effect.gen(function* () {
          const exporter = new InMemorySpanExporter();
          const provider = new NodeTracerProvider({
            spanProcessors: [new SimpleSpanProcessor(exporter)],
          });
          const telemetry = OtelTracer.layerWithoutOtelTracer.pipe(
            Layer.provide(
              Layer.succeed(OtelTracer.OtelTracer, provider.getTracer("harness-lifecycle-test")),
            ),
          );
          yield* Effect.addFinalizer(() => Effect.promise(() => provider.shutdown()));

          const fixture = makeSandbox();
          const output = yield* Effect.promise(() => fixture.output);
          yield* Effect.addFinalizer(() =>
            Effect.sync(() => {
              if (fixture.state.readers > 0) output.close();
            }),
          );

          const rootsBefore = yield* Fiber.roots;
          const turnRef = yield* FiberRef.make("clean").pipe(Effect.scoped);

          const lines: Array<string> = [];
          const traces: Array<string> = [];
          const turnTraces: Array<string> = [];
          const drains: Array<Promise<string>> = [];
          const received = Promise.withResolvers<void>();
          const logger = Logger.make(({ message, context, annotations }) => {
            const [label, fields] = message as readonly [string, { readonly line?: string }];
            if (label !== "The harness bridge wrote to stderr") return;

            expect(
              Context.getOption(
                FiberRefs.getOrDefault(context, FiberRef.currentContext),
                TurnPayload,
              ),
            ).toEqual(Option.none());
            expect(FiberRefs.getOrDefault(context, turnRef)).toBe("clean");
            expect(HashMap.has(annotations, "turnOnly")).toBe(false);
            expect(HashMap.get(annotations, "conversationId")).toEqual(Option.some("conversation"));

            const span = Context.getOption(
              FiberRefs.getOrDefault(context, FiberRef.currentContext),
              Tracer.ParentSpan,
            );
            traces.push(Option.getOrThrow(span).traceId);
            lines.push(fields.line ?? "");
            if (lines.length === 2) received.resolve();
          });

          const result = yield* Effect.gen(function* () {
            turnTraces.push((yield* Effect.currentSpan).traceId);

            const { session } = yield* open(fixture.native);
            const spawned = yield* Effect.promise(() => session.spawn({ command: "bridge" }));

            drains.push(drain(spawned.stdout), drain(spawned.stderr));
            yield* completion;
          }).pipe(
            Effect.provideService(TurnPayload, { bytes: new Uint8Array(1024 * 1024) }),
            Effect.locally(turnRef, "first turn"),
            Effect.annotateLogs({ turnOnly: "first turn" }),
            Effect.withSpan("originating-turn"),
            Effect.provide(Layer.merge(telemetry, Logger.replace(Logger.defaultLogger, logger))),
            Effect.scoped,
            Effect.exit,
          );

          expect(Exit.isSuccess(result)).toBe(outcome === "success");
          expect(fixture.state.readers).toBe(1);

          output.enqueue({ stream: "stderr", data: "between turns\n" });

          yield* open(fixture.native).pipe(Effect.scoped);

          output.enqueue({ stream: "stderr", data: "resumed turn\n" });
          yield* Effect.promise(() => received.promise);

          expect(lines).toEqual(["between turns", "resumed turn"]);
          expect(new Set(traces).size).toBe(1);
          expect(traces.some((trace) => turnTraces.includes(trace))).toBe(false);
          expect(fixture.state).toEqual({ readers: 1, spawned: 1, killed: 0 });

          const readers = (yield* Fiber.roots).filter((fiber) => !rootsBefore.includes(fiber));

          expect(readers).toHaveLength(2);
          output.close();

          yield* Effect.forEach(readers, Fiber.await);

          expect(fixture.state.readers).toBe(0);
          const finished = exporter.getFinishedSpans();
          const spawn = finished.filter(
            ({ name }) => name === "vercelSandbox.harnessSession.spawn",
          );
          const watcher = finished.filter(
            ({ name }) => name === "vercelSandbox.harnessSession.watchStderr",
          );

          expect(spawn).toHaveLength(1);
          expect(watcher).toHaveLength(1);
          expect(spawn[0]?.parentSpanContext).toBeUndefined();
          expect(watcher[0]?.spanContext().traceId).toBe(spawn[0]?.spanContext().traceId);
          expect(yield* Effect.promise(() => Promise.all(drains))).toEqual([
            "",
            "between turns\nresumed turn\n",
          ]);
        }),
    );
  }
});

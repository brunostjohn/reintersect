import type { HarnessV1, HarnessV1PromptTurnOptions, HarnessV1Session } from "@ai-sdk/harness";
import type { Experimental_SandboxSession } from "@ai-sdk/provider-utils";
import { describe, expect, it } from "@effect/vitest";
import { Deferred, Effect, Either, Exit, Fiber } from "effect";
import { HarnessAgent } from "./harnessAgent";

type SessionOverrides = Partial<Omit<HarnessV1Session, "sessionId" | "isResume">>;

interface FakeHarnessOptions {
  readonly startFailure?: Error;
  readonly session?: SessionOverrides;
}

const sandboxSession = {
  description: "fake sandbox",
  defaultWorkingDirectory: "/workspace",
  run: () => Promise.resolve({ exitCode: 0, stdout: "", stderr: "" }),
} as unknown as Experimental_SandboxSession;

const rejects = (message: string) => () => Promise.reject(new Error(message));

const recordTurns = Effect.gen(function* () {
  const started = yield* Deferred.make<void>();
  const signals: Array<AbortSignal> = [];

  const doPromptTurn = (options: HarnessV1PromptTurnOptions) => {
    const signal = options.abortSignal ?? AbortSignal.abort();

    signals.push(signal);
    Deferred.unsafeDone(started, Exit.void);

    return Promise.resolve({
      submitToolResult: () => Promise.resolve(),
      done: new Promise<void>((resolve) => signal.addEventListener("abort", () => resolve())),
    });
  };

  return { started, doPromptTurn, aborted: () => signals.map((signal) => signal.aborted) };
});

const fakeHarness = ({ startFailure, session }: FakeHarnessOptions): HarnessV1 => ({
  specificationVersion: "harness-v1",
  harnessId: "fake",
  builtinTools: {},
  doStart: ({ sessionId }) =>
    startFailure === undefined
      ? Promise.resolve({
          sessionId,
          isResume: false,
          doPromptTurn: rejects("prompt failed"),
          doContinueTurn: rejects("continue failed"),
          doCompact: rejects("compact failed"),
          doSuspendTurn: rejects("suspend failed"),
          doDetach: rejects("detach failed"),
          doStop: rejects("stop failed"),
          doDestroy: rejects("destroy failed"),
          ...session,
        })
      : Promise.reject(startFailure),
});

const agentWith = (options: FakeHarnessOptions) =>
  new HarnessAgent({ harness: fakeHarness(options) });

const causeTag = <A, E extends { readonly cause: { readonly _tag: string } }, R>(
  effect: Effect.Effect<A, E, R>,
) =>
  Effect.either(effect).pipe(
    Effect.map(Either.match({ onLeft: (error) => error.cause._tag, onRight: () => "succeeded" })),
  );

describe("HarnessAgent", () => {
  it.effect("wraps a failed session start in the create session cause", () =>
    Effect.gen(function* () {
      const agent = agentWith({ startFailure: new Error("bridge never started") });

      expect(yield* causeTag(agent.createSession({ sandboxSession }))).toBe(
        "AIHarnessAgentCreateSessionErrorCause",
      );
    }),
  );

  it.effect("wraps a failed detach in the detach cause", () =>
    Effect.gen(function* () {
      const session = yield* agentWith({}).createSession({ sandboxSession });

      expect(yield* causeTag(session.detach)).toBe("AIHarnessAgentSessionDetachErrorCause");
    }),
  );

  it.effect("wraps turn failures in the steer, continue and stream causes", () =>
    Effect.gen(function* () {
      const agent = agentWith({});
      const session = yield* agent.createSession({ sandboxSession });

      expect(yield* causeTag(agent.steer({ session, text: "also check the tests" }))).toBe(
        "AIHarnessAgentSteerErrorCause",
      );
      expect(yield* causeTag(Effect.scoped(agent.continueStream({ session })))).toBe(
        "AIHarnessAgentContinueStreamErrorCause",
      );

      yield* session.destroy;

      expect(yield* causeTag(Effect.scoped(agent.stream({ session, prompt: "hello" })))).toBe(
        "AIHarnessAgentStreamErrorCause",
      );
    }),
  );

  it.effect("aborts the turn when the calling scope closes", () =>
    Effect.gen(function* () {
      const turns = yield* recordTurns;
      const agent = agentWith({ session: { doPromptTurn: turns.doPromptTurn } });
      const session = yield* agent.createSession({ sandboxSession });

      const abortedWhileOpen = yield* Effect.scoped(
        agent.stream({ session, prompt: "hello" }).pipe(Effect.map(turns.aborted)),
      );

      expect(abortedWhileOpen).toEqual([false]);
      expect(turns.aborted()).toEqual([true]);
    }),
  );

  it.effect("aborts the turn when the calling fiber is interrupted", () =>
    Effect.gen(function* () {
      const turns = yield* recordTurns;
      const agent = agentWith({ session: { doPromptTurn: turns.doPromptTurn } });
      const session = yield* agent.createSession({ sandboxSession });

      const fiber = yield* Effect.fork(
        Effect.scoped(Effect.zipRight(agent.stream({ session, prompt: "hello" }), Effect.never)),
      );

      yield* Deferred.await(turns.started);
      yield* Fiber.interrupt(fiber);

      expect(turns.aborted()).toEqual([true]);
    }),
  );
});

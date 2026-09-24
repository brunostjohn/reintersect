import type { SearchAnswer } from "@reintersect/backend/schema";
import { Effect } from "effect";
import { flushSync } from "svelte";
import { afterEach, assert, beforeEach, describe, expect, it, vi } from "vitest";
import { loadQuestionGate } from "$lib/search/questionGate.svelte";
import { SEARCH_DWELL_MS } from "$lib/search/state.svelte";
import { useSearchAnswer } from "./useSearchAnswer.svelte";

const QUESTION = "who owns billing and invoicing";
const SHORT_QUESTION = "who owns billing";
const GRAMMAR_QUESTION = "what's the deploy command";
const LATER_QUESTION = "who owns billing and invoicing after the migration";
const REQUEST_FAILED = { _tag: "SearchAnswerRequestFailed" } as const;

const mocks = vi.hoisted(() => ({ searchAnswer: vi.fn() }));

vi.mock("$lib/effect", async () => {
  const { Effect: effect } = await import("effect");

  return {
    APIClient: effect.succeed({ Search: { searchAnswer: mocks.searchAnswer } }),
    ReintersectClientRuntime: { runPromise: effect.runPromise },
  };
});

const answerFor = (query: string): SearchAnswer => ({
  answer: `Billing sits with the platform circle, for ${query}.`,
  citations: [],
  modelProvider: "AnthropicClaudeCode",
  promptVersion: "search-answer-1",
  latencyMs: 820,
});

const mountStore = (initial: { enabled?: boolean; query?: string } = {}) => {
  const inputs = $state({ enabled: initial.enabled ?? true, query: initial.query ?? "" });
  const holder: { store?: ReturnType<typeof useSearchAnswer> } = {};
  const cleanup = $effect.root(() => {
    holder.store = useSearchAnswer({ enabled: () => inputs.enabled, query: () => inputs.query });
  });

  flushSync();
  assert(holder.store);

  return { cleanup, inputs, store: holder.store };
};

const settle = async (wait = SEARCH_DWELL_MS) => {
  await vi.advanceTimersByTimeAsync(wait);
  flushSync();
  await vi.advanceTimersByTimeAsync(0);
  flushSync();
};

beforeEach(() => {
  vi.useFakeTimers();
  mocks.searchAnswer.mockImplementation(({ payload }: { payload: { query: string } }) =>
    Effect.succeed(answerFor(payload.query)),
  );
});

afterEach(() => {
  vi.useRealTimers();
  mocks.searchAnswer.mockReset();
});

describe("useSearchAnswer", () => {
  it("asks a question typed before the grammar gate lands, once it lands", async () => {
    const mounted = mountStore();

    mounted.inputs.query = GRAMMAR_QUESTION;
    flushSync();
    await settle();

    expect(mocks.searchAnswer).not.toHaveBeenCalled();
    expect(mounted.store.state).toBe("hidden");

    await loadQuestionGate();
    flushSync();
    await settle();

    expect(mocks.searchAnswer).toHaveBeenCalledExactlyOnceWith({
      payload: { query: GRAMMAR_QUESTION },
    });
    expect(mounted.store.state).toBe("populated");
    mounted.cleanup();
  });

  it("asks once the query goes idle and shows the answer", async () => {
    const mounted = mountStore();

    mounted.inputs.query = QUESTION;
    flushSync();
    expect(mocks.searchAnswer).not.toHaveBeenCalled();

    await settle();

    expect(mocks.searchAnswer).toHaveBeenCalledExactlyOnceWith({ payload: { query: QUESTION } });
    expect(mounted.store.state).toBe("populated");
    expect(mounted.store.answer?.answer).toContain("platform circle");
    mounted.cleanup();
  });

  it("never asks for a query that does not read as a question", async () => {
    const mounted = mountStore();

    mounted.inputs.query = "billing";
    flushSync();
    await settle();

    expect(mocks.searchAnswer).not.toHaveBeenCalled();
    expect(mounted.store.state).toBe("hidden");

    mounted.inputs.query = "billing?";
    flushSync();
    await settle();

    expect(mocks.searchAnswer).not.toHaveBeenCalled();
    expect(mounted.store.state).toBe("hidden");

    mounted.inputs.query = "who owns";
    flushSync();
    await settle();

    expect(mocks.searchAnswer).not.toHaveBeenCalled();
    expect(mounted.store.state).toBe("hidden");
    mounted.cleanup();
  });

  it("asks for a three word question once the gate is ready", async () => {
    await loadQuestionGate();

    const mounted = mountStore();

    mounted.inputs.query = SHORT_QUESTION;
    flushSync();
    await settle();

    expect(mocks.searchAnswer).toHaveBeenCalledExactlyOnceWith({
      payload: { query: SHORT_QUESTION },
    });
    expect(mounted.store.state).toBe("populated");
    mounted.cleanup();
  });

  it("never asks while the feature is off", async () => {
    const mounted = mountStore({ enabled: false });

    mounted.inputs.query = QUESTION;
    flushSync();
    await settle();

    expect(mocks.searchAnswer).not.toHaveBeenCalled();
    expect(mounted.store.state).toBe("hidden");
    mounted.cleanup();
  });

  it("stays hidden when the backend has nothing to answer", async () => {
    mocks.searchAnswer.mockImplementation(() => Effect.void);
    const mounted = mountStore();

    mounted.inputs.query = QUESTION;
    flushSync();
    await settle();

    expect(mocks.searchAnswer).toHaveBeenCalledOnce();
    expect(mounted.store.state).toBe("hidden");
    expect(mounted.store.answer).toBeNull();
    mounted.cleanup();
  });

  it("surfaces a failed request and asks again on retry", async () => {
    mocks.searchAnswer.mockImplementation(() => Effect.fail(REQUEST_FAILED));
    const mounted = mountStore();

    mounted.inputs.query = QUESTION;
    flushSync();
    await settle();

    expect(mounted.store.state).toBe("error");

    mocks.searchAnswer.mockImplementation(({ payload }: { payload: { query: string } }) =>
      Effect.succeed(answerFor(payload.query)),
    );
    mounted.store.retry();
    await settle(0);

    expect(mocks.searchAnswer).toHaveBeenCalledTimes(2);
    expect(mounted.store.state).toBe("populated");
    mounted.cleanup();
  });

  it("drops the in-flight answer once the member types on", async () => {
    mocks.searchAnswer.mockImplementation(({ payload }: { payload: { query: string } }) =>
      payload.query === QUESTION ? Effect.never : Effect.succeed(answerFor(payload.query)),
    );
    const mounted = mountStore();

    mounted.inputs.query = QUESTION;
    flushSync();
    await settle();

    expect(mounted.store.state).toBe("loading");

    mounted.inputs.query = LATER_QUESTION;
    flushSync();
    await settle();

    expect(mocks.searchAnswer.mock.calls.map(([request]) => request.payload.query)).toEqual([
      QUESTION,
      LATER_QUESTION,
    ]);
    expect(mounted.store.state).toBe("populated");
    expect(mounted.store.answer?.answer).toContain(LATER_QUESTION);
    mounted.cleanup();
  });
});

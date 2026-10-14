import type { SearchAnswer } from "@reintersect/backend/schema";
import type { askSearchAnswer } from "./answerStream";
import { flushSync } from "svelte";
import { afterEach, assert, beforeEach, describe, expect, it, vi } from "vitest";
import { HYBRID_DEBOUNCE_MS } from "$lib/search/meiliQueries";
import { loadQuestionGate } from "$lib/search/questionGate.svelte";
import { useSearchAnswer } from "./useSearchAnswer.svelte";

const QUESTION = "who owns billing and invoicing";
const SHORT_QUESTION = "who owns billing";
const GRAMMAR_QUESTION = "what's the deploy command";
const LATER_QUESTION = "who owns billing and invoicing after the migration";

interface AskOptions {
  readonly query: string;
  readonly signal: AbortSignal;
  readonly onSources: () => void;
}

const mocks = vi.hoisted(() => ({ askSearchAnswer: vi.fn<typeof askSearchAnswer>() }));

vi.mock("./answerStream", () => ({ askSearchAnswer: mocks.askSearchAnswer }));

const answerFor = (query: string): SearchAnswer => ({
  answer: `Billing sits with the platform circle, for ${query}.`,
  citations: [],
  modelProvider: "AnthropicClaudeCode",
  promptVersion: "search-answer-1",
  latencyMs: 820,
});

const answered = ({ query, onSources }: AskOptions) => {
  onSources();

  return Promise.resolve(answerFor(query));
};

const untilAborted = ({ signal }: AskOptions) =>
  new Promise<never>((_, reject) => {
    signal.addEventListener("abort", () => reject(new DOMException("Replaced", "AbortError")));
  });

const askedQueries = () => mocks.askSearchAnswer.mock.calls.map(([options]) => options.query);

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

const settle = async (wait = HYBRID_DEBOUNCE_MS) => {
  await vi.advanceTimersByTimeAsync(wait);
  flushSync();
  await vi.advanceTimersByTimeAsync(0);
  flushSync();
};

beforeEach(() => {
  vi.useFakeTimers();
  mocks.askSearchAnswer.mockImplementation(answered);
});

afterEach(() => {
  vi.useRealTimers();
  mocks.askSearchAnswer.mockReset();
});

describe("useSearchAnswer", () => {
  it("asks a question typed before the grammar gate lands, once it lands", async () => {
    const mounted = mountStore();

    mounted.inputs.query = GRAMMAR_QUESTION;
    flushSync();
    await settle();

    expect(mocks.askSearchAnswer).not.toHaveBeenCalled();
    expect(mounted.store.state).toBe("hidden");

    await loadQuestionGate();
    flushSync();
    await settle();

    expect(askedQueries()).toEqual([GRAMMAR_QUESTION]);
    expect(mounted.store.state).toBe("populated");
    mounted.cleanup();
  });

  it("asks once the query settles, with the hybrid search, and shows the answer", async () => {
    const mounted = mountStore();

    mounted.inputs.query = QUESTION;
    flushSync();
    await vi.advanceTimersByTimeAsync(HYBRID_DEBOUNCE_MS - 1);
    flushSync();

    expect(mocks.askSearchAnswer).not.toHaveBeenCalled();

    await settle(1);

    expect(askedQueries()).toEqual([QUESTION]);
    expect(mounted.store.state).toBe("populated");
    expect(mounted.store.answer?.answer).toContain("platform circle");
    mounted.cleanup();
  });

  it("never asks for a query that does not read as a question", async () => {
    const mounted = mountStore();

    for (const query of ["billing", "billing?", "who owns"]) {
      mounted.inputs.query = query;
      flushSync();
      await settle();

      expect(mocks.askSearchAnswer).not.toHaveBeenCalled();
      expect(mounted.store.state).toBe("hidden");
    }

    mounted.cleanup();
  });

  it("asks for a three word question once the gate is ready", async () => {
    await loadQuestionGate();

    const mounted = mountStore();

    mounted.inputs.query = SHORT_QUESTION;
    flushSync();
    await settle();

    expect(askedQueries()).toEqual([SHORT_QUESTION]);
    expect(mounted.store.state).toBe("populated");
    mounted.cleanup();
  });

  it("never asks while the feature is off", async () => {
    const mounted = mountStore({ enabled: false });

    mounted.inputs.query = QUESTION;
    flushSync();
    await settle();

    expect(mocks.askSearchAnswer).not.toHaveBeenCalled();
    expect(mounted.store.state).toBe("hidden");
    mounted.cleanup();
  });

  it("stays hidden when the backend has nothing to answer", async () => {
    mocks.askSearchAnswer.mockImplementation(() => Promise.resolve(null));
    const mounted = mountStore();

    mounted.inputs.query = QUESTION;
    flushSync();
    await settle();

    expect(mocks.askSearchAnswer).toHaveBeenCalledOnce();
    expect(mounted.store.state).toBe("hidden");
    expect(mounted.store.answer).toBeNull();
    mounted.cleanup();
  });

  it("says an answer is on the way only once the backend found sources", async () => {
    const pending: { found?: () => void; finish?: (answer: SearchAnswer) => void } = {};

    mocks.askSearchAnswer.mockImplementation(
      ({ onSources }: AskOptions) =>
        new Promise<SearchAnswer>((resolve) => {
          pending.found = onSources;
          pending.finish = resolve;
        }),
    );
    const mounted = mountStore();

    mounted.inputs.query = QUESTION;
    flushSync();
    await settle();

    expect(mounted.store.state).toBe("loading");

    pending.found?.();
    flushSync();

    expect(mounted.store.state).toBe("answering");

    pending.finish?.(answerFor(QUESTION));
    await settle(0);

    expect(mounted.store.state).toBe("populated");
    mounted.cleanup();
  });

  it("surfaces a failed request and asks again on retry", async () => {
    mocks.askSearchAnswer.mockImplementation(() => Promise.reject(new Error("Unavailable")));
    const mounted = mountStore();

    mounted.inputs.query = QUESTION;
    flushSync();
    await settle();

    expect(mounted.store.state).toBe("error");

    mocks.askSearchAnswer.mockImplementation(answered);
    mounted.store.retry();
    await settle(0);

    expect(mocks.askSearchAnswer).toHaveBeenCalledTimes(2);
    expect(mounted.store.state).toBe("populated");
    mounted.cleanup();
  });

  it("drops the in-flight answer the moment the member types on", async () => {
    mocks.askSearchAnswer.mockImplementation((options: AskOptions) => {
      if (options.query !== QUESTION) return answered(options);

      options.onSources();

      return untilAborted(options);
    });
    const mounted = mountStore();

    mounted.inputs.query = QUESTION;
    flushSync();
    await settle();

    expect(mounted.store.state).toBe("answering");

    const [[first]] = mocks.askSearchAnswer.mock.calls as [[AskOptions]];

    mounted.inputs.query = LATER_QUESTION;
    flushSync();

    expect(first.signal.aborted).toBe(true);
    expect(mounted.store.state).not.toBe("answering");

    await settle();

    expect(askedQueries()).toEqual([QUESTION, LATER_QUESTION]);
    expect(mounted.store.state).toBe("populated");
    expect(mounted.store.answer?.answer).toContain(LATER_QUESTION);
    mounted.cleanup();
  });
});

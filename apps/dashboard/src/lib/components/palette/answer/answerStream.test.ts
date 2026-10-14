import type { SearchAnswer } from "@reintersect/backend/schema";
import type { Effect } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";
import { askSearchAnswer } from "./answerStream";

vi.mock("$lib/constants", () => ({ API_URL: "https://api.test" }));

vi.mock("$lib/product", () => ({ withProductHeader: <C>(client: C) => client }));

vi.mock("$lib/effect/askSearch", async () => {
  const { Effect: effect } = await import("effect");

  return {
    runSearch: <A>(search: Effect.Effect<A, unknown>, signal: AbortSignal) =>
      effect.runPromise(search, { signal }),
  };
});

const fetchMock = vi.fn<typeof fetch>();

vi.stubGlobal("fetch", fetchMock);

const QUESTION = "who owns billing";

const ANSWER: SearchAnswer = {
  answer: "Billing sits with the platform circle.",
  citations: [],
  modelProvider: "AnthropicClaudeCode",
  promptVersion: "search-answer-1",
  latencyMs: 820,
};

const frame = (event: unknown) => `data: ${JSON.stringify(event)}\n\n`;

const eventStream = (chunks: readonly string[]) =>
  new Response(
    new ReadableStream<Uint8Array>({
      start: (controller) => {
        const encoder = new TextEncoder();

        for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
        controller.close();
      },
    }),
    { status: 200, headers: { "content-type": "text/event-stream" } },
  );

const ask = (onSources = vi.fn()) =>
  askSearchAnswer({ query: QUESTION, signal: new AbortController().signal, onSources });

afterEach(() => {
  fetchMock.mockReset();
});

describe("askSearchAnswer", () => {
  it("posts the question, reports the sources, then returns the answer", async () => {
    fetchMock.mockResolvedValueOnce(
      eventStream([frame({ kind: "sources" }), ":\n\n", frame({ kind: "answer", answer: ANSWER })]),
    );
    const onSources = vi.fn();

    await expect(ask(onSources)).resolves.toEqual(ANSWER);

    const [url, init] = fetchMock.mock.calls[0] ?? [];

    expect(String(url)).toBe("https://api.test/search/answer/stream");
    expect(init?.method).toBe("POST");
    expect(init?.credentials).toBe("include");
    expect(new TextDecoder().decode(init?.body as Uint8Array)).toBe(
      JSON.stringify({ query: QUESTION }),
    );
    expect(onSources).toHaveBeenCalledOnce();
  });

  it("reads an answer frame split across chunks", async () => {
    const answerFrame = frame({ kind: "answer", answer: ANSWER });
    const middle = Math.floor(answerFrame.length / 2);

    fetchMock.mockResolvedValueOnce(
      eventStream([
        frame({ kind: "sources" }),
        answerFrame.slice(0, middle),
        answerFrame.slice(middle),
      ]),
    );

    await expect(ask()).resolves.toEqual(ANSWER);
  });

  it("returns nothing and never reports sources on a 204", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    const onSources = vi.fn();

    await expect(ask(onSources)).resolves.toBeNull();
    expect(onSources).not.toHaveBeenCalled();
  });

  it("returns nothing when the model had nothing to say", async () => {
    fetchMock.mockResolvedValueOnce(
      eventStream([frame({ kind: "sources" }), frame({ kind: "none" })]),
    );
    const onSources = vi.fn();

    await expect(ask(onSources)).resolves.toBeNull();
    expect(onSources).toHaveBeenCalledOnce();
  });

  it("fails when the request fails", async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ message: "Down" }, { status: 500 }));

    await expect(ask()).rejects.toThrow();
  });

  it("fails on a frame that is not an answer event", async () => {
    fetchMock.mockResolvedValueOnce(
      eventStream([frame({ kind: "sources" }), frame({ kind: "maybe" })]),
    );

    await expect(ask()).rejects.toThrow();
  });
});

import { describe, expect, it } from "@effect/vitest";
import { groundedQuote, quoteSourceText } from "#referenceContext/quote";

const SOURCE = [
  "A job is stalled when its lock expires before the worker finishes it.",
  "The job then goes back to the wait list and another worker picks it up, so it can run twice.",
  "Long synchronous work stops the worker from renewing the lock.",
  "Rate limits are covered on a separate page.",
].join(" ");

const THREAD = "Maya: The digest queue keeps stalling after deploys. Jobs run twice.";

const LINE =
  "Explains Maya's double runs: a busy worker loses its lock and a second worker runs the job again.";

describe("quoteSourceText", () => {
  it("drops heading, list and emphasis markers and collapses whitespace per line", () => {
    expect(
      quoteSourceText(
        "# Stalled   jobs\n\n- A job is **stalled** when\t its lock `expires`.\n1. Retry _once_.\n  ~~Old~~ note  ",
      ),
    ).toEqual("Stalled jobs\nA job is stalled when its lock expires.\nRetry once.\nOld note");
  });
});

describe("groundedQuote", () => {
  it("keeps a model quote found in the source after whitespace normalisation", () => {
    expect(
      groundedQuote({
        line: LINE,
        quote: "  Long synchronous work stops\nthe worker from renewing the lock. ",
        source: SOURCE,
        thread: THREAD,
      }),
    ).toEqual({
      source: "model",
      text: "Long synchronous work stops the worker from renewing the lock.",
    });
  });

  it("falls back to the best scoring window when the model quote is not in the source", () => {
    expect(
      groundedQuote({
        line: LINE,
        quote: "Workers renew locks every thirty seconds.",
        source: SOURCE,
        thread: THREAD,
      }),
    ).toEqual({
      source: "fallback",
      text: "A job is stalled when its lock expires before the worker finishes it. The job then goes back to the wait list and another worker picks it up, so it can run twice.",
    });
  });

  it("matches the model quote case-sensitively", () => {
    expect(
      groundedQuote({
        line: "Nothing shared here at all.",
        quote: "long synchronous work stops the worker from renewing the lock.",
        source: SOURCE,
        thread: "Nothing shared here at all.",
      }),
    ).toBeNull();
  });

  it("rejects a model quote shorter than twenty characters", () => {
    expect(
      groundedQuote({ line: LINE, quote: "Rate limits", source: SOURCE, thread: THREAD })?.source,
    ).toBe("fallback");
  });

  it("picks the earlier and then the shorter window on a tie", () => {
    expect(
      groundedQuote({
        line: "Mentions the invoice total.",
        quote: null,
        source: "The invoice total is late.\nNothing else here.\nThe invoice total is late again.",
        thread: "",
      }),
    ).toEqual({ source: "fallback", text: "The invoice total is late." });
  });

  it("returns null when no window shares two tokens", () => {
    expect(
      groundedQuote({
        line: "Mentions the invoice.",
        quote: null,
        source: SOURCE,
        thread: "Budget talk.",
      }),
    ).toBeNull();
  });
});

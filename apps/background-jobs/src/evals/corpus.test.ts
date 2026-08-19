import { describe, expect, it } from "vitest";
import { isTransientDecisionModelFailure } from "#decisions/model";

describe("isTransientDecisionModelFailure", () => {
  it("retries the OpenRouter rate-limit error verbatim as it reaches the corpus runner", () => {
    const rateLimited =
      "HttpResponseError: StatusCode: An HTTP response error occurred. (429 POST https://openrouter.ai/api/v1/chat/completions)\n\nRate Limited - Implement exponential backoff or reduce request frequency.";

    expect(isTransientDecisionModelFailure(rateLimited)).toBe(true);
  });

  it("retries upstream and transport failures", () => {
    expect(
      isTransientDecisionModelFailure("HttpResponseError: (503 POST https://openrouter.ai)"),
    ).toBe(true);
    expect(isTransientDecisionModelFailure("TypeError: fetch failed")).toBe(true);
    expect(isTransientDecisionModelFailure("Error: socket hang up")).toBe(true);
    expect(isTransientDecisionModelFailure("RequestError: timed out after 60000ms")).toBe(true);
  });

  it("fails fast on errors a retry cannot fix", () => {
    expect(
      isTransientDecisionModelFailure(
        'DecisionExtractionValidationError: decision.sources: Unknown reference "missing-message"',
      ),
    ).toBe(false);
    expect(isTransientDecisionModelFailure("ParseError: Expected string, actual undefined")).toBe(
      false,
    );
    expect(
      isTransientDecisionModelFailure("HttpResponseError: (401 POST https://openrouter.ai)"),
    ).toBe(false);
  });
});

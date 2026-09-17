import { describe, expect, it } from "vitest";
import { isTransientModelFailure } from "#ai/modelResilience";

describe("isTransientModelFailure", () => {
  it("retries the OpenRouter rate-limit error verbatim as it reaches a model caller", () => {
    const rateLimited =
      "HttpResponseError: StatusCode: An HTTP response error occurred. (429 POST https://openrouter.ai/api/v1/chat/completions)\n\nRate Limited - Implement exponential backoff or reduce request frequency.";

    expect(isTransientModelFailure(rateLimited)).toBe(true);
  });

  it("retries upstream and transport failures", () => {
    expect(isTransientModelFailure("HttpResponseError: (503 POST https://openrouter.ai)")).toBe(
      true,
    );
    expect(isTransientModelFailure("TypeError: fetch failed")).toBe(true);
    expect(isTransientModelFailure("Error: socket hang up")).toBe(true);
    expect(isTransientModelFailure("RequestError: timed out after 60000ms")).toBe(true);
  });

  it("fails fast on errors a retry cannot fix", () => {
    expect(
      isTransientModelFailure(
        "DecisionValidationError: decision.sources[0].messageId: Unknown message reference",
      ),
    ).toBe(false);
    expect(isTransientModelFailure("ParseError: Expected string, actual undefined")).toBe(false);
    expect(isTransientModelFailure("HttpResponseError: (401 POST https://openrouter.ai)")).toBe(
      false,
    );
  });
});

import { AiError } from "@effect/ai";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { isTransientModelFailure } from "#ai/modelResilience";
import { StreamObjectError } from "#ai/streamObject";

const SENT_REQUEST = {
  method: "POST" as const,
  url: "https://openrouter.ai/api/v1/chat/completions",
  urlParams: [],
  hash: Option.none(),
  headers: {},
};

const responseError = (status: number) =>
  new AiError.HttpResponseError({
    module: "OpenRouterClient",
    method: "createChatCompletion",
    reason: "StatusCode",
    request: SENT_REQUEST,
    response: { status, headers: {} },
    body: "Upstream 503: the provider timed out",
  });

const requestError = (reason: "Transport" | "Encode") =>
  new AiError.HttpRequestError({
    module: "OpenRouterClient",
    method: "createChatCompletion",
    reason,
    request: SENT_REQUEST,
  });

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
    expect(isTransientModelFailure("TimeoutError: The operation timed out.")).toBe(true);
    expect(isTransientModelFailure("Transport error (POST https://openrouter.ai)")).toBe(true);
    expect(isTransientModelFailure("Decode error (200 POST https://openrouter.ai)")).toBe(true);
    expect(isTransientModelFailure("HttpResponseError: (524 POST https://openrouter.ai)")).toBe(
      true,
    );
    expect(isTransientModelFailure("Provider overloaded, try again")).toBe(true);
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

  it("classifies OpenRouter errors by status and reason, not by their message text", () => {
    expect(isTransientModelFailure(responseError(400))).toBe(false);
    expect(isTransientModelFailure(responseError(404))).toBe(false);
    expect(isTransientModelFailure(responseError(408))).toBe(true);
    expect(isTransientModelFailure(responseError(429))).toBe(true);
    expect(isTransientModelFailure(responseError(500))).toBe(true);
    expect(isTransientModelFailure(requestError("Transport"))).toBe(true);
    expect(isTransientModelFailure(requestError("Encode"))).toBe(false);
  });

  it("retries a stream failure only when it was a transport failure", () => {
    const message = "StatusCode (400 POST https://openrouter.ai) Upstream 503 timed out";

    expect(isTransientModelFailure(new StreamObjectError({ reason: "rejected", message }))).toBe(
      false,
    );
    expect(isTransientModelFailure(new StreamObjectError({ reason: "malformed", message }))).toBe(
      false,
    );
    expect(isTransientModelFailure(new StreamObjectError({ reason: "transport", message }))).toBe(
      true,
    );
  });
});

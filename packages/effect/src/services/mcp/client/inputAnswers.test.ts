import { describe, expect, it } from "@effect/vitest";
import { Either } from "effect";
import { mcpInputFieldCount, mcpInputResponsesOf, validateMcpInputAnswers } from "./inputAnswers";

const request = {
  key: "details",
  method: "elicitation/create",
  mode: "form" as const,
  message: "Which project should the issue go in?",
  requestedSchema: {
    type: "object",
    properties: {
      project: { type: "string", enum: ["web", "api"] },
      title: { type: "string", minLength: 3, maxLength: 20 },
      estimate: { type: "integer", minimum: 1, maximum: 8 },
      urgent: { type: "boolean" },
    },
    required: ["project", "title"],
  },
};

describe("validateMcpInputAnswers", () => {
  it("accepts answers that match the requested fields", () => {
    const answers = { details: { project: "web", title: "Fix login", estimate: 3, urgent: true } };

    expect(validateMcpInputAnswers({ requests: [request], answers })).toEqual(
      Either.right(answers),
    );
  });

  it("reports every missing, unexpected and mistyped field", () => {
    const outcome = validateMcpInputAnswers({
      requests: [request],
      answers: { details: { project: "mobile", estimate: 2.5, color: "red" }, other: {} },
    });

    expect(Either.isLeft(outcome) && outcome.left).toEqual([
      { key: "other", field: "", problem: "unexpected" },
      { key: "details", field: "title", problem: "missing" },
      { key: "details", field: "project", problem: "choice" },
      { key: "details", field: "estimate", problem: "type" },
      { key: "details", field: "color", problem: "unexpected" },
    ]);
  });

  it("enforces text and number bounds", () => {
    const outcome = validateMcpInputAnswers({
      requests: [request],
      answers: { details: { project: "api", title: "No", estimate: 9 } },
    });

    expect(Either.isLeft(outcome) && outcome.left).toEqual([
      { key: "details", field: "title", problem: "range" },
      { key: "details", field: "estimate", problem: "range" },
    ]);
  });

  it("refuses a request that asks for a secret even when the answer looks fine", () => {
    const secret = {
      ...request,
      requestedSchema: { type: "object", properties: { apiToken: { type: "string" } } },
    };

    const outcome = validateMcpInputAnswers({
      requests: [secret],
      answers: { details: { apiToken: "abc" } },
    });

    expect(Either.isLeft(outcome) && outcome.left).toEqual([
      { key: "details", field: "apiToken", problem: "sensitive" },
    ]);
  });
});

describe("mcpInputResponsesOf", () => {
  it("accepts each request with its answers", () => {
    expect(
      mcpInputResponsesOf([request], {
        _tag: "Answered",
        answers: { details: { project: "web", title: "Fix login" } },
      }),
    ).toEqual({
      details: { action: "accept", content: { project: "web", title: "Fix login" } },
    });
  });

  it("declines every request when the member skips", () => {
    expect(mcpInputResponsesOf([request], { _tag: "Declined" })).toEqual({
      details: { action: "decline" },
    });
  });
});

describe("mcpInputFieldCount", () => {
  it("counts answered fields across requests", () => {
    expect(mcpInputFieldCount({ a: { x: 1, y: true }, b: { z: "z" } })).toBe(3);
  });
});

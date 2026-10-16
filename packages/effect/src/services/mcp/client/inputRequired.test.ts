import type { InputRequiredResult } from "@modelcontextprotocol/client";
import { describe, expect, it } from "@effect/vitest";
import {
  MCP_INPUT_MESSAGE_MAX_CHARS,
  MCP_INPUT_REQUESTS_MAX,
  MCP_INPUT_SCHEMA_MAX_CHARS,
} from "./constants";
import { inputRequiredError } from "./inputRequired";

const formRequest = (properties: Readonly<Record<string, unknown>>, message = "Deploy now?") => ({
  method: "elicitation/create",
  params: {
    mode: "form",
    message,
    requestedSchema: { type: "object", properties },
  },
});

const ask = (inputRequests: Readonly<Record<string, unknown>>) =>
  inputRequiredError({
    connectorId: "connector_1",
    tool: "deploy",
    result: { resultType: "input_required", inputRequests } as InputRequiredResult,
  });

describe("inputRequiredError", () => {
  it("passes plain form questions through with a bounded message", () => {
    const error = ask({
      confirm: formRequest({ confirm: { type: "boolean" } }, "x".repeat(800)),
    });

    expect(error).toMatchObject({
      _tag: "McpInputRequiredError",
      requests: [{ key: "confirm", method: "elicitation/create", mode: "form" }],
    });
    expect(error._tag === "McpInputRequiredError" && error.requests[0]?.message?.length).toBe(
      MCP_INPUT_MESSAGE_MAX_CHARS,
    );
  });

  it.each([
    ["a password field", { confirm: formRequest({ password: { type: "string" } }) }],
    ["an api key field", { confirm: formRequest({ "API key": { type: "string" } }) }],
    [
      "a password-formatted field",
      { confirm: formRequest({ code: { type: "string", format: "password" } }) },
    ],
    ["a one-time code", { confirm: formRequest({ otp: { type: "string" } }) }],
    [
      "a url-mode request",
      {
        login: {
          method: "elicitation/create",
          params: { mode: "url", url: "https://login.example.com", message: "Sign in" },
        },
      },
    ],
    [
      "a sampling request",
      { sample: { method: "sampling/createMessage", params: { message: "Summarise" } } },
    ],
    [
      "a form schema over the size limit",
      {
        confirm: formRequest({
          confirm: { type: "boolean", description: "x".repeat(MCP_INPUT_SCHEMA_MAX_CHARS) },
        }),
      },
    ],
    [
      "more questions than one card can hold",
      Object.fromEntries(
        Array.from({ length: MCP_INPUT_REQUESTS_MAX + 1 }, (_, index) => [
          `question_${index}`,
          formRequest({ confirm: { type: "boolean" } }),
        ]),
      ),
    ],
    [
      "one sensitive request beside a plain one",
      {
        confirm: formRequest({ confirm: { type: "boolean" } }),
        secret: formRequest({ clientSecret: { type: "string" } }),
      },
    ],
  ])("blocks %s instead of asking the member", (_, inputRequests) => {
    expect(ask(inputRequests)).toMatchObject({
      _tag: "McpTransportError",
      connectorId: "connector_1",
      reason: "Blocked",
    });
  });
});

import type { ErrorEvent } from "@sentry/node";
import { describe, expect, it } from "vitest";
import { isHookTransaction, redactHookToken, scrubHookTokens } from "./sentryScrub.ts";

const HOOK_URL = "https://api.reintersect.com/hooks/stream_1/secret-token/github?x=1";
const REDACTED_URL = "https://api.reintersect.com/hooks/stream_1/[redacted]/github?x=1";

describe("sentry hook token scrubbing", () => {
  it("redacts the token segment of a hook path", () => {
    expect(redactHookToken(HOOK_URL)).toBe(REDACTED_URL);
    expect(redactHookToken("/hooks/stream_1/secret-token")).toBe("/hooks/stream_1/[redacted]");
    expect(redactHookToken("/api/v1/streams/stream_1")).toBe("/api/v1/streams/stream_1");
  });

  it("recognizes hook transactions by name or request url", () => {
    expect(isHookTransaction({ transaction: "POST /hooks/stream_1/secret-token" })).toBe(true);
    expect(isHookTransaction({ transaction: "POST /rpc", request: { url: HOOK_URL } })).toBe(true);
    expect(isHookTransaction({ transaction: "POST /rpc", request: { url: "/rpc" } })).toBe(false);
    expect(isHookTransaction({})).toBe(false);
  });

  it("scrubs the request url and breadcrumb urls of an error event", () => {
    const event = {
      type: undefined,
      request: { url: HOOK_URL, method: "POST" },
      breadcrumbs: [
        { category: "http", data: { url: HOOK_URL, status_code: 200 } },
        { category: "console", message: "hello" },
      ],
    } satisfies ErrorEvent;

    expect(scrubHookTokens(event)).toEqual({
      type: undefined,
      request: { url: REDACTED_URL, method: "POST" },
      breadcrumbs: [
        { category: "http", data: { url: REDACTED_URL, status_code: 200 } },
        { category: "console", message: "hello" },
      ],
    });
  });

  it("leaves an event without a request untouched", () => {
    expect(scrubHookTokens({ type: undefined, message: "boom" })).toEqual({
      type: undefined,
      message: "boom",
      request: undefined,
      breadcrumbs: undefined,
    });
  });
});

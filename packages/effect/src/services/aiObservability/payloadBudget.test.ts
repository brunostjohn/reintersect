import { describe, expect, it } from "@effect/vitest";
import { safeJson, systemMessage, userText } from "#services/aiObservability/messages/postHog";
import {
  boundedState,
  fitMessagesToBudget,
  redactBinaryString,
  TRUNCATED_MARKER,
  truncateString,
  utf8ByteLength,
} from "#services/aiObservability/payloadBudget";

describe("payload budget", () => {
  it("truncates on a UTF-8 boundary without leaving replacement characters", () => {
    const truncated = truncateString("é".repeat(100), 11);

    expect(truncated.endsWith(TRUNCATED_MARKER)).toBe(true);
    expect(truncated).not.toContain("�");
    expect(utf8ByteLength(truncated.slice(0, -TRUNCATED_MARKER.length))).toBeLessThanOrEqual(11);
    expect(truncateString("short", 11)).toBe("short");
  });

  it("redacts data URLs and long base64 runs", () => {
    const base64 = "A".repeat(2100);

    expect(redactBinaryString("see data:image/png;base64,AAAA== now")).toBe(
      "see [base64 image/png redacted] now",
    );
    expect(redactBinaryString(`blob ${base64} end`)).toBe("blob [base64 data redacted] end");
    expect(redactBinaryString("plain text stays")).toBe("plain text stays");
  });

  it("drops the oldest non-system messages first when over budget", () => {
    const messages = [
      systemMessage("system prompt"),
      ...Array.from({ length: 5 }, (_, index) => userText(`${index}:${"x".repeat(1000)}`)),
    ];
    const budget = utf8ByteLength(safeJson(messages.slice(4))) + 200;

    const fitted = fitMessagesToBudget(messages, budget);

    expect(fitted[0]).toEqual(systemMessage("system prompt"));
    expect(fitted[1]).toMatchObject({
      role: "user",
      content: "[3 message(s) removed due to size limit]",
    });
    expect(fitted.slice(2).map((message) => String(message.content).slice(0, 2))).toEqual([
      "3:",
      "4:",
    ]);
    expect(utf8ByteLength(safeJson(fitted))).toBeLessThanOrEqual(budget);
    expect(fitMessagesToBudget(messages, budget)).toEqual(fitted);
    expect(fitMessagesToBudget(messages, 1_000_000)).toEqual(messages);
  });

  it("bounds arbitrary state values", () => {
    const state = boundedState({
      bytes: new Uint8Array([1, 2, 3]),
      when: new Date(0),
      nested: ["a"],
    });

    expect(state).toEqual({
      bytes: "[base64 data redacted]",
      when: "1970-01-01T00:00:00.000Z",
      nested: ["a"],
    });
    expect(boundedState(undefined)).toBeUndefined();
    expect(String(boundedState({ text: "y".repeat(500) }, 100)).endsWith(TRUNCATED_MARKER)).toBe(
      true,
    );
  });
});

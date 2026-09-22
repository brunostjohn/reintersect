import { describe, expect, it } from "vitest";
import { TRUNCATED_MARKER, utf8ByteLength } from "./payloadBudget";
import { boundedToolState, TOOL_INPUT_BUDGET_BYTES, TOOL_TEXT_LIMIT } from "./toolState";

const FILE_BODY = "const apiKey = 'live-value';\nexport const total = 42;\n".repeat(40);

describe("boundedToolState", () => {
  it("redacts a file body behind its key instead of shipping it", () => {
    const state = boundedToolState(
      { path: "apps/backend/src/index.ts", content: FILE_BODY },
      TOOL_INPUT_BUDGET_BYTES,
    );

    expect(state).toContain("apps/backend/src/index.ts");
    expect(state).toContain("[Redacted]");
    expect(state).not.toContain("export const total");
  });

  it("keeps a secret value out of a command string", () => {
    const state = boundedToolState(
      { command: "curl -H 'Authorization: Bearer sk-live-4242424242' https://example.test" },
      TOOL_INPUT_BUDGET_BYTES,
    );

    expect(state).not.toContain("sk-live-4242424242");
    expect(state).toContain("[Redacted");
  });

  it("truncates every string to the text limit", () => {
    const state = boundedToolState({ query: "needle ".repeat(700) }, TOOL_INPUT_BUDGET_BYTES);

    expect(state).toContain(TRUNCATED_MARKER);
    expect(state?.length ?? 0).toBeLessThan(TOOL_TEXT_LIMIT * 3);
  });

  it("keeps a large tool output inside the byte budget", () => {
    const rows = globalThis.Array.from({ length: 400 }, (_, index) => ({
      id: `row-${index}`,
      state: "Running",
    }));

    const state = boundedToolState({ rows }, TOOL_INPUT_BUDGET_BYTES);

    expect(utf8ByteLength(state ?? "")).toBeLessThanOrEqual(
      TOOL_INPUT_BUDGET_BYTES + TRUNCATED_MARKER.length,
    );
  });

  it("returns nothing for an absent value", () => {
    expect(boundedToolState(undefined, TOOL_INPUT_BUDGET_BYTES)).toBeUndefined();
  });
});

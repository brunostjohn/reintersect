import { describe, expect, it } from "vitest";
import { MAX_DRAG_LABEL_CHARS, queueDragLabel } from "./queueDragLabel";

const LONG_PROMPT = "0123456789".repeat(10);

describe("queueDragLabel", () => {
  it("names a queued compaction by what it does", () => {
    expect(
      queueDragLabel({ kind: "Compact", text: "Compact the context", attachmentCount: 0 }),
    ).toBe("Compact context");
  });

  it("reads a short prompt back with its whitespace collapsed", () => {
    expect(
      queueDragLabel({ kind: "Queued", text: "  Ship  the\n patch  ", attachmentCount: 0 }),
    ).toBe("Ship the patch");
  });

  it("cuts a long prompt to the label budget and marks the elision", () => {
    expect(queueDragLabel({ kind: "Queued", text: LONG_PROMPT, attachmentCount: 0 })).toBe(
      `${LONG_PROMPT.slice(0, MAX_DRAG_LABEL_CHARS)}…`,
    );
  });

  it("drops the space a cut lands on", () => {
    const label = queueDragLabel({
      kind: "Queued",
      text: "sortqueue ".repeat(10),
      attachmentCount: 0,
    });

    expect(label).toBe("sortqueue sortqueue sortqueue sortqueue sortqueue sortqueue…");
    expect(label).not.toContain(" …");
  });

  it("falls back to a single queued file", () => {
    expect(queueDragLabel({ kind: "Queued", text: "", attachmentCount: 1 })).toBe("Queued file");
  });

  it("counts several queued files", () => {
    expect(queueDragLabel({ kind: "Queued", text: "   ", attachmentCount: 3 })).toBe(
      "3 queued files",
    );
  });

  it("falls back to a plain queued message", () => {
    expect(queueDragLabel({ kind: "Queued", text: "", attachmentCount: 0 })).toBe("Queued message");
  });
});

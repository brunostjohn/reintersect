import { corpusById } from "@reintersect/chat-structuring";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { NO_LOCAL_EDITS } from "./placement";
import { proactiveRows } from "./proactiveRows";

const scriptOf = (id: string) => Option.getOrThrow(corpusById(id));

const rowsAt = (id: string, atMs: number) => {
  const script = scriptOf(id);

  return proactiveRows({
    script,
    atMs,
    at: (ms) => Date.parse(script.startAt) + ms,
    local: NO_LOCAL_EDITS,
    cards: new Map(),
    filed: [],
  });
};

describe("proactiveRows", () => {
  it("speaks only for spoken moments that have happened", () => {
    expect(rowsAt("stuck-agreed", 87_200_000)).toHaveLength(0);
    expect(
      rowsAt("stuck-agreed", 260_000_000).map((row) => row.message?.proactive?.kind),
    ).toStrictEqual(["stuck"]);
  });

  it("cites the Decision a message reopens", () => {
    const [row] = rowsAt("reopened-decision", 174_000_000);

    expect(row?.message?.proactive?.decision).toBeDefined();
  });

  it("keeps a private circle unnamed for same-topic moments in the home circle", () => {
    const [row] = rowsAt("same-topic-two-circles", 200_000);

    expect(row?.message?.proactive?.kind).toBe("same_topic");
    expect(row?.message?.proactive?.relatedConversation?.team).toBeUndefined();
  });
});

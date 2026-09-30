import { describe, expect, it, vi } from "vitest";
import { readRecapParams } from "./recapLinks";

vi.mock("$app/navigation", () => ({ replaceState: vi.fn() }));

vi.mock("$app/state", () => ({ page: { url: new URL("https://app.test/"), state: {} } }));

const recapUrl = (query: string) =>
  new URL(`https://app.test/circles/product/conversation/post-1/call/call-1/summary${query}`);

describe("readRecapParams", () => {
  it("reads the source, the cited segment and the pane", () => {
    expect(readRecapParams(recapUrl("?source=search&segment=14&pane=transcript"))).toStrictEqual({
      source: "search",
      focusSeq: 14,
      focusMessageId: undefined,
      initialPane: "transcript",
      summaryView: "all",
    });
  });

  it("reads a chat message permalink", () => {
    expect(readRecapParams(recapUrl("?pane=chat&message=msg-1"))).toStrictEqual({
      source: undefined,
      focusSeq: undefined,
      focusMessageId: "msg-1",
      initialPane: "chat",
      summaryView: "all",
    });
  });

  it("reads an arrival from the public share page with the segment it was showing", () => {
    expect(readRecapParams(recapUrl("?source=share&segment=31"))).toStrictEqual({
      source: "share",
      focusSeq: 31,
      focusMessageId: undefined,
      initialPane: "summary",
      summaryView: "all",
    });
  });

  it("reads the summary category view and falls back to all for anything else", () => {
    expect(readRecapParams(recapUrl("?show=next-steps")).summaryView).toBe("next-steps");
    expect(readRecapParams(recapUrl("?show=decisions")).summaryView).toBe("all");
  });

  it("ignores an unknown source and a malformed segment", () => {
    expect(readRecapParams(recapUrl("?source=elsewhere&segment=-1"))).toStrictEqual({
      source: undefined,
      focusSeq: undefined,
      focusMessageId: undefined,
      initialPane: "summary",
      summaryView: "all",
    });
  });
});

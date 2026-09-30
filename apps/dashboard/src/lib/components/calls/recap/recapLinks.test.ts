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
      focusItem: undefined,
      initialPane: "transcript",
      summaryView: "all",
    });
  });

  it("reads a chat message permalink", () => {
    expect(readRecapParams(recapUrl("?pane=chat&message=msg-1"))).toStrictEqual({
      source: undefined,
      focusSeq: undefined,
      focusMessageId: "msg-1",
      focusItem: undefined,
      initialPane: "chat",
      summaryView: "all",
    });
  });

  it("reads an arrival from the public share page with the segment it was showing", () => {
    expect(readRecapParams(recapUrl("?source=share&segment=31"))).toStrictEqual({
      source: "share",
      focusSeq: 31,
      focusMessageId: undefined,
      focusItem: undefined,
      initialPane: "summary",
      summaryView: "all",
    });
  });

  it("reads a summary item permalink", () => {
    expect(readRecapParams(recapUrl("?item=item:2.0")).focusItem).toStrictEqual({
      _tag: "item",
      topic: 2,
      item: 0,
    });
    expect(readRecapParams(recapUrl("?item=next:1")).focusItem).toStrictEqual({
      _tag: "nextStep",
      index: 1,
    });
    expect(readRecapParams(recapUrl("?item=overview")).focusItem).toStrictEqual({
      _tag: "overview",
    });
  });

  it("reads the debrief targets a quote can point at", () => {
    expect(readRecapParams(recapUrl("?item=lede")).focusItem).toStrictEqual({
      _tag: "debriefLede",
    });
    expect(readRecapParams(recapUrl("?item=annotation:3")).focusItem).toStrictEqual({
      _tag: "debriefAnnotation",
      index: 3,
    });
    expect(readRecapParams(recapUrl("?item=carried:mem_soc2")).focusItem).toStrictEqual({
      _tag: "debriefCarried",
      memoryId: "mem_soc2",
    });
  });

  it("ignores a malformed summary item", () => {
    expect(readRecapParams(recapUrl("?item=item:1")).focusItem).toBeUndefined();
    expect(readRecapParams(recapUrl("?item=next:-1")).focusItem).toBeUndefined();
    expect(readRecapParams(recapUrl("?item=annotation:01")).focusItem).toBeUndefined();
    expect(readRecapParams(recapUrl("?item=headline")).focusItem).toBeUndefined();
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
      focusItem: undefined,
      initialPane: "summary",
      summaryView: "all",
    });
  });
});

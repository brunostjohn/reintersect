import { afterEach, describe, expect, it, vi } from "vitest";
import { replaceState } from "$app/navigation";
import { page } from "$app/state";
import {
  readRecapParams,
  replacePaneParam,
  replaceSegmentParam,
  shareableRecapUrl,
} from "./recapLinks";

vi.mock("$app/navigation", () => ({ replaceState: vi.fn() }));

vi.mock("$app/state", () => ({ page: { url: new URL("https://app.test/"), state: {} } }));

const originalPageUrl = page.url;

afterEach(() => {
  Object.defineProperty(page, "url", { configurable: true, value: originalPageUrl });
});

const replacedUrl = () => vi.mocked(replaceState).mock.calls.at(-1)?.[0];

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
      pinnedTranscriptVersion: undefined,
      summaryView: "all",
    });
  });

  it("reads a pinned transcript version only for the transcript pane", () => {
    expect(
      readRecapParams(recapUrl("?pane=transcript&segment=14&transcriptVersion=3")),
    ).toMatchObject({
      initialPane: "transcript",
      focusSeq: 14,
      pinnedTranscriptVersion: 3,
    });
    expect(
      readRecapParams(recapUrl("?transcriptVersion=3")).pinnedTranscriptVersion,
    ).toBeUndefined();
  });

  it("ignores a malformed pinned transcript version", () => {
    expect(
      readRecapParams(recapUrl("?pane=transcript&transcriptVersion=-1")).pinnedTranscriptVersion,
    ).toBeUndefined();
    expect(
      readRecapParams(recapUrl("?pane=transcript&transcriptVersion=1.5")).pinnedTranscriptVersion,
    ).toBeUndefined();
  });

  it("reads a chat message permalink", () => {
    expect(readRecapParams(recapUrl("?pane=chat&message=msg-1"))).toStrictEqual({
      source: undefined,
      focusSeq: undefined,
      focusMessageId: "msg-1",
      focusItem: undefined,
      initialPane: "chat",
      pinnedTranscriptVersion: undefined,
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
      pinnedTranscriptVersion: undefined,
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
      pinnedTranscriptVersion: undefined,
      summaryView: "all",
    });
  });

  it("targets the summary transcript version when opening a cited segment from an old pin", () => {
    vi.stubGlobal(
      "location",
      recapUrl("?pane=transcript&segment=14&transcriptVersion=3&source=citation"),
    );

    replaceSegmentParam(22, 5);

    expect(replacedUrl()).toStrictEqual(
      recapUrl("?pane=transcript&segment=22&transcriptVersion=5"),
    );
  });

  it("clears a pinned version when switching to the current summary", () => {
    vi.stubGlobal("location", recapUrl("?pane=transcript&segment=14&transcriptVersion=3"));

    replacePaneParam("summary");

    expect(replacedUrl()).toStrictEqual(recapUrl(""));
  });

  it("does not carry a stale version from summary into transcript", () => {
    vi.stubGlobal("location", recapUrl("?pane=summary&transcriptVersion=3"));

    replacePaneParam("transcript");

    expect(replacedUrl()).toStrictEqual(recapUrl("?pane=transcript"));
  });

  it("removes the pinned version from a shareable recap link", () => {
    Object.defineProperty(page, "url", {
      configurable: true,
      value: recapUrl("?pane=transcript&segment=14&transcriptVersion=3&source=citation"),
    });

    expect(shareableRecapUrl()).toBe(
      "https://app.test/circles/product/conversation/post-1/call/call-1/summary",
    );
  });
});

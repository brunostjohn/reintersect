import { describe, expect, it } from "vitest";
import {
  readRecapPermalink,
  readRecapView,
  recapPermalinkUrl,
  recapViewUrl,
  segmentPermalink,
} from "./recapPermalink";

const recapUrl = (search = "") =>
  new URL(`https://shared.reintersect.com/call/rcp4k2m9x7shared${search}`);

describe("readRecapPermalink", () => {
  it("opens the summary by default", () => {
    expect(readRecapPermalink(recapUrl())).toEqual({
      pane: "summary",
      segment: undefined,
      message: undefined,
    });
  });

  it("targets a transcript segment", () => {
    expect(readRecapPermalink(recapUrl("?segment=14"))).toEqual({
      pane: "transcript",
      segment: 14,
      message: undefined,
    });
  });

  it("targets a chat message", () => {
    expect(readRecapPermalink(recapUrl("?message=chat-1"))).toEqual({
      pane: "chat",
      segment: undefined,
      message: "chat-1",
    });
  });

  it("prefers the segment when both are present", () => {
    expect(readRecapPermalink(recapUrl("?message=chat-1&segment=3")).segment).toBe(3);
  });

  it("opens a pane on its own", () => {
    expect(readRecapPermalink(recapUrl("?pane=chat")).pane).toBe("chat");
  });

  it.each(["?segment=-1", "?segment=1.5", "?segment=abc", "?message=%20", "?pane=decisions"])(
    "ignores the invalid permalink %s",
    (search) => {
      expect(readRecapPermalink(recapUrl(search)).pane).toBe("summary");
    },
  );
});

describe("recapPermalinkUrl", () => {
  it("writes a cited segment and drops other targets", () => {
    const url = recapPermalinkUrl(recapUrl("?message=chat-1&pane=chat&utm=x"), segmentPermalink(7));

    expect(url.search).toBe("?utm=x&segment=7");
  });

  it("round-trips through readRecapPermalink", () => {
    const permalink = { pane: "chat" as const, segment: undefined, message: "chat-9" };

    expect(readRecapPermalink(recapPermalinkUrl(recapUrl(), permalink))).toEqual(permalink);
  });
});

describe("the summary view in the URL", () => {
  it("reads a category view and falls back to all", () => {
    expect(readRecapView(recapUrl("?show=concerns"))).toBe("concerns");
    expect(readRecapView(recapUrl("?show=decisions"))).toBe("all");
    expect(readRecapView(recapUrl())).toBe("all");
  });

  it("writes a category view and drops it for all, keeping the permalink", () => {
    const filtered = recapViewUrl(recapUrl("?segment=7"), "next-steps");

    expect(filtered.search).toBe("?segment=7&show=next-steps");
    expect(recapViewUrl(filtered, "all").search).toBe("?segment=7");
  });

  it("keeps the view when a panel change rewrites the permalink", () => {
    const url = recapPermalinkUrl(recapUrl("?show=concerns&segment=7"), {
      pane: "chat",
      segment: undefined,
      message: undefined,
    });

    expect(url.search).toBe("?show=concerns&pane=chat");
  });
});

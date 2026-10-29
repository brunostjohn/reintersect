import { Array } from "effect";
import { describe, expect, it } from "vitest";
import {
  STORY_LIVE_MAX_ROWS,
  STORY_LIVE_PAGE_ROWS,
  STORY_LIVE_PREVIEW_ROWS,
  storyLivePage,
  storyLiveQueryLimit,
  storyLiveShownRows,
  storyLiveState,
  storyLiveToggle,
} from "./livePaging";

const rows = (count: number) => Array.makeBy(count, (index) => `row-${index}`);

describe("storyLiveShownRows", () => {
  it("starts at the preview and grows a page at a time up to the cap", () => {
    expect(storyLiveShownRows(0)).toBe(STORY_LIVE_PREVIEW_ROWS);
    expect(storyLiveShownRows(1)).toBe(STORY_LIVE_PREVIEW_ROWS + STORY_LIVE_PAGE_ROWS);
    expect(storyLiveShownRows(2)).toBe(STORY_LIVE_PREVIEW_ROWS + 2 * STORY_LIVE_PAGE_ROWS);
    expect(storyLiveShownRows(100)).toBe(STORY_LIVE_MAX_ROWS);
  });

  it("asks the query for one row past what it shows so it knows whether more exist", () => {
    expect(storyLiveQueryLimit(0)).toBe(STORY_LIVE_PREVIEW_ROWS + 1);
    expect(storyLiveQueryLimit(100)).toBe(STORY_LIVE_MAX_ROWS + 1);
  });
});

describe("storyLivePage", () => {
  it("shows the preview and reports more when the lookahead row arrived", () => {
    const page = storyLivePage(rows(STORY_LIVE_PREVIEW_ROWS + 1), 0);

    expect(page.rows).toStrictEqual(rows(STORY_LIVE_PREVIEW_ROWS));
    expect(page.more).toBe(true);
  });

  it("reports no more when the query came back short", () => {
    const page = storyLivePage(rows(2), 0);

    expect(page.rows).toStrictEqual(rows(2));
    expect(page.more).toBe(false);
  });

  it("pages through many rows without ever showing more than the cap", () => {
    const many = rows(200);

    expect(storyLivePage(many, 1).rows).toHaveLength(
      STORY_LIVE_PREVIEW_ROWS + STORY_LIVE_PAGE_ROWS,
    );
    expect(storyLivePage(many, 100).rows).toHaveLength(STORY_LIVE_MAX_ROWS);
  });
});

describe("storyLiveState", () => {
  it("prefers rows over every other state", () => {
    expect(storyLiveState({ count: 2, complete: false, failed: true })).toBe("ready");
  });

  it("separates an error, a settled empty result and a load still running", () => {
    expect(storyLiveState({ count: 0, complete: false, failed: true })).toBe("error");
    expect(storyLiveState({ count: 0, complete: true, failed: false })).toBe("empty");
    expect(storyLiveState({ count: 0, complete: false, failed: false })).toBe("loading");
  });
});

describe("storyLiveToggle", () => {
  it("offers more while rows remain under the cap", () => {
    expect(storyLiveToggle({ pages: 0, more: true })).toBe("more");
    expect(storyLiveToggle({ pages: 2, more: true })).toBe("more");
  });

  it("offers fewer once expanded and either exhausted or capped", () => {
    expect(storyLiveToggle({ pages: 1, more: false })).toBe("fewer");
    expect(storyLiveToggle({ pages: 100, more: true })).toBe("fewer");
  });

  it("offers nothing when the preview holds everything", () => {
    expect(storyLiveToggle({ pages: 0, more: false })).toBe("none");
  });
});

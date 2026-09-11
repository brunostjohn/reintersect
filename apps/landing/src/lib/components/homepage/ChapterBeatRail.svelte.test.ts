import type { ChapterId } from "./types";
import { cleanup, render } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import ChapterBeatRail from "./ChapterBeatRail.svelte";
import { chapterBeats, getChapterDuration } from "./chapter-timeline";

afterEach(cleanup);

const CHAPTERS: readonly ChapterId[] = ["discuss", "decide", "remember", "build"];

const railFills = (chapter: ChapterId, elapsedMs: number, settled = false) => {
  const view = render(ChapterBeatRail, {
    props: { chapter, elapsedMs, settled },
  });

  return [...view.container.querySelectorAll<HTMLElement>(".chapter-beat")].map(
    (segment) => segment.dataset.beatFill ?? "",
  );
};

describe("chapter beat rail", () => {
  it.each(CHAPTERS)("renders one segment per beat of the %s chapter", (chapter) => {
    expect(railFills(chapter, 0)).toHaveLength(chapterBeats(chapter).length);
  });

  it.each(CHAPTERS)("fills only the segment holding the clock in %s", (chapter) => {
    const beats = chapterBeats(chapter);
    expect(beats.length).toBeGreaterThan(1);

    const index = Math.max(1, Math.floor((beats.length - 1) / 2));
    const end = beats[index + 1]?.at ?? getChapterDuration(chapter);
    const fills = railFills(chapter, (beats[index].at + end) / 2);

    expect(fills[index]).toBe("0.500");
    expect(fills[index - 1]).toBe("1.000");
    expect(fills[index + 1] ?? "0.000").toBe("0.000");
  });

  it("starts the first segment at the chapter opening rather than the first beat", () => {
    const beats = chapterBeats("discuss");
    const fills = railFills("discuss", 500);

    expect(fills[0]).toBe((500 / beats[1].at).toFixed(3));
    expect(Number(fills[0])).toBeGreaterThan(0);
    expect(Number(fills[0])).toBeLessThan(1);
  });

  it("shows a settled chapter as fully told", () => {
    const fills = railFills("discuss", 0, true);

    expect(fills.every((fill) => fill === "1.000")).toBe(true);
    expect(fills.length).toBeGreaterThan(1);
  });
});

import type { ChapterId } from "./types";
import { describe, expect, it } from "vitest";
import { chapterBeats, getChapterDuration } from "./chapter-timeline";
import { TIMELINES } from "./chapter-timeline-cues";

const CHAPTERS: readonly ChapterId[] = ["discuss", "decide", "remember", "build"];

const authoredBeatIds = (chapter: ChapterId) =>
  Object.values(TIMELINES[chapter].cues)
    .filter((cue) => cue.beat)
    .sort((left, right) => left.at - right.at)
    .map((cue) => cue.id);

describe("chapter beats", () => {
  it.each(CHAPTERS)("exposes every authored beat of the %s timeline", (chapter) => {
    const beats = chapterBeats(chapter);

    expect(beats.map((beat) => beat.id)).toEqual(authoredBeatIds(chapter));
    expect(beats.length).toBeGreaterThan(1);
  });

  it.each(CHAPTERS)("orders the %s beats strictly ahead of the chapter end", (chapter) => {
    const beats = chapterBeats(chapter);
    const ascending = beats.every((beat, index) => index === 0 || beat.at > beats[index - 1].at);

    expect(ascending).toBe(true);
    expect(beats[beats.length - 1].at).toBeLessThan(getChapterDuration(chapter));
  });

  it("tells Remember in seven beats", () => {
    expect(chapterBeats("remember")).toHaveLength(7);
  });
});

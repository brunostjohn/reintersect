import type { Timeline } from "./chapter-timeline-shared";
import type { ChapterId } from "./types";
import { describe, expect, it } from "vitest";
import {
  AGENT_OPENING,
  AGENT_RESPONSE,
  AGENT_RESULT,
} from "$lib/components/homepage/product/agent-fixtures";
import { REPLIES } from "$lib/components/homepage/product/fixtures";
import {
  messageStreamDuration,
  messageStreamTokens,
} from "$lib/components/homepage/product/message-stream";
import { getChapterDuration, getChapterFrame } from "./chapter-timeline";
import { BUILD_TIMELINE, DISCUSS_TIMELINE, TIMELINES } from "./chapter-timeline-cues";

const SAMPLE_MS = 20;
const FROZEN_LIMIT_MS = 4200;
const READ_HOLD_LIMIT_MS = 4000;
const READING_MS_PER_WORD = 130;
const SHORTEST_CHAPTER_MS = 7000;

const CHAPTER_LIMITS: Readonly<Record<ChapterId, number>> = {
  discuss: 25_000,
  decide: 12_000,
  remember: 25_000,
  build: 30_000,
};

const SCANS: readonly ChapterId[] = ["discuss", "decide", "remember", "build"];

const MESSAGE_CUES = [
  { timeline: DISCUSS_TIMELINE, id: "reply1", text: REPLIES[0].text },
  { timeline: DISCUSS_TIMELINE, id: "reply3", text: REPLIES[1].text },
  { timeline: DISCUSS_TIMELINE, id: "reply4", text: REPLIES[2].text },
  { timeline: BUILD_TIMELINE, id: "assistant", text: AGENT_OPENING },
  { timeline: BUILD_TIMELINE, id: "response", text: AGENT_RESPONSE },
  { timeline: BUILD_TIMELINE, id: "result", text: AGENT_RESULT },
];

const wordCount = (text: string) =>
  messageStreamTokens(text).filter((token) => token.wordIndex !== null).length;

const groupReadUntil = (timeline: Timeline, id: string) => {
  const cues = Object.values(timeline.cues);
  const start = cues.findIndex((cue) => cue.id === id);
  const { focusTarget } = cues[start];
  const beyond = cues.slice(start).findIndex((cue) => cue.focusTarget !== focusTarget);
  const last = beyond < 0 ? cues.at(-1) : cues[start + beyond - 1];

  return last?.readUntil ?? cues[start].readUntil;
};

const frameSignature = (chapter: ChapterId, elapsedMs: number) => {
  const { state, cursor } = getChapterFrame({ chapter, elapsedMs });
  const {
    elapsedMs: _elapsedMs,
    agentElapsedMs: _agentElapsedMs,
    agentTokenElapsed,
    ...rest
  } = state;

  return JSON.stringify({
    ...rest,
    agentTokenElapsed: {
      opening: Math.min(agentTokenElapsed.opening, messageStreamDuration(AGENT_OPENING)),
      response: Math.min(agentTokenElapsed.response, messageStreamDuration(AGENT_RESPONSE)),
      result: Math.min(agentTokenElapsed.result, messageStreamDuration(AGENT_RESULT)),
    },
    cursor,
  });
};

const worstFrozenWindow = (chapter: ChapterId) => {
  const duration = getChapterDuration(chapter);
  const signatures = Array.from({ length: Math.floor(duration / SAMPLE_MS) + 1 }, (_, index) =>
    frameSignature(chapter, index * SAMPLE_MS),
  );
  const runStarts = signatures
    .map((signature, index) => (index === 0 || signature !== signatures[index - 1] ? index : -1))
    .filter((index) => index >= 0)
    .concat(signatures.length);

  return runStarts.slice(0, -1).reduce(
    (worst, start, index) => {
      const span = (runStarts[index + 1] - 1 - start) * SAMPLE_MS;

      return span > worst.span ? { span, start: start * SAMPLE_MS } : worst;
    },
    { span: 0, start: 0 },
  );
};

describe("chapter pacing", () => {
  it("keeps every chapter inside its watchable duration window", () => {
    for (const chapter of SCANS) {
      const duration = getChapterDuration(chapter);

      expect(duration).toBeGreaterThanOrEqual(SHORTEST_CHAPTER_MS);
      expect(duration).toBeLessThanOrEqual(CHAPTER_LIMITS[chapter]);
    }
  });

  it("never parks a cue on a read hold longer than four seconds", () => {
    for (const [id, timeline] of Object.entries(TIMELINES)) {
      const overlong = Object.values(timeline.cues)
        .filter((cue) => cue.readHoldMs > READ_HOLD_LIMIT_MS)
        .map((cue) => `${id}.${cue.id}`);

      expect(overlong).toEqual([]);
    }
  });

  it("leaves every fixture message on screen long enough to read", () => {
    for (const { timeline, id, text } of MESSAGE_CUES) {
      expect(groupReadUntil(timeline, id) - timeline.cues[id].at).toBeGreaterThanOrEqual(
        wordCount(text) * READING_MS_PER_WORD,
      );
    }
  });

  it("never repeats one identical frame past the frozen limit", () => {
    for (const chapter of SCANS) {
      const worst = worstFrozenWindow(chapter);

      expect(
        worst.span,
        `${chapter} held one frame for ${worst.span}ms from ${worst.start}ms`,
      ).toBeLessThanOrEqual(FROZEN_LIMIT_MS);
    }
  });

  it("never spotlights a target the previous step had no time to settle on", () => {
    for (const [id, timeline] of Object.entries(TIMELINES)) {
      const cues = Object.values(timeline.cues);
      const unsettled = cues
        .filter(
          (cue, index) =>
            index > 0 &&
            cues[index - 1].readHoldMs === 0 &&
            cues[index - 1].focusTarget === cue.focusTarget &&
            cue.spotlight,
        )
        .map((cue) => `${id}.${cue.id}`);

      expect(unsettled).toEqual([]);
    }
  });
});

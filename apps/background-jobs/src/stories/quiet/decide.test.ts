import type { StoryPhase } from "@reintersect/effect/schema";
import { describe, expect, it } from "@effect/vitest";
import { Array, Duration } from "effect";
import { goesQuiet, quietSince, storyQuietCutoff, wakesUp } from "./decide.ts";

const NOW = Date.parse("2026-10-24T12:00:00.000Z");

const DAY = Duration.toMillis(Duration.days(1));

const daysAgo = (days: number) => new Date(NOW - days * DAY);

const status = (phase: StoryPhase, phaseChangedAt: Date) => ({ phase, phaseChangedAt });

describe("goesQuiet", () => {
  it("quiets an open story once 14 days pass without covered activity or a phase move", () => {
    const open: ReadonlyArray<StoryPhase> = ["discussing", "waiting", "doing"];

    expect(storyQuietCutoff(NOW)).toStrictEqual(daysAgo(14));
    expect(
      Array.map(open, (phase) =>
        goesQuiet({
          status: status(phase, daysAgo(14)),
          coveredActivityAt: daysAgo(14),
          nowMs: NOW,
        }),
      ),
    ).toStrictEqual([true, true, true]);
  });

  it("waits while covered activity or the last phase move is under 14 days old", () => {
    expect(
      goesQuiet({
        status: status("discussing", daysAgo(30)),
        coveredActivityAt: daysAgo(13),
        nowMs: NOW,
      }),
    ).toBe(false);
    expect(
      goesQuiet({
        status: status("doing", daysAgo(3)),
        coveredActivityAt: daysAgo(30),
        nowMs: NOW,
      }),
    ).toBe(false);
  });

  it("never quiets a done story or one that is already quiet", () => {
    expect(
      goesQuiet({
        status: status("done", daysAgo(60)),
        coveredActivityAt: daysAgo(60),
        nowMs: NOW,
      }),
    ).toBe(false);
    expect(
      goesQuiet({
        status: status("quiet", daysAgo(60)),
        coveredActivityAt: daysAgo(60),
        nowMs: NOW,
      }),
    ).toBe(false);
  });
});

describe("wakesUp", () => {
  it("wakes a quiet story once covered activity is newer than its move to quiet", () => {
    expect(wakesUp({ status: status("quiet", daysAgo(5)), coveredActivityAt: daysAgo(1) })).toBe(
      true,
    );
  });

  it("keeps it quiet for activity from before the move and never wakes another phase", () => {
    expect(wakesUp({ status: status("quiet", daysAgo(5)), coveredActivityAt: daysAgo(5) })).toBe(
      false,
    );
    expect(
      wakesUp({ status: status("discussing", daysAgo(5)), coveredActivityAt: daysAgo(1) }),
    ).toBe(false);
  });
});

describe("quietSince", () => {
  it("dates the move 14 days after the later of the last phase move and the last activity", () => {
    expect(
      quietSince({ phaseChangedAt: daysAgo(60), activityAt: daysAgo(40), nowMs: NOW }),
    ).toStrictEqual(daysAgo(26));
    expect(
      quietSince({ phaseChangedAt: daysAgo(10), activityAt: daysAgo(40), nowMs: NOW }),
    ).toStrictEqual(new Date(NOW));
  });
});

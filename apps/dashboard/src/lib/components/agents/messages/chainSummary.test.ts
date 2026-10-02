import type { ChainFacts } from "$lib/components/agents/messages/chainSummary";
import { describe, expect, it } from "vitest";
import {
  formatDuration,
  formatWorkingLabel,
  getChainDurationMs,
  getChainSummary,
  getChainTickDelayMs,
  getFailedSummary,
  getRunSummary,
  mergeToolUsage,
  withOpenStep,
} from "$lib/components/agents/messages/chainSummary";
import { DEFAULT_WORKING_LINE } from "$lib/components/agents/workingLines";
import { WORKING_LINES } from "$lib/components/agents/workingLines/workingLineCatalogue";

const timing = {
  startedAt: 1000,
  finishedAt: 20_000,
  steps: [
    { startedAt: 1000, finishedAt: 4000 },
    { startedAt: 4500, finishedAt: 9000 },
    { startedAt: 9500, finishedAt: 20_000 },
  ],
};

const facts = (overrides: Partial<ChainFacts> = {}): ChainFacts => ({
  usedApps: [],
  totalCalls: 0,
  webSearchCalls: 0,
  connectedApps: [],
  questionCount: 0,
  ...overrides,
});

describe("getChainDurationMs", () => {
  it("sums the work of every step it owns, ignoring the gaps between them", () => {
    expect(getChainDurationMs({ timing, firstStepIndex: 0, lastStepIndex: 1 })).toBe(7500);
    expect(getChainDurationMs({ timing, firstStepIndex: 2, lastStepIndex: 2 })).toBe(10_500);
  });

  it("stops at the last recorded step when the chain outruns the timing", () => {
    expect(getChainDurationMs({ timing, firstStepIndex: 0, lastStepIndex: 9 })).toBe(18_000);
  });

  it("leaves out the time a resumed chain spent waiting on the user", () => {
    expect(
      getChainDurationMs({
        timing: {
          startedAt: 0,
          finishedAt: 345_000,
          steps: [
            { startedAt: 0, finishedAt: 20_000 },
            { startedAt: 320_000, finishedAt: 345_000 },
          ],
        },
        firstStepIndex: 0,
        lastStepIndex: 1,
      }),
    ).toBe(45_000);
  });

  it("counts the open step forward from its own start while the chain is running", () => {
    expect(
      getChainDurationMs({
        timing: {
          startedAt: 0,
          steps: [
            { startedAt: 0, finishedAt: 3000 },
            { startedAt: 4000, finishedAt: 4000 },
          ],
        },
        firstStepIndex: 0,
        lastStepIndex: 1,
        runningAtMs: 9000,
      }),
    ).toBe(8000);
  });

  it("treats a step with no recorded finish as the open step", () => {
    const openTiming = {
      startedAt: 0,
      steps: [{ startedAt: 0, finishedAt: 3000 }, { startedAt: 4000 }],
    };

    expect(
      getChainDurationMs({
        timing: openTiming,
        firstStepIndex: 0,
        lastStepIndex: 1,
        runningAtMs: 9000,
      }),
    ).toBe(8000);
    expect(getChainDurationMs({ timing: openTiming, firstStepIndex: 0, lastStepIndex: 1 })).toBe(
      3000,
    );
  });

  it("ticks from the step marker while a running chain has no timing yet", () => {
    expect(
      getChainDurationMs({
        startedAt: 2000,
        firstStepIndex: 0,
        lastStepIndex: 0,
        runningAtMs: 7000,
      }),
    ).toBe(5000);
  });

  it("holds still between steps rather than counting the gap as work", () => {
    expect(
      getChainDurationMs({
        timing: { startedAt: 0, steps: [{ startedAt: 0, finishedAt: 3000 }] },
        startedAt: 0,
        firstStepIndex: 0,
        lastStepIndex: 0,
        runningAtMs: 300_000,
      }),
    ).toBe(3000);
  });

  it("falls back to the step marker when an aborted stream closed no step", () => {
    expect(
      getChainDurationMs({
        timing: {
          startedAt: 1000,
          finishedAt: 6000,
          steps: [{ startedAt: 1000, finishedAt: 1000 }],
        },
        startedAt: 1000,
        firstStepIndex: 0,
        lastStepIndex: 0,
      }),
    ).toBe(5000);
  });

  it("reports the same span running and settled once the first step opens at the anchor", () => {
    const anchored = {
      timing: {
        startedAt: 5000,
        finishedAt: 17_000,
        steps: [{ startedAt: 5000, finishedAt: 17_000 }],
      },
      startedAt: 5000,
      firstStepIndex: 0,
      lastStepIndex: 0,
    };

    expect(getChainDurationMs({ ...anchored, runningAtMs: 17_000 })).toBe(12_000);
    expect(getChainDurationMs(anchored)).toBe(12_000);
  });

  it("returns nothing when neither the steps nor the marker can date the chain", () => {
    expect(getChainDurationMs({ firstStepIndex: 0, lastStepIndex: 0 })).toBeUndefined();
    expect(
      getChainDurationMs({
        timing: { startedAt: 0, steps: [] },
        firstStepIndex: 0,
        lastStepIndex: 0,
      }),
    ).toBeUndefined();
    expect(
      getChainDurationMs({
        timing: { startedAt: 0, steps: [{ startedAt: 5000, finishedAt: 5000 }] },
        startedAt: 5000,
        firstStepIndex: 0,
        lastStepIndex: 0,
      }),
    ).toBeUndefined();
  });
});

describe("withOpenStep", () => {
  const closed = { startedAt: 0, steps: [{ startedAt: 0, finishedAt: 3000 }] };

  it("opens the step the chain has reached but the timing has not recorded yet", () => {
    const opened = withOpenStep({ timing: closed, lastStepIndex: 1 });

    expect(opened?.steps).toEqual([{ startedAt: 0, finishedAt: 3000 }, { startedAt: 3000 }]);
    expect(
      getChainDurationMs({
        timing: opened,
        firstStepIndex: 0,
        lastStepIndex: 1,
        runningAtMs: 7000,
      }),
    ).toBe(7000);
  });

  it("leaves timing alone once it records the chain's last step", () => {
    expect(withOpenStep({ timing: closed, lastStepIndex: 0 })).toBe(closed);
    expect(withOpenStep({ timing: undefined, lastStepIndex: 3 })).toBeUndefined();
  });
});

describe("formatDuration", () => {
  it("never runs ahead of the second the live label last showed", () => {
    expect(formatDuration(3000)).toBe("3s");
    expect(formatDuration(3600)).toBe("3s");
    expect(formatDuration(3999)).toBe("3s");
  });

  it("still names a sub-second chain rather than claiming no time passed", () => {
    expect(formatDuration(200)).toBe("1s");
  });

  it("rolls into minutes only once a whole minute has passed", () => {
    expect(formatDuration(59_900)).toBe("59s");
    expect(formatDuration(60_000)).toBe("1m");
    expect(formatDuration(95_000)).toBe("1m 35s");
  });
});

describe("getChainTickDelayMs", () => {
  it("lands the next tick on the anchor's own second boundary", () => {
    expect(getChainTickDelayMs({ startedAt: 5000, firstStepIndex: 0, nowMs: 7300 })).toBe(700);
    expect(getChainTickDelayMs({ startedAt: 5000, firstStepIndex: 0, nowMs: 7999 })).toBe(1);
  });

  it("counts down to an anchor the held row has not reached yet", () => {
    expect(getChainTickDelayMs({ startedAt: 5000, firstStepIndex: 0, nowMs: 2500 })).toBe(500);
  });

  it("waits a whole second when it is already on the boundary", () => {
    expect(getChainTickDelayMs({ startedAt: 5000, firstStepIndex: 0, nowMs: 5000 })).toBe(1000);
  });

  it("prefers the chain's own step over the placeholder marker", () => {
    expect(
      getChainTickDelayMs({
        timing: {
          startedAt: 0,
          steps: [
            { startedAt: 0, finishedAt: 0 },
            { startedAt: 4200, finishedAt: 4200 },
          ],
        },
        startedAt: 0,
        firstStepIndex: 1,
        nowMs: 9000,
      }),
    ).toBe(200);
  });

  it("falls back to a plain second when nothing can date the chain", () => {
    expect(getChainTickDelayMs({ firstStepIndex: 0, nowMs: 7300 })).toBe(1000);
  });
});

describe("getChainSummary", () => {
  it("reads as one sentence and drops every clause that does not apply", () => {
    expect(getChainSummary(facts({ durationMs: 3000 }), DEFAULT_WORKING_LINE)).toBe(
      "Worked for 3s.",
    );
    expect(
      getChainSummary(
        facts({ durationMs: 83_000, usedApps: ["Gmail"], totalCalls: 6 }),
        DEFAULT_WORKING_LINE,
      ),
    ).toBe("Worked for 1m 23s, used Gmail 6 times.");
    expect(
      getChainSummary(
        facts({
          durationMs: 124_000,
          usedApps: ["Gmail", "Linear"],
          totalCalls: 12,
          questionCount: 2,
        }),
        DEFAULT_WORKING_LINE,
      ),
    ).toBe("Worked for 2m 4s, used Gmail and Linear across 12 calls, and asked you 2 questions.");
  });

  it("contracts a toolkit that was connected and then used", () => {
    expect(
      getChainSummary(
        facts({ durationMs: 18_000, usedApps: ["Gmail"], totalCalls: 3, connectedApps: ["Gmail"] }),
        DEFAULT_WORKING_LINE,
      ),
    ).toBe("Worked for 18s, connected Gmail, then used it 3 times.");
    expect(
      getChainSummary(
        facts({ usedApps: ["Linear"], totalCalls: 1, connectedApps: ["Gmail"] }),
        DEFAULT_WORKING_LINE,
      ),
    ).toBe("Connected Gmail, used Linear.");
    expect(
      getChainSummary(
        facts({ durationMs: 9000, usedApps: ["Linear"], totalCalls: 1, connectedApps: ["Gmail"] }),
        DEFAULT_WORKING_LINE,
      ),
    ).toBe("Worked for 9s, connected Gmail, and used Linear.");
  });

  it("keeps counts and plurals honest", () => {
    expect(
      getChainSummary(facts({ usedApps: ["Gmail"], totalCalls: 1 }), DEFAULT_WORKING_LINE),
    ).toBe("Used Gmail.");
    expect(getChainSummary(facts({ questionCount: 1 }), DEFAULT_WORKING_LINE)).toBe(
      "Asked you 1 question.",
    );
    expect(
      getChainSummary(
        facts({ connectedApps: ["Gmail"], usedApps: ["Gmail"], totalCalls: 1 }),
        DEFAULT_WORKING_LINE,
      ),
    ).toBe("Connected Gmail, then used it once.");
  });

  it("reports web searches as a separate sentence from connected app use", () => {
    expect(
      getChainSummary(
        facts({
          durationMs: 36_000,
          usedApps: ["Linear"],
          totalCalls: 1,
          webSearchCalls: 4,
        }),
        DEFAULT_WORKING_LINE,
      ),
    ).toBe("Worked for 36s. Searched the web 4 times. Used Linear once.");
    expect(getChainSummary(facts({ webSearchCalls: 1 }), DEFAULT_WORKING_LINE)).toBe(
      "Searched the web.",
    );
  });

  it("counts the subagents a chain ran", () => {
    expect(
      getChainSummary(
        facts({ durationMs: 124_000, subagentCount: 2, questionCount: 1 }),
        DEFAULT_WORKING_LINE,
      ),
    ).toBe("Worked for 2m 4s, ran 2 subagents, and asked you 1 question.");
    expect(getChainSummary(facts({ subagentCount: 1 }), DEFAULT_WORKING_LINE)).toBe(
      "Ran 1 subagent.",
    );
    expect(
      getChainSummary(
        facts({ durationMs: 36_000, webSearchCalls: 2, subagentCount: 3 }),
        DEFAULT_WORKING_LINE,
      ),
    ).toBe("Worked for 36s. Searched the web 2 times. Ran 3 subagents.");
    expect(getChainSummary(facts({ subagentCount: 0 }), DEFAULT_WORKING_LINE)).toBe(
      "Worked on it.",
    );
  });

  it("keeps a harness's own web searches when app usage resolves", () => {
    const merged = mergeToolUsage(
      facts({ durationMs: 36_000, webSearchCalls: 2, subagentCount: 1 }),
      { usedApps: ["Linear"], totalCalls: 1, webSearchCalls: 1, connectedApps: [] },
    );

    expect(merged).toMatchObject({ webSearchCalls: 3, usedApps: ["Linear"], subagentCount: 1 });
    expect(getChainSummary(merged, DEFAULT_WORKING_LINE)).toBe(
      "Worked for 36s. Searched the web 3 times. Ran 1 subagent, used Linear once.",
    );
    expect(
      getChainSummary(
        mergeToolUsage(facts({ webSearchCalls: 2 }), {
          usedApps: [],
          totalCalls: 0,
          webSearchCalls: 0,
          connectedApps: [],
        }),
        DEFAULT_WORKING_LINE,
      ),
    ).toBe("Searched the web 2 times.");
  });

  it("falls back to plain prose when the chain carries nothing worth naming", () => {
    expect(getChainSummary(facts(), DEFAULT_WORKING_LINE)).toBe("Worked on it.");
    expect(getChainSummary(facts({ durationMs: 0 }), DEFAULT_WORKING_LINE)).toBe("Worked on it.");
  });

  it("switches to minutes past a minute and never reports zero seconds", () => {
    expect(getChainSummary(facts({ durationMs: 200 }), DEFAULT_WORKING_LINE)).toBe(
      "Worked for 1s.",
    );
    expect(getChainSummary(facts({ durationMs: 60_000 }), DEFAULT_WORKING_LINE)).toBe(
      "Worked for 1m.",
    );
    expect(getChainSummary(facts({ durationMs: 95_000 }), DEFAULT_WORKING_LINE)).toBe(
      "Worked for 1m 35s.",
    );
  });
});

describe("formatWorkingLabel", () => {
  it("shows the running clock, and omits it for the first second", () => {
    expect(formatWorkingLabel(DEFAULT_WORKING_LINE, 12_000)).toBe("Working… (12s)");
    expect(formatWorkingLabel(DEFAULT_WORKING_LINE, 95_000)).toBe("Working… (1m 35s)");
    expect(formatWorkingLabel(DEFAULT_WORKING_LINE, 1000)).toBe("Working… (1s)");
    expect(formatWorkingLabel(DEFAULT_WORKING_LINE, 200)).toBe("Working…");
    expect(formatWorkingLabel(DEFAULT_WORKING_LINE)).toBe("Working…");
  });

  it("carries a silly line through both the running clock and the settled sentence", () => {
    const cooking = WORKING_LINES.find(({ key }) => key === "cooking");
    const lockingIn = WORKING_LINES.find(({ key }) => key === "lockingIn");
    const rummaging = WORKING_LINES.find(({ key }) => key === "rummaging");

    if (!(cooking && lockingIn && rummaging)) {
      throw new Error("Expected the shipped working lines");
    }

    expect(formatWorkingLabel(cooking, 12_000)).toBe("Cooking… (12s)");
    expect(getChainSummary(facts({ durationMs: 12_000 }), cooking)).toBe("Cooked for 12s.");
    expect(
      getChainSummary(facts({ durationMs: 12_000, usedApps: ["Gmail"], totalCalls: 6 }), cooking),
    ).toBe("Cooked for 12s, used Gmail 6 times.");
    expect(getChainSummary(facts(), lockingIn)).toBe("Locked in on it.");
    expect(formatWorkingLabel(lockingIn, 200)).toBe("Locking in…");
    expect(getChainSummary(facts({ durationMs: 12_000 }), rummaging)).toBe(
      "Rummaged Epstein's island for 12s.",
    );
  });
});

describe("getRunSummary", () => {
  it("reports a plain finish when nothing else happened", () => {
    expect(
      getRunSummary({
        usedApps: [],
        totalCalls: 0,
        webSearchCalls: 0,
        connectedApps: [],
        questionCount: 0,
      }),
    ).toBe("Done.");
    expect(
      getRunSummary({
        durationMs: 72_000,
        usedApps: [],
        totalCalls: 0,
        webSearchCalls: 0,
        connectedApps: [],
        questionCount: 0,
      }),
    ).toBe("Done in 1m 12s.");
  });

  it("names the apps it used after the duration", () => {
    expect(
      getRunSummary({
        durationMs: 72_000,
        usedApps: ["Linear"],
        totalCalls: 7,
        webSearchCalls: 0,
        connectedApps: [],
        questionCount: 0,
      }),
    ).toBe("Done in 1m 12s. Used Linear 7 times.");
    expect(
      getRunSummary({
        durationMs: 124_000,
        usedApps: ["Gmail", "Linear"],
        totalCalls: 12,
        webSearchCalls: 0,
        connectedApps: [],
        questionCount: 2,
      }),
    ).toBe("Done in 2m 4s. Used Gmail and Linear across 12 calls, asked 2 questions.");
  });

  it("never addresses the reader when counting questions", () => {
    expect(
      getRunSummary({
        usedApps: [],
        totalCalls: 0,
        webSearchCalls: 0,
        connectedApps: [],
        questionCount: 1,
      }),
    ).toBe("Done. Asked 1 question.");
  });

  it("gives web search its own sentence before connected app use", () => {
    expect(
      getRunSummary({
        durationMs: 72_000,
        usedApps: ["Linear"],
        totalCalls: 1,
        webSearchCalls: 4,
        connectedApps: [],
        questionCount: 0,
      }),
    ).toBe("Done in 1m 12s. Searched the web 4 times. Used Linear once.");
  });

  it("names the subagents a run started", () => {
    expect(getRunSummary(facts({ durationMs: 72_000, subagentCount: 2 }))).toBe(
      "Done in 1m 12s. Ran 2 subagents.",
    );
  });
});

describe("getFailedSummary", () => {
  it("includes the elapsed time when it is known", () => {
    expect(getFailedSummary(40_000)).toBe("Failed after 40s.");
    expect(getFailedSummary(undefined)).toBe("Failed.");
    expect(getFailedSummary(0)).toBe("Failed.");
  });
});

/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import { chainSummarySentence, formatDuration, formatWorkingLabel } from "./chainSentence";

const DONE = "Worked";

const facts = {
  usedApps: [],
  totalCalls: 0,
  webSearchCalls: 0,
  connectedApps: [],
  questionCount: 0,
  subagentCount: 0,
};

describe("formatDuration", () => {
  it("rounds down to whole seconds and switches to minutes", () => {
    expect(formatDuration(400)).toBe("1s");
    expect(formatDuration(12_900)).toBe("12s");
    expect(formatDuration(120_000)).toBe("2m");
    expect(formatDuration(125_000)).toBe("2m 5s");
  });
});

describe("formatWorkingLabel", () => {
  it("adds the elapsed time once a second has passed", () => {
    expect(formatWorkingLabel(undefined)).toBe("Working…");
    expect(formatWorkingLabel(900)).toBe("Working…");
    expect(formatWorkingLabel(12_000)).toBe("Working… (12s)");
  });
});

describe("chainSummarySentence", () => {
  it("falls back to the bare done line", () => {
    expect(chainSummarySentence(facts, DONE)).toBe("Worked on it.");
  });

  it("leads with the duration", () => {
    expect(chainSummarySentence({ ...facts, durationMs: 12_000 }, DONE)).toBe("Worked for 12s.");
  });

  it("joins duration, subagents, apps and questions", () => {
    expect(
      chainSummarySentence(
        {
          ...facts,
          durationMs: 65_000,
          usedApps: ["Linear"],
          totalCalls: 3,
          subagentCount: 2,
          questionCount: 1,
        },
        DONE,
      ),
    ).toBe("Worked for 1m 5s, ran 2 subagents, used Linear 3 times, and asked you 1 question.");
  });

  it("collapses a connect-then-use into one clause", () => {
    expect(
      chainSummarySentence(
        { ...facts, usedApps: ["Linear"], connectedApps: ["Linear"], totalCalls: 1 },
        DONE,
      ),
    ).toBe("Connected Linear, then used it once.");
  });

  it("writes web searches as their own sentence", () => {
    expect(chainSummarySentence({ ...facts, durationMs: 4000, webSearchCalls: 2 }, DONE)).toBe(
      "Worked for 4s. Searched the web 2 times.",
    );
  });
});

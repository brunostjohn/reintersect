import type { AmbientWindow } from "#evals/structuring/ambient/types";
import { describe, expect, it } from "@effect/vitest";
import { Array, Either } from "effect";
import { buildAmbientWindow } from "#evals/structuring/ambient/build";
import {
  AMBIENT_MIN_INSTRUCTED,
  AMBIENT_MIN_PER_LABEL,
  AMBIENT_MIN_WINDOWS,
  ambientBalance,
  ambientDatasetIssues,
  ruleLook,
} from "#evals/structuring/ambient/dataset";
import { AMBIENT_WINDOWS } from "#evals/structuring/ambient/windows/index";

const windowOf = (overrides: Partial<AmbientWindow>): AmbientWindow => ({
  id: "figma-ask",
  scriptId: "room-questions",
  conversation: "settings-page",
  through: "q011",
  fresh: 1,
  instructions: [],
  labels: ["ask"],
  look: true,
  note: "Mira asks for the Figma link",
  ...overrides,
});

const issuesOf = (window: AmbientWindow) =>
  Either.match(buildAmbientWindow(window), { onLeft: (issues) => issues, onRight: () => [] });

const mentions = (issues: ReadonlyArray<string>, text: string) =>
  Array.some(issues, (issue) => issue.includes(text));

describe("ambient window set", () => {
  it("has complete labels, unique ids, buildable windows and the balance the grid needs", () => {
    expect(ambientDatasetIssues(AMBIENT_WINDOWS)).toEqual([]);
  });

  it("covers every label, instruction notes and both look outcomes", () => {
    const balance = ambientBalance(AMBIENT_WINDOWS);

    expect(balance.windows).toBeGreaterThanOrEqual(AMBIENT_MIN_WINDOWS);
    expect(balance.instructed).toBeGreaterThanOrEqual(AMBIENT_MIN_INSTRUCTED);
    expect(balance.looks).toBeGreaterThan(0);
    expect(balance.windows - balance.looks).toBeGreaterThan(0);
    expect(Array.every(balance.labels, ({ windows }) => windows >= AMBIENT_MIN_PER_LABEL)).toBe(
      true,
    );
  });
});

describe("ruleLook", () => {
  it("looks at an unhandled signal and stays out of handled work and chatter", () => {
    expect(ruleLook(["ask"])).toBe(true);
    expect(ruleLook(["to_agent"])).toBe(true);
    expect(ruleLook(["revisit", "ask"])).toBe(true);
    expect(ruleLook(["incident", "handled"])).toBe(false);
    expect(ruleLook(["ask", "social"])).toBe(false);
    expect(ruleLook([])).toBe(false);
  });
});

describe("buildAmbientWindow", () => {
  it("builds the production Jev state with the fresh message marked new", () => {
    const { state } = Either.getOrThrow(buildAmbientWindow(windowOf({})));

    expect(state.conversation).toEqual({
      title: "Settings page review and dev issues",
      decided: null,
    });
    expect(Array.map(state.earlier, ({ position, author }) => [position, author])).toEqual([
      [1, "Ada"],
      [2, "Ada"],
    ]);
    expect(state.latest).toMatchObject([{ position: 3, author: "Mira", new: true }]);
  });

  it("carries what the conversation already agreed and the circle's instructions", () => {
    const { state } = Either.getOrThrow(
      buildAmbientWindow(
        windowOf({
          scriptId: "reopened-decision",
          conversation: "queue-choice",
          through: "d086",
          instructions: ["Flag anything that reopens a Decision"],
          labels: ["ask", "revisit", "incident"],
        }),
      ),
    );

    expect(state.conversation.decided).toContain("Stay on BullMQ");
    expect(state.instructions).toEqual(["Flag anything that reopens a Decision"]);
  });

  it("reports an unknown script, a window that isn't the latest message and a span past the window", () => {
    expect(mentions(issuesOf(windowOf({ scriptId: "missing" })), "unknown script")).toBe(true);
    expect(
      mentions(
        issuesOf(windowOf({ conversation: "e2e-flake" })),
        "isn't the latest message of e2e-flake",
      ),
    ).toBe(true);
    expect(
      mentions(
        issuesOf(windowOf({ conversation: "e2e-flake", through: "q007", fresh: 3 })),
        "span more than",
      ),
    ).toBe(true);
  });

  it("flags duplicate ids and a look that its labels contradict", () => {
    const issues = ambientDatasetIssues([
      windowOf({}),
      windowOf({}),
      windowOf({ id: "handled-look", labels: ["ask", "handled"], look: true }),
    ]);

    expect(mentions(issues, "duplicate id figma-ask")).toBe(true);
    expect(mentions(issues, "handled-look: look is true, but its labels say false")).toBe(true);
  });
});

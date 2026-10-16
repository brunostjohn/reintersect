import type { ChoiceResultsOptions } from "./choices.ts";
import type { IntegrationBlockVoter } from "./types.ts";
import { describe, expect, it } from "vitest";
import {
  choiceAppearance,
  choiceResults,
  pendingChoiceResults,
  selectionOf,
  storedViewerValue,
  toggleSelection,
} from "./choices.ts";

const voter = (memberId: string): IntegrationBlockVoter => ({
  memberId,
  name: memberId,
  imageUrl: undefined,
});

const ADA = voter("ada");
const GRACE = voter("grace");
const VIEWER = voter("viewer");

const CHOICES = [
  { value: "monday", label: "Monday" },
  { value: "friday", label: "Friday" },
];

const options = (overrides: Partial<ChoiceResultsOptions>): ChoiceResultsOptions => ({
  choices: CHOICES,
  source: "host",
  tallies: [],
  anonymous: false,
  multiple: false,
  final: false,
  viewer: VIEWER,
  selected: undefined,
  ...overrides,
});

describe("choiceResults", () => {
  it("shows nothing when results are off or host tallies have not loaded", () => {
    expect(choiceResults(options({ source: "none" }))).toBeUndefined();
    expect(choiceResults(options({ tallies: undefined }))).toBeUndefined();
  });

  it("counts host tallies with fill bars against respondents", () => {
    const results = choiceResults(
      options({
        tallies: [
          { input: "slot", value: "monday", count: 2, voters: [ADA, GRACE] },
          { input: "slot", value: "friday", count: 0, voters: [] },
        ],
      }),
    );

    expect(results?.respondents).toBe(2);
    expect(results?.byValue.monday).toEqual({
      count: 2,
      fill: 1,
      voters: [ADA, GRACE],
      leading: false,
    });
    expect(results?.byValue.friday?.fill).toBe(0);
  });

  it("moves the viewer's optimistic vote before the server tally catches up", () => {
    const results = choiceResults(
      options({
        tallies: [{ input: "slot", value: "monday", count: 2, voters: [VIEWER, ADA] }],
        selected: ["friday"],
      }),
    );

    expect(results?.byValue.monday).toMatchObject({ count: 1, voters: [ADA] });
    expect(results?.byValue.friday).toMatchObject({ count: 1, voters: [VIEWER] });
    expect(results?.respondents).toBe(2);
  });

  it("never records or adjusts voters for anonymous inputs", () => {
    const results = choiceResults(
      options({
        anonymous: true,
        selected: ["friday"],
        tallies: [{ input: "slot", value: "monday", count: 3, voters: [ADA] }],
      }),
    );

    expect(results?.byValue.monday).toMatchObject({ count: 3, voters: [] });
    expect(results?.byValue.friday?.count).toBe(0);
    expect(results?.respondents).toBe(3);
    expect(choiceResults(options({ anonymous: true, multiple: true }))?.respondents).toBe(
      undefined,
    );
  });

  it("crowns every tied leader only once the block is final", () => {
    const tallies = [
      { input: "slot", value: "monday", count: 1, voters: [ADA] },
      { input: "slot", value: "friday", count: 1, voters: [GRACE] },
    ];

    expect(choiceResults(options({ tallies }))?.byValue.monday?.leading).toBe(false);
    expect(choiceResults(options({ tallies, final: true }))?.byValue.monday?.leading).toBe(true);
    expect(choiceResults(options({ tallies, final: true }))?.byValue.friday?.leading).toBe(true);
  });

  it("uses the app's counts for integration results and derives every fill from them", () => {
    const results = choiceResults(
      options({
        source: "integration",
        tallies: undefined,
        choices: [
          { value: "yes", label: "Yes", count: 3 },
          { value: "no", label: "No", count: 1 },
        ],
      }),
    );

    expect(results?.respondents).toBeUndefined();
    expect(results?.byValue.yes).toMatchObject({ count: 3, fill: 0.75, voters: [] });
    expect(results?.byValue.no?.fill).toBe(0.25);
  });
});

describe("pendingChoiceResults", () => {
  it("reserves zeroed host results while the tallies load, so their arrival changes no height", () => {
    const pending = pendingChoiceResults(options({ tallies: undefined }));

    expect(pending?.respondents).toBe(0);
    expect(pending?.byValue.monday?.count).toBe(0);
    expect(pending?.byValue.friday?.voters).toEqual([]);
  });

  it("draws no bar for the viewer's own pick while the tallies load", () => {
    const pending = pendingChoiceResults(options({ tallies: undefined, selected: ["monday"] }));

    expect(pending?.byValue.monday?.fill).toBe(0);
    expect(pending?.byValue.monday?.count).toBe(0);
  });

  it("reserves nothing once tallies arrived, for app results or with results off", () => {
    expect(pendingChoiceResults(options({}))).toBeUndefined();
    expect(pendingChoiceResults(options({ source: "integration", tallies: undefined }))).toBe(
      undefined,
    );
    expect(pendingChoiceResults(options({ source: "none", tallies: undefined }))).toBeUndefined();
  });

  it("reserves no respondents row where the loaded results would show none", () => {
    expect(
      pendingChoiceResults(options({ tallies: undefined, anonymous: true, multiple: true }))
        ?.respondents,
    ).toBeUndefined();
  });
});

describe("choiceAppearance", () => {
  const labels = (count: number, label = "Option") =>
    Array.from({ length: count }, (_, index) => `${label} ${index}`);

  it("keeps segments for two to four short options", () => {
    expect(choiceAppearance({ preferred: "segmented", labels: labels(4) })).toBe("segmented");
    expect(choiceAppearance({ preferred: "segmented", labels: labels(2) })).toBe("segmented");
  });

  it("downgrades segments to a list for too many, too few or too long options", () => {
    expect(choiceAppearance({ preferred: "segmented", labels: labels(5) })).toBe("list");
    expect(choiceAppearance({ preferred: "segmented", labels: labels(1) })).toBe("list");
    expect(
      choiceAppearance({ preferred: "segmented", labels: labels(3, "Seventeen letters") }),
    ).toBe("list");
  });

  it("keeps chips for up to eight options of up to 32 characters", () => {
    expect(choiceAppearance({ preferred: "chips", labels: labels(8) })).toBe("chips");
    expect(choiceAppearance({ preferred: "chips", labels: labels(9) })).toBe("list");
    expect(choiceAppearance({ preferred: "chips", labels: ["x".repeat(33)] })).toBe("list");
  });

  it("counts characters as people see them", () => {
    expect(
      choiceAppearance({ preferred: "segmented", labels: ["👩‍👩‍👧‍👦".repeat(16), "No"] }),
    ).toBe("segmented");
  });

  it("keeps a list a list", () => {
    expect(choiceAppearance({ preferred: "list", labels: labels(2) })).toBe("list");
  });
});

describe("selectionOf", () => {
  it("normalizes one or many stored choices", () => {
    expect(selectionOf("monday")).toEqual(["monday"]);
    expect(selectionOf(["monday", "friday"])).toEqual(["monday", "friday"]);
    expect(selectionOf(null)).toEqual([]);
    expect(selectionOf(true)).toEqual([]);
    expect(selectionOf(undefined)).toEqual([]);
  });
});

describe("toggleSelection", () => {
  it("replaces a single choice and adds or removes multiple choices", () => {
    const base = { selected: ["monday"], checked: true };

    expect(toggleSelection({ ...base, value: "friday", multiple: false })).toEqual(["friday"]);
    expect(toggleSelection({ ...base, value: "friday", multiple: true })).toEqual([
      "monday",
      "friday",
    ]);
    expect(toggleSelection({ ...base, value: "monday", multiple: true })).toEqual(["monday"]);
    expect(
      toggleSelection({ selected: ["monday"], value: "monday", checked: false, multiple: true }),
    ).toEqual([]);
  });
});

describe("storedViewerValue", () => {
  it("stores an emptied selection as no value so the vote is removed", () => {
    expect(storedViewerValue([])).toBeNull();
    expect(storedViewerValue(["lisbon"])).toEqual(["lisbon"]);
    expect(storedViewerValue("lisbon")).toBe("lisbon");
    expect(storedViewerValue(false)).toBe(false);
    expect(storedViewerValue(null)).toBeNull();
  });
});

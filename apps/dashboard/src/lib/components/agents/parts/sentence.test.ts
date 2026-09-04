import { describe, expect, it } from "vitest";
import {
  lowerFirst,
  ongoingLabel,
  pluralize,
  settledLabel,
} from "$lib/components/agents/parts/sentence";

describe("settledLabel", () => {
  it("supplies the period a model-written tail left off", () => {
    expect(settledLabel("Searched for a tool that can find issues")).toBe(
      "Searched for a tool that can find issues.",
    );
  });

  it("never doubles a period the model already wrote", () => {
    expect(settledLabel("Searched for a tool that can find issues.")).toBe(
      "Searched for a tool that can find issues.",
    );
  });

  it("keeps a question mark rather than overwriting it with a period", () => {
    expect(settledLabel("Thought about whether the retry ladder is worth it?")).toBe(
      "Thought about whether the retry ladder is worth it?",
    );
  });

  it("folds an author's three dots into one ellipsis instead of stacking a period onto it", () => {
    expect(settledLabel("Thought about the retry ladder...")).toBe(
      "Thought about the retry ladder…",
    );
  });

  it("leaves an author's ellipsis character alone", () => {
    expect(settledLabel("Thought about the retry ladder…")).toBe("Thought about the retry ladder…");
  });

  it("trims before punctuating so the period cannot float away from the text", () => {
    expect(settledLabel("Planning the retry ladder  ")).toBe("Planning the retry ladder.");
  });
});

describe("ongoingLabel", () => {
  it("marks an unfinished step with an ellipsis", () => {
    expect(ongoingLabel("Searching for tools")).toBe("Searching for tools…");
  });

  it("absorbs a model-written period instead of stacking an ellipsis on it", () => {
    expect(ongoingLabel("Using workbench to inspect the data.")).toBe(
      "Using workbench to inspect the data…",
    );
  });

  it("absorbs an ellipsis the model already wrote", () => {
    expect(ongoingLabel("Using workbench to inspect the data...")).toBe(
      "Using workbench to inspect the data…",
    );
  });

  it("trims a half-streamed heading so no gap opens before the ellipsis", () => {
    expect(ongoingLabel("Planning the retry ladder ")).toBe("Planning the retry ladder…");
  });
});

describe("pluralize", () => {
  it("keeps the noun singular for one", () => {
    expect(pluralize(1, "reviewer")).toBe("1 reviewer");
  });

  it("adds an s for any other count", () => {
    expect(pluralize(2, "reviewer")).toBe("2 reviewers");
  });

  it("uses the given plural when an s would be wrong", () => {
    expect(pluralize(3, "entry", "entries")).toBe("3 entries");
  });
});

describe("lowerFirst", () => {
  it("lowercases only the first character", () => {
    expect(lowerFirst("Inspect the API response")).toBe("inspect the API response");
  });

  it("leaves an empty string alone", () => {
    expect(lowerFirst("")).toBe("");
  });
});

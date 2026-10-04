import { describe, expect, it } from "vitest";
import { storyImportRow } from "$lib/components/chatImport/story/slackStoryFixtures";
import { sourcePickerView } from "./sourcePickerView";

const BOTH = ["slack", "discord"] as const;

describe("sourcePickerView", () => {
  it("waits for the providers and the current import before choosing", () => {
    expect(sourcePickerView({ providers: [], current: null, redirecting: false })).toEqual({
      kind: "loading",
    });
    expect(sourcePickerView({ providers: BOTH, current: undefined, redirecting: false })).toEqual({
      kind: "loading",
    });
  });

  it("holds the list while the step redirects to a single wizard", () => {
    expect(sourcePickerView({ providers: ["slack"], current: null, redirecting: true })).toEqual({
      kind: "loading",
    });
  });

  it("offers every available provider when nothing is running", () => {
    expect(sourcePickerView({ providers: BOTH, current: null, redirecting: false })).toEqual({
      kind: "choose",
      providers: BOTH,
    });
  });

  it("resumes the active import in place of the choice", () => {
    const current = storyImportRow({ provider: "discord", sourceWorkspaceName: "Pixel Guild" });

    expect(sourcePickerView({ providers: BOTH, current, redirecting: false })).toEqual({
      kind: "continue",
      provider: "discord",
      workspaceName: "Pixel Guild",
    });
  });

  it("offers the choice again once the current import is over", () => {
    for (const status of ["completed", "failed"] as const) {
      const current = storyImportRow({ status });

      expect(sourcePickerView({ providers: BOTH, current, redirecting: false })).toEqual({
        kind: "choose",
        providers: BOTH,
      });
    }
  });

  it("ignores an active import whose provider is switched off", () => {
    const current = storyImportRow({ provider: "discord" });

    expect(sourcePickerView({ providers: ["slack"], current, redirecting: false })).toEqual({
      kind: "choose",
      providers: ["slack"],
    });
  });
});

import { cleanup, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import SourcePickerStory from "./SourcePickerStory.svelte";

afterEach(cleanup);

describe("ImportSourceStep", () => {
  it("offers Back to Settings instead of skipping when opened from Settings", () => {
    render(SourcePickerStory, {
      providers: ["slack", "discord"],
      current: null,
      fromSettings: true,
    });

    expect(screen.getByRole("button", { name: "Back" })).not.toBeNull();
    expect(screen.queryByRole("button", { name: "Skip for now" })).toBeNull();
  });

  it("lets onboarding skip the import", () => {
    render(SourcePickerStory, { providers: ["slack", "discord"], current: null });

    expect(screen.getByRole("button", { name: "Skip for now" })).not.toBeNull();
  });
});

import { cleanup, render, screen } from "@testing-library/svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import SettingsMobileBackButton from "./SettingsMobileBackButton.svelte";

const findBySlug = vi.hoisted(() => vi.fn((args: { teamSlug: string }) => args));

vi.mock("@reintersect/zero", () => ({ queries: { circles: { findBySlug } } }));

vi.mock("$lib/components/zero", () => ({
  useZeroQuery: (createQuery: () => unknown) => {
    createQuery();

    return {
      current: { emoji: "🧭", name: "Design systems" },
      loading: false,
    };
  },
}));

beforeEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("SettingsMobileBackButton", () => {
  it("uses the lightweight circle lookup for its title", () => {
    render(SettingsMobileBackButton, {
      props: {
        ariaLabel: "Back to circle settings",
        circleSlug: "design-systems",
        label: "Back to circle settings",
        onclick: vi.fn(),
      },
    });

    expect(findBySlug).toHaveBeenCalledWith({ teamSlug: "design-systems" });
    expect(screen.getByText("Design systems")).toBeTruthy();
  });
});

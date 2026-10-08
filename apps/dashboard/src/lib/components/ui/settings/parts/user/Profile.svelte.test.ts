import { m } from "@reintersect/copy/messages";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import Profile from "./Profile.svelte";

const { query } = vi.hoisted(() => ({
  query: {
    current: undefined,
    error: undefined as { message: string } | undefined,
    stale: false,
    loading: false,
    notFound: false,
    refetch: vi.fn(),
  },
}));

vi.mock("$lib/components/zero", () => ({ useZeroQuery: () => query }));

afterEach(() => {
  cleanup();
  query.error = undefined;
  query.loading = false;
  query.notFound = false;
  query.refetch.mockClear();
});

describe("Profile query states", () => {
  it("announces loading instead of rendering an empty form", () => {
    query.loading = true;
    render(Profile);

    expect(screen.getByRole("status").getAttribute("aria-busy")).toBe("true");
  });

  it("lets a failed query retry", async () => {
    query.error = { message: "Disconnected" };
    render(Profile);

    expect(screen.getByRole("alert").textContent).toContain(
      m.common_feedback_settings_load_failed(),
    );
    await fireEvent.click(screen.getByRole("button", { name: m.common_actions_retry() }));
    expect(query.refetch).toHaveBeenCalledOnce();
  });

  it("distinguishes missing profile from loading", () => {
    query.notFound = true;
    render(Profile);

    expect(screen.getByRole("status").textContent).toContain(
      m.common_feedback_settings_unavailable(),
    );
    expect(screen.getByRole("status").hasAttribute("aria-busy")).toBe(false);
  });
});

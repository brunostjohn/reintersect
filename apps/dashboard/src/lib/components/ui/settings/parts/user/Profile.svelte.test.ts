import { m } from "@reintersect/copy/messages";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Profile from "./Profile.svelte";

const { memberQuery, workspaceQuery, mutate } = vi.hoisted(() => ({
  memberQuery: {
    current: undefined as Record<string, unknown> | undefined,
    error: undefined as { message: string } | undefined,
    notFound: false,
    refetch: vi.fn(),
  },
  workspaceQuery: { current: { name: "Design systems" } },
  mutate: vi.fn(),
}));

vi.mock("@reintersect/zero", () => ({
  mutators: { member: { updateProfile: {} } },
  queries: {
    people: { meMember: () => "people.meMember" },
    orgs: { current: () => "orgs.current" },
  },
}));
vi.mock("$lib/components/zero", () => ({
  useZeroQuery: (query: () => string) =>
    query() === "orgs.current" ? workspaceQuery : memberQuery,
  useZeroMutation: () => ({ isPending: false, mutate }),
}));
vi.mock("./ProfilePhotoRow.svelte", () => ({ default: vi.fn() }));
vi.mock("./ProfileCardSection.svelte", () => ({ default: vi.fn() }));
vi.mock("$lib/components/ui/settings/parts/organisation/domain", () => ({
  HiddenJoinOfferNotice: vi.fn(),
}));

const ME = {
  id: "member-1",
  subtitle: "Product designer",
  user: { firstName: "Ana", lastName: "Kim", email: "ana@example.com", image: null },
};

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  memberQuery.current = undefined;
  memberQuery.error = undefined;
  memberQuery.notFound = false;
  memberQuery.refetch.mockClear();
  mutate.mockClear();
});

describe("Profile", () => {
  it("announces loading instead of rendering an empty form", () => {
    render(Profile);

    expect(screen.getByRole("status").getAttribute("aria-busy")).toBe("true");
  });

  it("lets a failed query retry", async () => {
    memberQuery.error = { message: "Disconnected" };
    render(Profile);

    expect(screen.getByRole("alert").textContent).toContain(
      m.common_feedback_settings_load_failed(),
    );
    await fireEvent.click(screen.getByRole("button", { name: m.common_actions_try_again() }));
    expect(memberQuery.refetch).toHaveBeenCalledOnce();
  });

  it("distinguishes a missing profile from loading", () => {
    memberQuery.notFound = true;
    render(Profile);

    expect(screen.getByRole("status").textContent).toContain(
      m.common_feedback_settings_unavailable(),
    );
    expect(screen.getByRole("status").hasAttribute("aria-busy")).toBe(false);
  });

  it("merges the workspace title into Profile under the workspace's name", () => {
    memberQuery.current = ME;
    render(Profile);

    expect(screen.getByRole("heading", { name: "In Design systems" })).toBeDefined();
    expect((screen.getByLabelText("Title") as HTMLInputElement).value).toBe("Product designer");
  });

  it("autosaves a changed name after a pause without a saving label", async () => {
    memberQuery.current = ME;
    render(Profile);

    await fireEvent.input(screen.getByLabelText("First name"), { target: { value: " Anna " } });
    expect(mutate).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(500);

    expect(mutate).toHaveBeenCalledWith({ firstName: "Anna" });
    expect(screen.queryByText(/saving/i)).toBeNull();
  });

  it("keeps an empty name local and explains why", async () => {
    memberQuery.current = ME;
    render(Profile);

    await fireEvent.input(screen.getByLabelText("Last name"), { target: { value: "   " } });
    await vi.advanceTimersByTimeAsync(500);

    expect(mutate).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toContain(
      m.settings_user_profile_last_name_required(),
    );
  });
});

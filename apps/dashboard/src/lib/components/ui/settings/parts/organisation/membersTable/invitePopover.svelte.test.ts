import { cleanup, render, screen } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import InvitePopover from "./invitePopover.svelte";

const mocks = vi.hoisted(() => ({
  circleId: "circle-1" as string | undefined,
  circle: undefined as
    | { id: string; name: string; emoji: string; visibility: "private"; slug: string }
    | undefined,
  complete: false,
  form: vi.fn(),
  query: vi.fn(),
}));

vi.mock("nuqs-svelte", () => ({
  parseAsBoolean: { withDefault: () => undefined },
  parseAsString: undefined,
  useQueryState: (key: string) => {
    if (key === "invite") {
      const open = $state({ current: true });
      return open;
    }
    if (key === "circle") return { current: mocks.circleId };
    return { current: undefined };
  },
}));
vi.mock("$lib/components/zero", () => ({
  useZeroQuery: mocks.query,
}));
vi.mock(
  "$lib/components/ui/settings/parts/organisation/membersTable/inviteMemberForm.svelte",
  () => ({ default: mocks.form }),
);

afterEach(cleanup);
beforeEach(() => {
  mocks.circleId = "circle-1";
  mocks.circle = undefined;
  mocks.complete = false;
  mocks.form.mockClear();
  mocks.query.mockImplementation(() => ({
    get current() {
      return mocks.circle;
    },
    get details() {
      return { type: mocks.complete ? "complete" : "unknown" };
    },
  }));
});

describe("invitation circle readiness", () => {
  it("withholds email classification while the requested circle is loading", async () => {
    const circleQuery = $state({
      current: undefined as typeof mocks.circle,
      details: { type: "unknown" },
    });
    mocks.query.mockReturnValue(circleQuery);
    render(InvitePopover);
    expect((await screen.findByRole("status")).textContent).toContain("Loading circle...");
    expect(mocks.form).not.toHaveBeenCalled();

    circleQuery.current = {
      id: "circle-1",
      name: "Private",
      emoji: "",
      visibility: "private",
      slug: "private",
    };
    circleQuery.details.type = "complete";

    await vi.waitFor(() => expect(mocks.form).toHaveBeenCalled());
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("does not offer workspace-only invitation when the requested circle is unavailable", async () => {
    mocks.complete = true;
    render(InvitePopover);
    expect((await screen.findByRole("status")).textContent).toContain(
      "This circle is unavailable.",
    );
    expect(mocks.form).not.toHaveBeenCalled();
  });

  it("offers the form once the target circle is available", async () => {
    mocks.circle = {
      id: "circle-1",
      name: "Private",
      emoji: "",
      visibility: "private",
      slug: "private",
    };
    render(InvitePopover);
    await vi.waitFor(() => expect(mocks.form).toHaveBeenCalled());
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("does not wait for a circle on workspace invitations", async () => {
    mocks.circleId = undefined;
    render(InvitePopover);
    await vi.waitFor(() => expect(mocks.form).toHaveBeenCalled());
    expect(screen.queryByRole("status")).toBeNull();
  });
});

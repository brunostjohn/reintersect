import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import InviteActions from "./InviteActions.svelte";

const cancel = vi.hoisted(() => vi.fn().mockRejectedValue(new Error("Unavailable")));

vi.mock("$lib/effect", () => ({ eq: { mutationOptions: (options: unknown) => options } }));
vi.mock("@tanstack/svelte-query", () => ({
  createMutation: () => ({ isPending: false, mutateAsync: cancel }),
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("InviteActions", () => {
  it("keeps confirmation open when cancellation fails", async () => {
    render(InviteActions, { invitationId: "invite-one", email: "alex@example.com" });
    expect(
      screen.getAllByRole("button", { name: "Actions for alex@example.com", hidden: true }),
    ).toHaveLength(1);
    await fireEvent.click(screen.getByRole("button", { name: "Actions for alex@example.com" }));
    expect(
      screen.getAllByRole("button", { name: "Actions for alex@example.com", hidden: true }),
    ).toHaveLength(1);
    await fireEvent.click(await screen.findByRole("menuitem", { name: "Cancel invite" }));
    const dialog = await screen.findByRole("alertdialog");
    await fireEvent.click(screen.getByRole("button", { name: "Cancel invite" }));
    await vi.waitFor(() => expect(cancel).toHaveBeenCalledWith({ invitationId: "invite-one" }));
    expect(dialog.isConnected).toBe(true);
  });
  it("keeps one invite action trigger while its phone drawer is open", async () => {
    const mediaQuery = window.matchMedia("");
    vi.spyOn(window, "matchMedia").mockImplementation((query) => ({
      ...mediaQuery,
      media: query,
      matches: query.includes("max-width: 767px"),
    }));
    render(InviteActions, { invitationId: "invite-one", email: "alex@example.com" });
    expect(
      screen.getAllByRole("button", { name: "Actions for alex@example.com", hidden: true }),
    ).toHaveLength(1);
    await fireEvent.click(screen.getByRole("button", { name: "Actions for alex@example.com" }));
    expect(
      await screen.findByRole("dialog", { name: "Actions for alex@example.com" }),
    ).toBeDefined();
    expect(
      screen.getAllByRole("button", { name: "Actions for alex@example.com", hidden: true }),
    ).toHaveLength(1);
  });
});

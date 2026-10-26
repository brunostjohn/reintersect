import type { ComponentProps } from "svelte";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { presenceFixture } from "$lib/story/turnStateFixtures";
import WorkspaceMemberRow from "./WorkspaceMemberRowTestHost.svelte";

const { goto, gotoWithinSettings, mutate } = vi.hoisted(() => ({
  goto: vi.fn(),
  gotoWithinSettings: vi.fn(),
  mutate: vi.fn(),
}));

vi.mock("$lib/components/authGuard/context", () => ({
  useAuthContext: () => ({ memberId: "member-self" }),
}));
vi.mock("$lib/components/zero", () => ({
  useZeroMutation: () => ({ isPending: false, mutate }),
}));
vi.mock("$lib/components/ui/AvatarWrapper.svelte", () => ({ default: vi.fn() }));
vi.mock("morphicons/svelte", () => ({ MorphIcon: vi.fn() }));
vi.mock("$app/navigation", () => ({ goto }));
vi.mock("$lib/components/ui/settings/settingsNavigation", () => ({ gotoWithinSettings }));

const ADA = {
  id: "member-ada",
  role: "member",
  subtitle: "Founding engineer",
  user: { firstName: "Ada", lastName: "Lovelace", email: "ada@example.com", image: null },
  ...presenceFixture({ id: "member-ada" }),
};

const renderRow = (props: Partial<ComponentProps<typeof WorkspaceMemberRow>> = {}) =>
  render(WorkspaceMemberRow, {
    props: { member: ADA, isMe: false, divided: false, onopen: vi.fn(), ...props },
  });

const openMenu = async (name: string) => {
  await fireEvent.click(screen.getByRole("button", { name: `Actions for ${name}` }));
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("workspace member row", () => {
  it("offers an inline role select for a member an admin can change", () => {
    renderRow();

    expect(screen.getByRole("combobox", { name: "Role for Ada Lovelace" })).toBeDefined();
    expect(screen.getByText("ada@example.com")).toBeDefined();
    expect(screen.getByText("Founding engineer")).toBeDefined();
  });

  it("shows the owner's role as plain text and never offers removal", async () => {
    renderRow({ member: { ...ADA, role: "owner" }, onremove: vi.fn() });

    expect(screen.queryByRole("button", { name: "Role for Ada Lovelace" })).toBeNull();
    expect(screen.getAllByText("Owner").length).toBeGreaterThan(0);

    await openMenu("Ada Lovelace");
    expect(screen.queryByRole("menuitem", { name: "Remove from workspace…" })).toBeNull();
  });

  it("marks your own row and offers Edit profile instead of a message", async () => {
    renderRow({ member: { ...ADA, id: "member-self", role: "admin" }, isMe: true });

    expect(screen.getByText("You")).toBeDefined();
    expect(screen.queryByRole("button", { name: "Role for Ada Lovelace" })).toBeNull();

    await openMenu("Ada Lovelace");
    await fireEvent.click(await screen.findByRole("menuitem", { name: "Edit profile" }));

    expect(gotoWithinSettings).toHaveBeenCalled();
    expect(screen.queryByRole("menuitem", { name: "Message Ada" })).toBeNull();
  });

  it("keeps the menu actions for another member", async () => {
    const onremove = vi.fn();
    renderRow({ onremove });

    await openMenu("Ada Lovelace");

    expect(await screen.findByRole("menuitem", { name: "Message Ada" })).toBeDefined();
    expect(screen.getByRole("menuitem", { name: "Copy email" })).toBeDefined();

    await fireEvent.click(screen.getByRole("menuitem", { name: "Remove from workspace…" }));
    await vi.waitFor(() => expect(onremove).toHaveBeenCalledOnce());
  });

  it("opens the member drawer from the whole row on narrow rows", async () => {
    const onopen = vi.fn();
    renderRow({ onopen });

    await fireEvent.click(
      screen.getByRole("button", { name: "View member details for Ada Lovelace" }),
    );

    expect(onopen).toHaveBeenCalledOnce();
  });
});

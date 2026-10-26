import type { ComponentProps } from "svelte";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import CircleMemberRow from "./CircleMemberRowTestHost.svelte";

vi.mock("$lib/components/authGuard/context", () => ({
  useAuthContext: () => ({ memberId: "member-self" }),
}));
vi.mock("$lib/components/zero", () => ({
  useZeroMutation: () => ({ isPending: false, mutate: vi.fn() }),
}));
vi.mock("$lib/components/ui/AvatarWrapper.svelte", () => ({ default: vi.fn() }));
vi.mock("morphicons/svelte", () => ({ MorphIcon: vi.fn() }));
vi.mock("$app/navigation", () => ({ goto: vi.fn() }));
vi.mock("$lib/components/ui/settings/settingsNavigation", () => ({ gotoWithinSettings: vi.fn() }));

const clipboard = vi.hoisted(() => ({ copy: vi.fn() }));

vi.mock("@reintersect/ui", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@reintersect/ui")>()),
  copyTextToClipboard: clipboard.copy,
}));

const THEO = {
  subtitle: null,
  user: { firstName: "Theo", lastName: "Laurent", email: "theo@example.com", image: null },
};

const renderRow = (props: Partial<ComponentProps<typeof CircleMemberRow>> = {}) =>
  render(CircleMemberRow, {
    props: {
      memberId: "member-theo",
      role: "member",
      member: THEO,
      isMe: false,
      divided: false,
      slug: "design",
      myRole: "admin",
      visibility: "private",
      onopen: vi.fn(),
      onremove: vi.fn(),
      ...props,
    },
  });

const menuItems = async () => {
  await fireEvent.click(screen.getByRole("button", { name: "Actions for Theo Laurent" }));
  await screen.findByRole("menuitem", { name: "Copy email" });

  return screen.getAllByRole("menuitem").map((item) => item.textContent?.trim());
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("circle member row", () => {
  it("lets a circle admin change roles and remove people from a private circle", async () => {
    renderRow();

    expect(screen.getByRole("combobox", { name: "Role for Theo Laurent" })).toBeDefined();
    expect(await menuItems()).toContain("Remove from circle…");
  });

  it("hides removal on public circles, where people leave by themselves", async () => {
    renderRow({ visibility: "public" });

    expect(await menuItems()).not.toContain("Remove from circle…");
  });

  it("shows roles as text and no removal to plain members", async () => {
    renderRow({ myRole: "member" });

    expect(screen.queryByRole("button", { name: "Role for Theo Laurent" })).toBeNull();
    expect(await menuItems()).toEqual(["Message Theo", "Copy email"]);
  });

  it("copies the full email without opening member details", async () => {
    const onopen = vi.fn();
    clipboard.copy.mockResolvedValue(undefined);
    renderRow({ myRole: "member", onopen });

    await fireEvent.click(screen.getByRole("button", { name: "Copy theo@example.com" }));

    await vi.waitFor(() => expect(clipboard.copy).toHaveBeenCalledWith("theo@example.com"));
    expect(onopen).not.toHaveBeenCalled();
  });

  it("never offers a role change on the owner", () => {
    renderRow({ role: "owner", myRole: "owner" });

    expect(screen.queryByRole("button", { name: "Role for Theo Laurent" })).toBeNull();
  });
});

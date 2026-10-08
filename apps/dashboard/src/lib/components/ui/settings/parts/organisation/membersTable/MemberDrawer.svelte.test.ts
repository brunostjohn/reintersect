import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, expect, it, vi } from "vitest";
import MemberMutationHarness from "./MemberMutationHarness.test.svelte";
import MembersTableMobile from "./MembersTableMobile.svelte";

const mocks = vi.hoisted(() => ({ mutate: vi.fn() }));

vi.mock("$lib/components/authGuard/context", () => ({
  useAuthContext: () => ({ memberId: "member-self" }),
}));
vi.mock("$lib/components/zero", async () => {
  const { createUseZeroMutation } = await import("@reintersect/zero-svelte");
  return { useZeroMutation: createUseZeroMutation(() => undefined) };
});
vi.mock("$lib/components/ui/AvatarWrapper.svelte", () => ({ default: vi.fn() }));
vi.mock("$lib/utils", () => ({
  standardErrorHandler: vi.fn(),
  standardErrorHandlerFactory: vi.fn(),
}));

const member = {
  id: "member-other",
  role: "member",
  user: { firstName: "Ada", lastName: "Lovelace", name: "Ada Lovelace", email: "ada@example.com" },
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it("keeps mobile rows compact and opens member details from the full row", async () => {
  const onSelect = vi.fn();
  render(MembersTableMobile, { members: [member], onSelect });
  expect(screen.queryByRole("combobox")).toBeNull();
  expect(screen.getAllByRole("button")).toHaveLength(1);
  await fireEvent.click(screen.getByRole("button"));
  expect(onSelect).toHaveBeenCalledWith(member);
});

it("shows identity and role in one drawer before removal confirmation", async () => {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("767"),
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  render(MemberMutationHarness, { member, mode: "drawer", zero: { mutateRaw: mocks.mutate } });
  expect(await screen.findByRole("dialog", { name: "Ada Lovelace" })).toBeTruthy();
  expect(screen.getByText("ada@example.com")).toBeTruthy();
  await fireEvent.click(screen.getByRole("button", { name: "Remove from workspace…" }));
  expect(await screen.findByText("Remove Ada Lovelace from this workspace?")).toBeTruthy();
  expect(screen.queryByRole("dialog", { name: "Ada Lovelace" })).toBeNull();
  expect(mocks.mutate).not.toHaveBeenCalled();
});

it("keeps the current member role and removal read-only", () => {
  render(MemberMutationHarness, {
    member: { ...member, id: "member-self" },
    mode: "drawer",
    zero: { mutateRaw: mocks.mutate },
  });
  expect(
    screen.getByRole("button", { name: "Remove from workspace…" }).hasAttribute("disabled"),
  ).toBe(true);
  expect(screen.getByRole("button", { name: "Role" }).hasAttribute("disabled")).toBe(true);
});

it("explains owner restrictions and keeps both controls disabled", () => {
  render(MemberMutationHarness, {
    member: { ...member, role: "owner", subtitle: "Founding engineer" },
    mode: "drawer",
    zero: { mutateRaw: mocks.mutate },
  });
  expect(screen.getByText("Founding engineer")).toBeTruthy();
  expect(screen.getByText("Owners cannot be removed from a workspace.")).toBeTruthy();
  expect(screen.getByText("The workspace owner's role cannot be changed here.")).toBeTruthy();
  expect(
    screen.getByRole("button", { name: "Remove from workspace…" }).hasAttribute("disabled"),
  ).toBe(true);
  expect(screen.getByRole("button", { name: "Role" }).hasAttribute("disabled")).toBe(true);
  expect(screen.getByRole("button", { name: "Copy ada@example.com" })).toBeTruthy();
});

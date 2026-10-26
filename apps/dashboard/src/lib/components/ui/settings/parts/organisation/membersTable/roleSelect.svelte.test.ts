import type { MutatorResultDetails } from "@reintersect/database/zero";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import MemberMutationHarness from "./MemberMutationHarness.test.svelte";

vi.mock("$lib/components/authGuard/context", () => ({
  useAuthContext: () => ({ memberId: "member-self" }),
}));
vi.mock("$lib/components/zero", async () => {
  const { createUseZeroMutation } = await import("@reintersect/zero-svelte");
  return { useZeroMutation: createUseZeroMutation(() => undefined) };
});
vi.mock("$lib/components/ui/AvatarWrapper.svelte", () => ({ default: vi.fn() }));

const success = { type: "success" } satisfies MutatorResultDetails;
const failure = {
  type: "error",
  error: { type: "zero", message: "Rejected" },
} satisfies MutatorResultDetails;

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("workspace member role", () => {
  it.each([
    { id: "member-owner", role: "owner" },
    { id: "member-self", role: "admin" },
  ])("keeps protected roles read-only and describes why", async (member) => {
    const mutateRaw = vi.fn();
    render(MemberMutationHarness, { member, zero: { mutateRaw }, describedBy: "role-reason" });
    const select = screen.getByRole("combobox", { name: "Role" });
    expect(select.hasAttribute("disabled")).toBe(true);
    expect(select.getAttribute("aria-describedby")).toBe("role-reason");
    await fireEvent.click(select);
    expect(mutateRaw).not.toHaveBeenCalled();
  });

  it.each(["client", "server"] as const)("shows a resolved %s error inline", async (phase) => {
    const mutateRaw = vi.fn(() => ({
      client: Promise.resolve(phase === "client" ? failure : success),
      server: Promise.resolve(phase === "server" ? failure : success),
    }));
    render(MemberMutationHarness, { member: { id: "other", role: "member" }, zero: { mutateRaw } });
    await fireEvent.keyDown(screen.getByRole("combobox", { name: "Role" }), { key: "Enter" });
    await fireEvent.pointerUp(await screen.findByRole("option", { name: /Admin/ }));
    expect((await screen.findByRole("alert")).textContent).toContain(
      "Couldn't change this role. Try again.",
    );
    await vi.waitFor(() =>
      expect(screen.getByRole("combobox", { name: "Role" }).hasAttribute("disabled")).toBe(false),
    );
  });

  it("waits for authoritative settlement before enabling the role control", async () => {
    const server = Promise.withResolvers<MutatorResultDetails>();
    const mutateRaw = vi.fn(() => ({ client: Promise.resolve(success), server: server.promise }));
    render(MemberMutationHarness, { member: { id: "other", role: "member" }, zero: { mutateRaw } });
    await fireEvent.keyDown(screen.getByRole("combobox", { name: "Role" }), { key: "Enter" });
    await fireEvent.pointerUp(await screen.findByRole("option", { name: /Admin/ }));
    await vi.waitFor(() =>
      expect(screen.getByRole("combobox", { name: "Role" }).hasAttribute("disabled")).toBe(true),
    );
    expect(mutateRaw).toHaveBeenCalledOnce();
    server.resolve(success);
    await vi.waitFor(() =>
      expect(screen.getByRole("combobox", { name: "Role" }).hasAttribute("disabled")).toBe(false),
    );
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

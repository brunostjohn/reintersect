import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import RoleSelect from "./roleSelect.svelte";

const mocks = vi.hoisted(() => ({ mutate: vi.fn() }));

vi.mock("$lib/components/authGuard/context", () => ({
  useAuthContext: () => ({ memberId: "member-self" }),
}));
vi.mock("$lib/components/zero", () => ({
  useZero: () => ({ mutate: mocks.mutate }),
}));
vi.mock("$lib/utils", () => ({
  standardErrorHandler: vi.fn(),
  standardErrorHandlerFactory: vi.fn(),
}));

afterEach(cleanup);

describe("workspace member role", () => {
  it("keeps the owner's role visible and prevents editing", async () => {
    render(RoleSelect, { value: "owner", id: "member-owner" });
    const select = screen.getByRole("button");

    expect(select.textContent).toContain("Owner");
    expect(select.hasAttribute("disabled")).toBe(true);
    await fireEvent.click(select);
    expect(screen.queryByRole("option")).toBeNull();
    expect(mocks.mutate).not.toHaveBeenCalled();
  });

  it.each(["admin", "member"] as const)("keeps another %s editable", (value) => {
    render(RoleSelect, { value, id: "member-other" });

    expect(screen.getByRole("button").hasAttribute("disabled")).toBe(false);
  });

  it("keeps the current member's role read-only", () => {
    render(RoleSelect, { value: "admin", id: "member-self" });

    expect(screen.getByRole("button").hasAttribute("disabled")).toBe(true);
  });
});

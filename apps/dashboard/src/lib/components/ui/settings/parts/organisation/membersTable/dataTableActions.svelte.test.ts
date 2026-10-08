import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, expect, it, vi } from "vitest";
import DataTableActions from "./dataTableActions.svelte";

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

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it("does not offer self-removal", () => {
  render(DataTableActions, { member: { id: "member-self", role: "admin" }, onRemove: vi.fn() });
  expect(screen.queryByRole("button")).toBeNull();
});

it("hands off removal after closing the actions drawer", async () => {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("767"),
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  const onRemove = vi.fn();
  const member = {
    id: "member-other",
    role: "member",
    user: { name: "Ada Lovelace", email: "ada@example.com" },
  };
  render(DataTableActions, { member, onRemove });
  await fireEvent.click(screen.getByRole("button"));
  expect(await screen.findByRole("dialog")).toBeTruthy();
  await fireEvent.click(screen.getByRole("button", { name: "Remove member" }));
  expect(onRemove).toHaveBeenCalledWith(member);
  expect(mocks.mutate).not.toHaveBeenCalled();
});

it("does not offer owner removal", () => {
  render(DataTableActions, { member: { id: "member-owner", role: "owner" }, onRemove: vi.fn() });
  expect(screen.queryByRole("button")).toBeNull();
});

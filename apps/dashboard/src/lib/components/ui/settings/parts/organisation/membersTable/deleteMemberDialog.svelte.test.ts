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

const member = {
  id: "other",
  role: "member",
  user: { name: "Ada Lovelace", email: "ada@example.com" },
};
const success = { type: "success" } satisfies MutatorResultDetails;
const failure = {
  type: "error",
  error: { type: "zero", message: "Rejected" },
} satisfies MutatorResultDetails;

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("workspace member removal", () => {
  it.each(["client", "server"] as const)(
    "keeps the named confirmation open after a resolved %s failure",
    async (phase) => {
      const mutateRaw = vi.fn(() => ({
        client: Promise.resolve(phase === "client" ? failure : success),
        server: Promise.resolve(phase === "server" ? failure : success),
      }));
      const onSuccess = vi.fn();
      render(MemberMutationHarness, { member, zero: { mutateRaw }, mode: "remove", onSuccess });
      await fireEvent.click(screen.getByRole("button", { name: "Remove member" }));
      expect((await screen.findByRole("alert")).textContent).toContain(
        "Couldn't remove this member. Try again.",
      );
      expect(
        screen.getByRole("alertdialog", { name: "Remove Ada Lovelace from this workspace?" }),
      ).toBeDefined();
      expect(onSuccess).not.toHaveBeenCalled();
    },
  );

  it.each([false, true])(
    "prevents dismissal until server acceptance on phone=%s",
    async (phone) => {
      const mediaQuery = window.matchMedia("");
      vi.spyOn(window, "matchMedia").mockImplementation((query) => ({
        ...mediaQuery,
        media: query,
        matches: phone && query.includes("max-width: 767px"),
      }));
      const server = Promise.withResolvers<MutatorResultDetails>();
      const mutateRaw = vi.fn(() => ({ client: Promise.resolve(success), server: server.promise }));
      const onSuccess = vi.fn();
      render(MemberMutationHarness, { member, zero: { mutateRaw }, mode: "remove", onSuccess });
      await fireEvent.click(screen.getByRole("button", { name: "Remove member" }));
      await vi.waitFor(() =>
        expect(screen.getByRole("button", { name: "Cancel" }).hasAttribute("disabled")).toBe(true),
      );
      await fireEvent.keyDown(document, { key: "Escape" });
      expect(screen.getByText("Remove Ada Lovelace from this workspace?")).toBeDefined();
      expect(onSuccess).not.toHaveBeenCalled();
      server.resolve(success);
      await vi.waitFor(() => expect(onSuccess).toHaveBeenCalledOnce());
      await vi.waitFor(() =>
        expect(screen.queryByText("Remove Ada Lovelace from this workspace?")).toBeNull(),
      );
    },
  );
});

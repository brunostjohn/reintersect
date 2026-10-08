import { cleanup, fireEvent, render, screen, within } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import DataTableTestHost from "./DataTableTestHost.test.svelte";

vi.mock("$lib/components/zero", async () => {
  const zero = await import("@reintersect/zero-svelte");
  return { ...zero, useZeroMutation: zero.createUseZeroMutation(() => undefined) };
});

vi.mock("$lib/components/ui/AvatarWrapper.svelte", async () => ({
  default: (await import("@reintersect/ui")).Skeleton,
}));
vi.mock(
  "$lib/components/ui/settings/parts/organisation/membersTable/invitePopover.svelte",
  async () => ({
    default: (await import("@reintersect/ui")).Skeleton,
  }),
);

vi.mock("$lib/components", async () => ({
  AvatarWrapper: (await import("@reintersect/ui")).Skeleton,
}));

const member = {
  id: "member-other",
  role: "member",
  user: { firstName: "Alex", lastName: "River", name: "Alex River", email: "alex@example.com" },
};
const otherMember = {
  ...member,
  id: "member-another",
  user: { ...member.user, name: "Zoe River", firstName: "Zoe" },
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("workspace member removal target", () => {
  it.each(["desktop", "mobile"])(
    "retains the %s confirmation through optimistic removal and rejection",
    async (surface) => {
      const deferred = Promise.withResolvers<void>();
      const mutate = vi.fn(() => deferred.promise);
      const view = render(DataTableTestHost, { members: [member, otherMember], mutate });

      if (surface === "desktop") {
        await fireEvent.click(screen.getAllByRole("button", { name: "Open menu" })[0]);
        await fireEvent.click(await screen.findByRole("menuitem", { name: "Remove member" }));
      } else {
        await fireEvent.click(
          screen.getByRole("button", { name: "View member details for Alex River" }),
        );
        await fireEvent.click(
          await screen.findByRole("button", { name: "Remove from workspace…" }),
        );
      }

      const confirmation = await screen.findByRole("alertdialog");
      expect(confirmation.textContent).toContain("Remove Alex River from this workspace?");
      await fireEvent.click(within(confirmation).getByRole("button", { name: "Remove member" }));
      await vi.waitFor(() => expect(mutate).toHaveBeenCalledOnce());
      await view.rerender({ members: [otherMember], mutate });
      expect(screen.getByRole("alertdialog").textContent).toContain(
        "Remove Alex River from this workspace?",
      );
      expect(
        within(confirmation)
          .getByRole("button", { name: "Please wait..." })
          .hasAttribute("disabled"),
      ).toBe(true);

      deferred.reject(new Error("Server rejected"));
      expect(await within(confirmation).findByRole("alert")).toBeTruthy();
      expect(screen.getByRole("alertdialog").textContent).toContain(
        "Remove Alex River from this workspace?",
      );
      await vi.waitFor(() => {
        expect(
          within(confirmation)
            .getByRole("button", { name: "Remove member" })
            .hasAttribute("disabled"),
        ).toBe(false);
      });
    },
  );
});

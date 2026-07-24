import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import NoPermission from "$lib/components/notifications/NoPermission.svelte";

afterEach(cleanup);

describe("NoPermission", () => {
  it("shows and locks the enabling state while push setup is pending", async () => {
    const dismiss = vi.fn();
    const enable = vi.fn();
    const view = render(NoPermission, { dismiss, enable, isPending: false });

    await fireEvent.click(screen.getByRole("button", { name: "Enable" }));

    expect(enable).toHaveBeenCalledOnce();

    await view.rerender({ dismiss, enable, isPending: true });

    const dismissButton = screen.getByRole("button", { name: "Dismiss" });
    const enableButton = screen.getByRole("button", { name: "Enabling…" });

    expect((dismissButton as HTMLButtonElement).disabled).toBe(true);
    expect((enableButton as HTMLButtonElement).disabled).toBe(true);
    expect(enableButton.querySelector(".animate-spin")).not.toBeNull();
  });
});

import type { ResponsiveSurface } from "./index";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ResponsiveAlertDialogTest from "./ResponsiveAlertDialog.test.svelte";
import ResponsiveDialogTest from "./ResponsiveDialog.test.svelte";

const surfaces: ResponsiveSurface[] = ["drawer", "dialog"];

beforeEach(() => vi.useFakeTimers());

afterEach(() => {
  cleanup();
  vi.clearAllTimers();
  vi.useRealTimers();
});

describe.each(surfaces)("ResponsiveDialog on the %s surface", (surface) => {
  it("renders the title and description", async () => {
    render(ResponsiveDialogTest, { surface });

    expect(await screen.findByText("Connect Claude Code")).toBeTruthy();
    expect(screen.getByText("Use your Claude subscription.")).toBeTruthy();
  });

  it("renders the children snippet on both surfaces", async () => {
    render(ResponsiveDialogTest, { surface });

    expect((await screen.findByTestId("body")).textContent).toBe("shared body");
  });

  it("prefers the surface-specific snippet over children", async () => {
    render(ResponsiveDialogTest, { surface, splitBody: true });

    expect((await screen.findByTestId("body")).textContent).toBe(
      surface === "drawer" ? "phone body" : "desktop body",
    );
  });

  it("renders nothing while closed", () => {
    render(ResponsiveDialogTest, { surface, open: false });

    expect(screen.queryByText("Connect Claude Code")).toBeNull();
  });
});

describe("ResponsiveDialog surface differences", () => {
  it("gives the dialog a close button and the drawer a drag handle instead", async () => {
    render(ResponsiveDialogTest, { surface: "dialog" });
    expect(await screen.findByRole("button", { name: "Close" })).toBeTruthy();

    cleanup();

    render(ResponsiveDialogTest, { surface: "drawer" });
    await screen.findByText("Connect Claude Code");
    expect(screen.queryByRole("button", { name: "Close" })).toBeNull();
  });

  it("honours dialogHideClose without affecting the drawer", async () => {
    render(ResponsiveDialogTest, { surface: "dialog", dialogHideClose: true });

    await screen.findByText("Connect Claude Code");
    expect(screen.queryByRole("button", { name: "Close" })).toBeNull();
  });
});

describe("ResponsiveDialog parts outside a Root", () => {
  it("fails with a message naming the fix", async () => {
    const { default: Content } = await import("./Content.svelte");

    expect(() => render(Content)).toThrow(/must be used inside <ResponsiveDialog.Root>/);
  });
});

describe("ResponsiveDialog alert variant", () => {
  const openState = () => screen.getByTestId("open-state").textContent;

  it("renders an alertdialog without a close button on the dialog surface", async () => {
    render(ResponsiveAlertDialogTest, { surface: "dialog" });

    expect(await screen.findByRole("alertdialog")).toBeInstanceOf(HTMLElement);
    expect(screen.queryByRole("button", { name: "Close" })).toBeNull();
  });

  it("throws when Action and Cancel render outside an alert root", () => {
    expect(() =>
      render(ResponsiveAlertDialogTest, { surface: "dialog", variant: "dialog" }),
    ).toThrowError(/variant="alert"/);
  });

  describe.each(surfaces)("on the %s surface", (surface) => {
    it("fires the action without closing", async () => {
      const onAction = vi.fn();
      render(ResponsiveAlertDialogTest, { surface, onAction });

      await fireEvent.click(await screen.findByRole("button", { name: "Remove" }));

      expect(onAction).toHaveBeenCalledOnce();
      expect(openState()).toBe("true");
    });

    it("closes on cancel", async () => {
      render(ResponsiveAlertDialogTest, { surface });

      await fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));

      await waitFor(() => expect(openState()).toBe("false"));
    });

    it("ignores a disabled cancel", async () => {
      render(ResponsiveAlertDialogTest, { surface, cancelDisabled: true });

      await fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));

      expect(openState()).toBe("true");
    });
  });
});

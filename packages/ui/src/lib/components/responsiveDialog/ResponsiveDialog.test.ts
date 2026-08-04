import type { ResponsiveSurface } from "./";
import { cleanup, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import ResponsiveDialogTest from "./ResponsiveDialog.test.svelte";

const surfaces: ResponsiveSurface[] = ["drawer", "dialog"];

afterEach(cleanup);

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

import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import DeveloperApps from "./DeveloperApps.test.svelte";
import { STORY_APP_LIST } from "./storyApps";

vi.mock("$lib/effect", async () => (await import("./testEffect")).effectModuleMock());

afterEach(cleanup);

describe("DeveloperApps", () => {
  it("shows a skeleton while loading and a retry when the list fails", async () => {
    const loading = render(DeveloperApps, { props: { apps: "loading" } });
    await tick();

    expect(screen.getByRole("status", { name: "Loading your apps" })).toBeDefined();
    loading.unmount();

    render(DeveloperApps, { props: { apps: "error" } });
    await tick();

    expect(screen.getByText("We couldn't load your apps.")).toBeDefined();
    expect(screen.getByRole("button", { name: "Try again" })).toBeDefined();
  });

  it("offers the scaffold command when there are no apps", async () => {
    render(DeveloperApps, { props: { apps: [] } });
    await tick();

    expect(screen.getByText("No apps yet")).toBeDefined();
    expect(screen.getByText("npm create reintersect@latest")).toBeDefined();
    expect(screen.getByRole("button", { name: "New app" })).toBeDefined();
  });

  it("links each app to its settings with its slug and facts", async () => {
    render(DeveloperApps, { props: { apps: STORY_APP_LIST } });
    await tick();

    const link = screen.getByRole("link", { name: /Linear Triage/ });

    expect(link.getAttribute("href")).toBe("/settings/developer/apps/app-self-hosted");
    expect(screen.getByText("linear-triage")).toBeDefined();
    expect(screen.getByText("Self-hosted · Private")).toBeDefined();
    expect(screen.getByText("Go or no-go checks before every production deploy.")).toBeDefined();
  });

  it("puts an optional icon tile beside the new app's name and refuses files that aren't images", async () => {
    render(DeveloperApps, { props: { apps: [] } });
    await fireEvent.click(screen.getByRole("button", { name: "New app" }));

    const tile = await screen.findByRole("button", { name: "Add an icon" });
    const pdf = new File(["%PDF-1.7"], "launch-plan.pdf", { type: "application/pdf" });

    await fireEvent.drop(tile, { dataTransfer: { files: [pdf], types: ["Files"] } });

    expect((await screen.findByRole("alert")).textContent).toBe(
      "Use a PNG, JPEG, GIF, WebP or AVIF image.",
    );
    expect(tile.getAttribute("aria-describedby")).toBe("create-app-icon-issue");
    expect(screen.queryByRole("button", { name: "Remove icon" })).toBeNull();
    expect(screen.getByRole("button", { name: "Create app" })).toBeDefined();
  });
});

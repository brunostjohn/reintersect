import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import GuestRecapView from "./GuestRecapView.svelte";
import { guestRecapFixture } from "./recapFixtures";

class NoopResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

beforeAll(() => {
  vi.stubGlobal("ResizeObserver", NoopResizeObserver);
});

afterEach(() => {
  cleanup();
});

afterAll(() => {
  vi.unstubAllGlobals();
});

describe("GuestRecapView", () => {
  it("gives a guest the summary only, with no transcript, chat or time chips", () => {
    const { container } = render(GuestRecapView, { recap: guestRecapFixture() });

    expect(screen.getByRole("region", { name: "Meeting summary" })).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Transcript and chat" })).toBeNull();
    expect(container.querySelector("[data-recap-panel-link]")).toBeNull();
    expect(container.querySelector("[data-seg], [data-recap-message]")).toBeNull();
    expect(screen.queryByRole("button", { name: /in the transcript$/u })).toBeNull();
  });

  it("heads an untitled call with the workspace and never with the conversation", () => {
    const { container } = render(GuestRecapView, { recap: guestRecapFixture({ title: null }) });

    expect(screen.getByRole("heading", { level: 1 }).textContent?.trim()).toBe("Meeting with Acme");
    expect(container.textContent).not.toContain("Importer rollout");
  });

  it("hands a chip pick to the host", async () => {
    const onViewChange = vi.fn();
    const { container } = render(GuestRecapView, { recap: guestRecapFixture(), onViewChange });

    const chip = container.querySelector<HTMLElement>('[data-view="next-steps"]');

    if (chip === null) throw new Error("The summary offers a next steps chip");

    await fireEvent.click(chip);

    expect(onViewChange).toHaveBeenCalledWith("next-steps");
  });

  it("marks the guest's own action item and credits Reintersect", () => {
    render(GuestRecapView, { recap: guestRecapFixture() });

    expect(screen.getByText("Priya Shah (you)")).toBeTruthy();
    expect(
      screen
        .getByRole("link", { name: "Transcribed and summarised with Reintersect" })
        .getAttribute("href"),
    ).toBe("https://reintersect.com");
  });

  it("keeps the guest recap's top padding and lines the wordmark up with the column", () => {
    const { container } = render(GuestRecapView, { recap: guestRecapFixture() });

    const column = container.querySelector("[class*='@container/recap']");
    const wordmark = container.querySelector("header > div");

    expect(column?.classList).toContain("lg:pt-8");
    expect(column?.classList).toContain("max-w-[46rem]");
    expect(column?.classList).not.toContain("lg:pt-2");
    expect(wordmark?.classList).toContain("max-w-[46rem]");
  });

  it("shows the start time in the viewer's zone once mounted", async () => {
    render(GuestRecapView, { recap: guestRecapFixture() });

    await waitFor(() => expect(screen.queryByText(/UTC/)).toBeNull());
  });
});

import { cleanup, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import StartedFromChipTestHost from "./StartedFromChipTestHost.svelte";

const zero = vi.hoisted(() => ({ rows: [] as unknown[] }));

vi.mock("$app/paths", () => ({ base: "" }));
vi.mock("$lib/components/zero", () => ({
  useZeroQuery: () => ({
    get current() {
      return zero.rows;
    },
  }),
}));

const titleDocument = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const post = (title: string, teamSlug: string | undefined = "product") => ({
  id: "post-1",
  title: titleDocument(title),
  team: teamSlug === undefined ? undefined : { slug: teamSlug, emoji: "💡", name: "Product" },
});

afterEach(() => {
  cleanup();
  zero.rows = [];
});

describe("StartedFromChip", () => {
  it("links to the conversation it was started from and names it", () => {
    zero.rows = [post("Rename the mobile Boards tab")];
    render(StartedFromChipTestHost, { postId: "post-1" });

    const chip = screen.getByTestId("startedFromChip");
    expect(chip.tagName).toBe("A");
    expect(chip.getAttribute("href")).toBe("/circles/product/conversation/post-1");
    expect(chip.textContent?.replace(/\s+/gu, " ").trim()).toBe(
      "Started from Rename the mobile Boards tab",
    );
  });

  it("links a chat continued from a thread back to that thread's root reply", () => {
    zero.rows = [post("Billing migration rollout")];
    render(StartedFromChipTestHost, { postId: "post-1", replyId: "reply-root" });

    const chip = screen.getByTestId("startedFromChip");
    expect(chip.tagName).toBe("A");
    expect(chip.getAttribute("href")).toBe("/circles/product/conversation/post-1#reply-reply-root");
    expect(chip.textContent?.replace(/\s+/gu, " ").trim()).toBe(
      "Continued from a thread in Billing migration rollout",
    );
  });

  it("offers the link as a way back", () => {
    zero.rows = [post("Rename the mobile Boards tab")];
    render(StartedFromChipTestHost, { postId: "post-1" });

    const chip = screen.getByTestId("startedFromChip");
    expect(chip.className).not.toContain("underline");
    expect(chip.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
  });

  it("stays an inert chip when the conversation is out of reach", () => {
    zero.rows = [];
    render(StartedFromChipTestHost, { postId: "post-1" });

    const chip = screen.getByTestId("startedFromChip");
    expect(chip.tagName).toBe("SPAN");
    expect(chip.className).not.toContain("hover:underline");
    expect(chip.textContent).toContain("Untitled conversation");
  });

  it("keeps the title on one line so a long one can ellipsise", () => {
    zero.rows = [post("A title that runs on well past the width this chip is allowed to take")];
    render(StartedFromChipTestHost, { postId: "post-1" });

    const title = screen.getByTestId("startedFromChip").querySelector("span:last-of-type");
    expect(title?.className).toContain("truncate");
    expect(title?.className).toContain("max-w-[220px]");
  });
});

import type { RepositoryMemoryCard } from "./repositoryMemoryCardQuery";
import { cleanup, render, screen } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import RepositoryMemoryCardBlock from "./RepositoryMemoryCardBlock.svelte";

const capture = vi.hoisted(() => vi.fn());

vi.mock("$lib/analytics", () => ({ analytics: { capture } }));

const DAY_MS = 86_400_000;
const FULL_NAME = "reintersect/dashboard";

const PERMALINK = "/circles/design-systems/posts/storybook-first";

const card = (overrides: Partial<RepositoryMemoryCard> = {}): RepositoryMemoryCard => ({
  enabled: true,
  narrative: null,
  facts: [],
  lastChange: null,
  ...overrides,
});

const populated = card({
  narrative: "Every read in the dashboard goes through Zero.",
  facts: [
    {
      memoryId: "memory-decision",
      text: "New settings surfaces ship with a story",
      kind: "decision",
      recordedOn: Date.now() - 3 * DAY_MS,
      permalink: PERMALINK,
    },
    {
      memoryId: "memory-knowledge",
      text: "Zero queries live in packages/zero",
      kind: "knowledge",
      recordedOn: Date.now() - 21 * DAY_MS,
      permalink: null,
    },
  ],
});

beforeEach(() => {
  capture.mockClear();
});

afterEach(cleanup);

describe("RepositoryMemoryCardBlock", () => {
  it("renders nothing when memory has nothing for the repository", () => {
    render(RepositoryMemoryCardBlock, {
      repositoryId: "repository-empty",
      fullName: FULL_NAME,
      card: card(),
      ready: true,
    });

    expect(screen.queryByText("From memory")).toBeNull();

    cleanup();
    render(RepositoryMemoryCardBlock, {
      repositoryId: "repository-disabled",
      fullName: FULL_NAME,
      card: card({ enabled: false, narrative: "Hidden narrative" }),
      ready: true,
    });

    expect(screen.queryByText("From memory")).toBeNull();

    cleanup();
    render(RepositoryMemoryCardBlock, {
      repositoryId: "repository-failed",
      fullName: FULL_NAME,
      card: null,
      ready: false,
    });

    expect(screen.queryByText("From memory")).toBeNull();
    expect(capture).not.toHaveBeenCalled();
  });

  it("renders the narrative, the facts and their kind words", () => {
    render(RepositoryMemoryCardBlock, {
      repositoryId: "repository-populated",
      fullName: FULL_NAME,
      card: populated,
      ready: true,
    });

    expect(screen.getByText("From memory")).toBeTruthy();
    expect(screen.getByText(FULL_NAME)).toBeTruthy();
    expect(screen.getByText("Every read in the dashboard goes through Zero.")).toBeTruthy();
    expect(screen.getByText("New settings surfaces ship with a story")).toBeTruthy();
    expect(screen.getByText("Zero queries live in packages/zero")).toBeTruthy();
    expect(screen.getByText("decided")).toBeTruthy();
    expect(screen.getByText("know-how")).toBeTruthy();
  });

  it("captures the shown event once for a repository", () => {
    render(RepositoryMemoryCardBlock, {
      repositoryId: "repository-shown",
      fullName: FULL_NAME,
      card: populated,
      ready: true,
    });

    expect(capture).toHaveBeenCalledTimes(1);
    expect(capture).toHaveBeenCalledWith("repository_card_shown", {
      repository_id: "repository-shown",
      fact_count: 2,
      has_narrative: true,
    });

    cleanup();
    render(RepositoryMemoryCardBlock, {
      repositoryId: "repository-shown",
      fullName: FULL_NAME,
      card: populated,
      ready: true,
    });

    expect(capture).toHaveBeenCalledTimes(1);
  });

  it("links a fact row to its permalink", () => {
    render(RepositoryMemoryCardBlock, {
      repositoryId: "repository-linked",
      fullName: FULL_NAME,
      card: populated,
      ready: true,
    });

    const link = screen.getByRole("link", { name: /New settings surfaces ship with a story/u });

    expect(link.getAttribute("href")).toBe(PERMALINK);
    expect(screen.getAllByRole("link")).toHaveLength(1);
  });
});

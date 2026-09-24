import { cleanup, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import CopiedFromChip from "./CopiedFromChip.svelte";

const source = vi.hoisted(() => ({
  current: undefined as { id: string } | undefined,
  complete: false,
}));

vi.mock("$app/paths", () => ({ resolve: (path: string) => path }));

vi.mock("@reintersect/zero", () => ({
  queries: { ai: { conversation: (args: unknown) => ({ kind: "conversation", args }) } },
}));

vi.mock("@reintersect/zero-svelte", () => ({
  useZeroQuery: () => ({
    get current() {
      return source.current;
    },
    get complete() {
      return source.complete;
    },
  }),
}));

const chipText = "Copied from a shared conversation";

afterEach(() => {
  cleanup();
  source.current = undefined;
  source.complete = false;
});

describe("CopiedFromChip", () => {
  it("links to the source once the query confirms the reader can open it", () => {
    source.current = { id: "source-1" };
    source.complete = true;
    render(CopiedFromChip, { copiedFromId: "source-1" });

    const chip = screen.getByText(chipText).closest("a");

    expect(chip).not.toBeNull();
    expect(chip?.getAttribute("href")).toBe("/agents/source-1");
  });

  it("stays inert while the source is still unconfirmed", () => {
    source.current = { id: "source-1" };
    source.complete = false;
    render(CopiedFromChip, { copiedFromId: "source-1" });

    expect(screen.getByText(chipText).closest("a")).toBeNull();
  });

  it("stays inert when the source is out of reach", () => {
    source.complete = true;
    render(CopiedFromChip, { copiedFromId: "source-1" });

    expect(screen.getByText(chipText).closest("a")).toBeNull();
  });

  it("keeps the label on one line so it ellipsises before the title does", () => {
    source.complete = true;
    render(CopiedFromChip, { copiedFromId: "source-1" });

    expect(screen.getByText(chipText).className).toContain("truncate");
  });
});

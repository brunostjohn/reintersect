import type { ChainPart } from "./types";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import AssetReadGroupActivity from "./AssetReadGroupActivity.svelte";
import { renderAssetPageFixture, viewAssetFixture } from "./assetReadFixtures";
import { groupAssetReads } from "./assetReadGroups";
import { previewOf } from "./chainPreviewFixtures";

afterEach(() => cleanup());

const groupOf = (parts: ChainPart[]) => {
  const [row] = groupAssetReads(
    parts.map((part, partIndex) => ({ kind: "part", part, partIndex })),
  );

  if (row?.kind !== "assetReads") throw new Error("expected one asset read group");

  return row.parts;
};

const READS = [
  viewAssetFixture({ assetId: "a", range: { kind: "page", from: 1, to: 2 } }),
  viewAssetFixture({ assetId: "a", range: { kind: "page", from: 3, to: 3 } }),
];

const reads = groupOf(READS);

const renderGroup = (parts: ReturnType<typeof groupOf>) =>
  render(AssetReadGroupActivity, { parts, isLast: true, shimmer: false, live: false });

const textOf = (container: HTMLElement) => container.textContent?.replace(/\s+/g, " ").trim();

describe("AssetReadGroupActivity", () => {
  it("rolls the count while the chain is live", () => {
    const { container } = render(AssetReadGroupActivity, {
      parts: reads,
      isLast: true,
      shimmer: false,
      live: true,
    });

    expect(container.querySelector(".rolling-number")).not.toBeNull();
    expect(container.textContent?.replace(/\s+/g, " ")).toContain("Viewed");
    expect(container.textContent).toContain("pages from sample.pdf.");
  });

  it("renders plain text once the message is final", () => {
    const { container } = render(AssetReadGroupActivity, {
      parts: reads,
      isLast: true,
      shimmer: false,
      live: false,
    });

    expect(container.querySelector(".rolling-number")).toBeNull();
    expect(screen.getByText("Viewed 3 pages from sample.pdf.")).not.toBeNull();
  });

  it("renders the same collapsed line and expanded steps from previews", async () => {
    const parts = [
      ...READS,
      viewAssetFixture({ assetId: "a", delivery: "outline" }),
      renderAssetPageFixture("a", 7),
    ];
    const full = renderGroup(groupOf(parts));
    const preview = renderGroup(groupOf(parts.map((part) => previewOf(part))));

    expect(textOf(preview.container)).toBe(textOf(full.container));

    await fireEvent.click(within(full.container).getByRole("button"));
    await fireEvent.click(within(preview.container).getByRole("button"));

    expect(within(preview.container).getAllByRole("listitem")).toHaveLength(4);
    expect(textOf(preview.container)).toBe(textOf(full.container));
  });
});

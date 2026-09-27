import type { ChainPart } from "./types";
import { cleanup, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import AssetReadGroupActivity from "./AssetReadGroupActivity.svelte";
import { viewAssetFixture } from "./assetReadFixtures";
import { groupAssetReads } from "./assetReadGroups";

afterEach(() => cleanup());

const groupOf = (parts: ChainPart[]) => {
  const [row] = groupAssetReads(
    parts.map((part, partIndex) => ({ kind: "part", part, partIndex })),
  );

  if (row?.kind !== "assetReads") throw new Error("expected one asset read group");

  return row.parts;
};

const reads = groupOf([
  viewAssetFixture({ assetId: "a", range: { kind: "page", from: 1, to: 2 } }),
  viewAssetFixture({ assetId: "a", range: { kind: "page", from: 3, to: 3 } }),
]);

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
});

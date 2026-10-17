import type { BlockUiAssetAdapter } from "@reintersect/tiptap-svelte/integrationBlocks";
import type { IntegrationInstalledApps } from "./integrationApps.svelte";
import { describe, expect, it, vi } from "vitest";
import { provideIntegrationAppData } from "./integrationAppData";

const provided = vi.hoisted(() => ({ assets: undefined as BlockUiAssetAdapter | undefined }));

vi.mock("@reintersect/tiptap-svelte/integrationBlocks", () => ({
  setBlockUiAssetAdapter: (adapter: BlockUiAssetAdapter) => {
    provided.assets = adapter;
  },
  setIntegrationAppAdapter: () => undefined,
}));

vi.mock("@reintersect/tiptap-svelte", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@reintersect/tiptap-svelte")>()),
  setAppMentionAdapter: () => undefined,
}));

const assets = () => {
  provideIntegrationAppData({} as IntegrationInstalledApps);

  if (!provided.assets) throw new Error("the block asset adapter was not provided");

  return provided.assets;
};

const descriptors = (srcset: string | undefined) =>
  (srcset ?? "").split(", ").map((candidate) => candidate.split(" ")[1]);

describe("block image assets", () => {
  it("offers the transformed ladder up to the stored width with the caller's sizes", () => {
    const sources = assets().imageSources?.({ assetId: "asset1", width: 1000, sizes: "384px" });
    const src = new URL(sources?.src ?? "");

    expect(descriptors(sources?.srcset)).toEqual(["320w", "768w", "1000w"]);
    expect(sources?.sizes).toBe("384px");
    expect(src.pathname).toBe("/asset/image/asset1");
    expect(src.searchParams.get("f")).toBe("webp");
  });

  it("offers the whole ladder when the stored width is unknown", () => {
    const sources = assets().imageSources?.({ assetId: "asset1", width: undefined, sizes: "64px" });

    expect(descriptors(sources?.srcset)).toEqual(["320w", "768w", "1536w", "2560w"]);
  });

  it("serves person avatars from the smallest rendition", () => {
    const url = new URL(assets().imageUrl("avatar1") ?? "");

    expect(url.pathname).toBe("/asset/image/avatar1");
    expect(url.searchParams.get("w")).toBe("320");
  });
});

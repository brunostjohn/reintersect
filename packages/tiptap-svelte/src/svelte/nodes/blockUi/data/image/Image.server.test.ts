import type { JSONContent } from "@tiptap/core";
import { IMAGE_MIN_HEIGHT_PX } from "@reintersect/tiptap/isomorphic/blockUiView";
import { render } from "svelte/server";
import { describe, expect, it, vi } from "vitest";
import BlockUiDataStoryHarness from "#svelte/nodes/blockUi/data/BlockUiDataStoryHarness.svelte";
import { node } from "#svelte/nodes/blockUi/data/storyNodes.ts";

vi.mock("#svelte/nodes/blockUi/data/chart/Chart.svelte", () => ({ default: vi.fn() }));

const html = (content: ReadonlyArray<JSONContent>, assets: boolean | "responsive" = true) =>
  render(BlockUiDataStoryHarness, { props: { content, assets } }).body;

const figureOf = (body: string) =>
  body.match(/<figure\b(?:[^>"]|"[^"]*")*data-type="uiImage"(?:[^>"]|"[^"]*")*>/u)?.[0] ?? "";

describe("Image", () => {
  it("resolves the asset and links the full image at its fixed aspect", () => {
    const body = html([
      node("uiImage", {
        assetId: "asset_landscape",
        alt: "Release banner",
        aspect: "16:9",
        size: "md",
      }),
    ]);

    expect(body).toMatch(/<img[^>]*src="data:image\/svg\+xml/u);
    expect(body).toContain('alt="Release banner"');
    expect(body).toContain(`aspect-ratio: ${16 / 9}`);
    expect(body).toContain(`min-height: ${IMAGE_MIN_HEIGHT_PX}px`);
    expect(body).toContain('aria-label="View image: Release banner"');
  });

  it("reserves an auto image's box from its stored size before it loads", () => {
    const body = html([
      node("uiImage", {
        assetId: "asset_portrait",
        alt: "Portrait",
        aspect: "auto",
        size: "sm",
        width: 540,
        height: 960,
      }),
    ]);

    expect(figureOf(body)).toContain(`aspect-ratio: ${540 / 960}`);
  });

  it("reserves a fixed box for an auto image without a stored size, with no letterbox", () => {
    const body = html([
      node("uiImage", { assetId: "asset_sliver", alt: "Sliver", aspect: "auto", size: "sm" }),
    ]);

    const figure = figureOf(body);

    expect(figure).toContain(`min-height: ${IMAGE_MIN_HEIGHT_PX}px`);
    expect(figure).toContain(`aspect-ratio: ${4 / 3}`);
    expect(figure).not.toContain("bg-muted");
    expect(figure).not.toContain("bg-foreground");
  });

  it("renders a thumb square whatever its aspect", () => {
    const body = html([
      node("uiImage", {
        assetId: "asset_portrait",
        decorative: true,
        aspect: "16:9",
        size: "thumb",
      }),
    ]);

    expect(body).toContain("aspect-ratio: 1");
    expect(body).toContain('alt=""');
    expect(body).toContain('aria-hidden="true"');
    expect(body).not.toContain("<a");
  });

  it("renders nothing when the asset cannot be resolved", () => {
    const content = [
      node("uiImage", { assetId: "asset_landscape", alt: "Banner", aspect: "auto", size: "sm" }),
    ];

    expect(html(content, false)).not.toContain('data-type="uiImage"');
    expect(
      html([
        node("uiImage", { assetId: "asset_missing", alt: "Gone", aspect: "auto", size: "sm" }),
      ]),
    ).not.toContain("<img");
  });

  it("asks the host for rendered sources sized to each size class", () => {
    const imageTag = (size: string) =>
      html(
        [node("uiImage", { assetId: "asset_landscape", alt: "Banner", aspect: "auto", size })],
        "responsive",
      ).match(/<img\b[^>]*>/u)?.[0] ?? "";

    expect(imageTag("thumb")).toContain('sizes="64px"');
    expect(imageTag("sm")).toContain('sizes="192px"');
    expect(imageTag("md")).toContain('sizes="384px"');
    expect(imageTag("full")).toMatch(/sizes="\(max-width: [^"]+, 672px"/u);
    expect(imageTag("md")).toMatch(/srcset="data:image\/svg\+xml[^"]* 960w"/u);
  });

  it("keeps the single source for a host without rendered sources", () => {
    const body = html([
      node("uiImage", { assetId: "asset_landscape", alt: "Banner", aspect: "auto", size: "md" }),
    ]);

    expect(body.match(/<img\b[^>]*>/u)?.[0]).not.toContain("srcset");
  });
});

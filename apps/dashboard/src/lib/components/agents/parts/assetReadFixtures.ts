import type { ChainPart } from "./types";

interface Range {
  kind: "page" | "slide" | "sheet" | "section" | "segment";
  label?: string;
  from: number;
  to: number;
  rows?: { from: number; to: number };
}

interface VideoSpan {
  fromMs: number;
  toMs?: number;
  durationMs?: number;
}

export interface ViewAssetFixtureOptions {
  assetId: string;
  fileName?: string;
  range?: Range;
  delivery?: "native" | "text" | "outline";
  pageCount?: number;
  video?: VideoSpan;
  state?: "output-available" | "input-available" | "output-error";
}

const chainPart = (value: unknown) => value as ChainPart;

export const viewAssetFixture = ({
  assetId,
  fileName = "sample.pdf",
  range,
  delivery = "text",
  pageCount,
  video,
  state = "output-available",
}: ViewAssetFixtureOptions) =>
  chainPart({
    type: "tool-ViewAsset",
    toolCallId: `view-${assetId}-${range?.from ?? delivery}`,
    state,
    input: { assetId, page: range?.from, pageEnd: range?.to },
    ...(state === "output-available" && {
      output: {
        assetId,
        fileName,
        mediaCategory: video === undefined ? "pdf" : "video",
        fileSize: 1024,
        delivery,
        pageCount,
        range,
        video,
        url: "https://app.reintersect.com",
      },
    }),
    ...(state === "output-error" && { errorText: "failed" }),
  });

export const renderAssetPageFixture = (assetId: string, page: number, fileName = "sample.pdf") =>
  chainPart({
    type: "tool-RenderAssetPage",
    toolCallId: `render-${assetId}-${page}`,
    state: "output-available",
    input: { assetId, page },
    output: { fileName, page, delivery: "native" },
  });

export const findInAssetFixture = (assetId: string, query: string) =>
  chainPart({
    type: "tool-FindInAsset",
    toolCallId: `find-${assetId}-${query}`,
    state: "output-available",
    input: { assetId, query },
    output: { assetId, fileName: "sample.pdf", results: [] },
  });

import type { JSONContent } from "@tiptap/core";
import type { BlockUiAssetAdapter } from "./types.ts";
import { Option } from "effect";

export const node = (
  type: string,
  attrs?: Record<string, unknown>,
  content?: ReadonlyArray<JSONContent>,
): JSONContent => ({
  type,
  ...(attrs === undefined ? {} : { attrs }),
  ...(content === undefined ? {} : { content: [...content] }),
});

export const text = (value: string): JSONContent => ({ type: "text", text: value });

export const line = (...content: ReadonlyArray<JSONContent | string>) =>
  node(
    "uiText",
    {},
    content.map((part) => (typeof part === "string" ? text(part) : part)),
  );

export const badge = (attrs: Record<string, unknown>) => node("uiBadge", attrs);

export const status = (state: string, label?: string) =>
  node("uiStatus", label === undefined ? { state } : { state, label });

export const person = (attrs: Record<string, unknown>) => node("uiPerson", attrs);

const svgImage = (width: number, height: number, sky: string, hill: string) =>
  `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' width='${width}' height='${height}' viewBox='0 0 ${width} ${height}'><rect width='${width}' height='${height}' fill='${sky}'/><path d='M0 ${height * 0.78} ${width * 0.21} ${height * 0.44} ${width * 0.35} ${height * 0.66} ${width * 0.53} ${height * 0.26} ${width} ${height * 0.88}V${height}H0Z' fill='${hill}'/><circle cx='${width * 0.75}' cy='${height * 0.28}' r='${height * 0.13}' fill='#fbbf24'/></svg>`,
  )}`;

const STORY_IMAGES: Readonly<Record<string, string>> = {
  asset_landscape: svgImage(960, 540, "#334155", "#64748b"),
  asset_square: svgImage(640, 640, "#1e3a8a", "#3b82f6"),
  asset_portrait: svgImage(540, 960, "#14532d", "#22c55e"),
  asset_sliver: svgImage(4000, 40, "#7c2d12", "#f97316"),
  asset_tower: svgImage(40, 4000, "#0f766e", "#5eead4"),
  asset_broken: "data:image/png;base64,AAAA",
  avatar_ada: svgImage(96, 96, "#7c3aed", "#c4b5fd"),
};

export const STORY_ASSETS: BlockUiAssetAdapter = {
  imageUrl: (assetId) => STORY_IMAGES[assetId],
};

export const STORY_RESPONSIVE_ASSETS: BlockUiAssetAdapter = {
  ...STORY_ASSETS,
  imageSources: ({ assetId, sizes }) =>
    Option.getOrUndefined(
      Option.map(Option.fromNullable(STORY_IMAGES[assetId]), (src) => ({
        src,
        srcset: `${src} 960w`,
        sizes,
      })),
    ),
};

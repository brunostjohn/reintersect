import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { Resvg } from "@resvg/resvg-js";

type Scheme = "light" | "dark";

type Artwork = "wordtext" | "mark";

interface Asset {
  readonly name: Artwork;
  readonly width: number;
  readonly height: number;
}

interface ArtworkSvg {
  readonly inner: string;
  readonly minX: number;
  readonly minY: number;
  readonly width: number;
  readonly height: number;
}

const APP_ROOT = resolve(import.meta.dirname, "..");
const REPO_ROOT = resolve(APP_ROOT, "../..");
const OUTPUT_DIR = resolve(APP_ROOT, "static/email");
const WORDMARK_SOURCE = resolve(
  REPO_ROOT,
  "packages/ui/src/lib/components/ui/ReintersectWordmark.svelte",
);
const MARK_SOURCES: Record<Scheme, string> = {
  light: resolve(REPO_ROOT, "docs/logo/light.svg"),
  dark: resolve(REPO_ROOT, "docs/logo/dark.svg"),
};
const GEIST_FILES = resolve(APP_ROOT, "node_modules/@fontsource/geist/files");

const PIXEL_RATIO = 2;
const HALO_PIXELS = 1 * PIXEL_RATIO;
const WORDTEXT_VIEWBOX = { minX: 155, minY: 17, width: 552.7, height: 86.4 };
const MARK_VIEWBOX = { minX: 0, minY: 0, width: 342, height: 369 };
const MARK_WIDTH_IN_WORDMARK = 122.35;
const INK: Record<Scheme, string> = { light: "#09090b", dark: "#fafafa" };
const GEIST_WEIGHTS = [400, 500, 600];

const ASSETS: readonly Asset[] = [
  { name: "wordtext", width: 105, height: 18 },
  { name: "mark", width: 38, height: 40 },
];

const SVELTE_TITLE = /<title>[\s\S]*?<\/title>/u;
const TOP_LEVEL_PATH = /<path\s+d="M(-?[\d.]+)[\s,][^"]*"\s+fill="[^"]*"\s*\/>/gu;

const MASK = /<mask\b[\s\S]*?<\/mask>/gu;
const FILL = /fill="[^"]*"/gu;
const WHITE_FILL = 'fill="#ffffff"';

const svgInner = (source: string) =>
  source.slice(source.indexOf(">", source.indexOf("<svg")) + 1, source.lastIndexOf("</svg>"));

const withLuminanceMasks = (inner: string) =>
  inner.replace(MASK, (mask) => mask.replace(FILL, WHITE_FILL));

const withoutMarkDots = (inner: string) =>
  inner.replace(TOP_LEVEL_PATH, (path, x: string) =>
    Number(x) < MARK_WIDTH_IN_WORDMARK ? "" : path,
  );

const artworkFor = async (name: Artwork, scheme: Scheme): Promise<ArtworkSvg> => {
  if (name === "mark") {
    const mark = svgInner(await readFile(MARK_SOURCES[scheme], "utf8"));

    return { inner: mark.replace(FILL, `fill="${INK[scheme]}"`), ...MARK_VIEWBOX };
  }

  const wordmark = withLuminanceMasks(
    svgInner(await readFile(WORDMARK_SOURCE, "utf8"))
      .replace(SVELTE_TITLE, "")
      .replaceAll("currentColor", INK[scheme]),
  );

  return { inner: withoutMarkDots(wordmark), ...WORDTEXT_VIEWBOX };
};

const haloFor = (inner: string, strokeWidth: number) =>
  `<g stroke="#ffffff" stroke-width="${strokeWidth}" stroke-linejoin="round">${inner
    .replace(FILL, WHITE_FILL)
    .replace(/id="([^"]+)"/gu, 'id="$1-halo"')
    .replace(/url\(#([^)]+)\)/gu, "url(#$1-halo)")}</g>`;

const renderAsset = async (asset: Asset, scheme: Scheme) => {
  const artwork = await artworkFor(asset.name, scheme);
  const canvas = { width: asset.width * PIXEL_RATIO, height: asset.height * PIXEL_RATIO };
  const scale = (canvas.height - HALO_PIXELS * 2) / artwork.height;
  const drawnWidth = artwork.width * scale + HALO_PIXELS * 2;

  if (drawnWidth > canvas.width) {
    throw new Error(
      `${asset.name} needs ${Math.ceil(drawnWidth)}px but its box is ${canvas.width}px`,
    );
  }

  const halo = scheme === "light" ? haloFor(artwork.inner, (HALO_PIXELS * 2) / scale) : "";
  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${canvas.width}" height="${canvas.height}" viewBox="0 0 ${canvas.width} ${canvas.height}">`,
    `<g transform="translate(${HALO_PIXELS} ${HALO_PIXELS}) scale(${scale}) translate(${-artwork.minX} ${-artwork.minY})">`,
    halo,
    artwork.inner,
    "</g></svg>",
  ].join("");
  const png = new Resvg(svg, { font: { loadSystemFonts: false } }).render().asPng();
  const file = `${asset.name}-${scheme}.png`;

  await writeFile(resolve(OUTPUT_DIR, file), png);

  return `${file} ${canvas.width}x${canvas.height}`;
};

await mkdir(OUTPUT_DIR, { recursive: true });

const images = await Promise.all(
  ASSETS.flatMap((asset) => [renderAsset(asset, "light"), renderAsset(asset, "dark")]),
);
const fonts = await Promise.all(
  GEIST_WEIGHTS.map(async (weight) => {
    const file = `geist-${weight}.woff2`;

    await copyFile(
      resolve(GEIST_FILES, `geist-latin-${weight}-normal.woff2`),
      resolve(OUTPUT_DIR, file),
    );

    return file;
  }),
);

process.stdout.write(`Wrote ${[...images, ...fonts].join(", ")} to ${OUTPUT_DIR}\n`);

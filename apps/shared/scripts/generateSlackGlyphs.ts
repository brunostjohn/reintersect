import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { Resvg } from "@resvg/resvg-js";

type IconNode = ReadonlyArray<readonly [string, Readonly<Record<string, string>>]>;

type Artwork =
  | { readonly kind: "lucide"; readonly icon: string }
  | { readonly kind: "path"; readonly source: string; readonly name?: string }
  | { readonly kind: "mark" };

interface Glyph {
  readonly name: string;
  readonly tile: string;
  readonly artwork: Artwork;
}

interface Drawing {
  readonly inner: string;
  readonly viewBox: readonly [number, number, number, number];
}

const APP_ROOT = resolve(import.meta.dirname, "..");
const REPO_ROOT = resolve(APP_ROOT, "../..");
const OUTPUT_DIR = resolve(APP_ROOT, "static/slack");
const LUCIDE_ICONS = resolve(APP_ROOT, "node_modules/@lucide/svelte/dist/icons");
const REFERENCE_ICONS = resolve(
  REPO_ROOT,
  "packages/tiptap-svelte/src/svelte/nodes/externalReference",
);
const EMBED_MARKS = resolve(
  REPO_ROOT,
  "packages/tiptap-svelte/src/svelte/nodes/referenceBlock/embed/providers.ts",
);
const MARK_SOURCE = resolve(REPO_ROOT, "docs/logo/light.svg");

const SIZE = 64;
const RADIUS = 13;
const ART_SIZE = 36;
const INK = "#ffffff";
const NEUTRAL = "#71717a";

const GLYPHS: ReadonlyArray<Glyph> = [
  { name: "linear", tile: "#5e6ad2", artwork: { kind: "path", source: "LinearIcon.svelte" } },
  { name: "github", tile: "#6e7781", artwork: { kind: "path", source: "GithubIcon.svelte" } },
  { name: "granola", tile: "#4f7a4a", artwork: { kind: "path", source: "GranolaIcon.svelte" } },
  { name: "web", tile: "#64748b", artwork: { kind: "lucide", icon: "globe" } },
  { name: "youtube", tile: "#e62117", artwork: { kind: "path", source: "embed", name: "youtube" } },
  { name: "loom", tile: "#625df5", artwork: { kind: "path", source: "embed", name: "loom" } },
  { name: "screen-studio", tile: "#7b61ff", artwork: { kind: "lucide", icon: "monitor-play" } },
  { name: "spotify", tile: "#1db954", artwork: { kind: "path", source: "embed", name: "spotify" } },
  {
    name: "apple-music",
    tile: "#fa243c",
    artwork: { kind: "path", source: "embed", name: "appleMusic" },
  },
  { name: "x", tile: "#52525b", artwork: { kind: "path", source: "embed", name: "x" } },
  {
    name: "instagram",
    tile: "#e1306c",
    artwork: { kind: "path", source: "embed", name: "instagram" },
  },
  { name: "conversation", tile: "#773aed", artwork: { kind: "mark" } },
  { name: "decision", tile: NEUTRAL, artwork: { kind: "lucide", icon: "gavel" } },
  { name: "call", tile: NEUTRAL, artwork: { kind: "lucide", icon: "phone" } },
  { name: "poll", tile: NEUTRAL, artwork: { kind: "lucide", icon: "chart-bar" } },
  { name: "quote", tile: NEUTRAL, artwork: { kind: "lucide", icon: "message-square-quote" } },
  { name: "file", tile: NEUTRAL, artwork: { kind: "lucide", icon: "file-text" } },
  { name: "video", tile: NEUTRAL, artwork: { kind: "lucide", icon: "film" } },
  { name: "why", tile: "#8b8b96", artwork: { kind: "lucide", icon: "brain" } },
];

const ICON_NODE = /const iconNode = (\[.*\]);/u;
const SVG_VIEWBOX = /viewBox="([^"]+)"/u;
const SVG_PATH = /\sd="([^"]+)"/gu;
const MARK_FILL = /fill="#[0-9a-f]{6}"/giu;

const attributes = (attrs: Readonly<Record<string, string>>) =>
  Object.entries(attrs)
    .map(([key, value]) => `${key}="${value}"`)
    .join(" ");

const viewBoxOf = (value: string) => {
  const [minX = 0, minY = 0, width = 24, height = 24] = value.split(/[\s,]+/u).map(Number);

  return [minX, minY, width, height] as const;
};

const lucideDrawing = async (icon: string): Promise<Drawing> => {
  const source = await readFile(resolve(LUCIDE_ICONS, `${icon}.svelte`), "utf8");
  const nodes: IconNode = JSON.parse(ICON_NODE.exec(source)?.[1] ?? "[]");
  const shapes = nodes.map(([tag, attrs]) => `<${tag} ${attributes(attrs)}/>`).join("");

  return {
    inner: `<g fill="none" stroke="${INK}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${shapes}</g>`,
    viewBox: [0, 0, 24, 24],
  };
};

const embedPath = async (name: string) => {
  const source = await readFile(EMBED_MARKS, "utf8");
  const marks = source.slice(source.indexOf("EMBED_PROVIDER_MARKS"));
  const match = new RegExp(`\\b${name}:\\s*"([^"]+)"`, "u").exec(marks);

  if (!match?.[1]) throw new Error(`No embed mark for ${name}`);

  return match[1];
};

const pathDrawing = async (source: string, name: string | undefined): Promise<Drawing> => {
  if (source === "embed" && name !== undefined) {
    return { inner: `<path fill="${INK}" d="${await embedPath(name)}"/>`, viewBox: [0, 0, 24, 24] };
  }

  const svelte = await readFile(resolve(REFERENCE_ICONS, source), "utf8");
  const paths = [...svelte.matchAll(SVG_PATH)].map(([, d]) => `<path fill="${INK}" d="${d}"/>`);

  return {
    inner: paths.join(""),
    viewBox: viewBoxOf(SVG_VIEWBOX.exec(svelte)?.[1] ?? "0 0 24 24"),
  };
};

const markDrawing = async (): Promise<Drawing> => {
  const source = await readFile(MARK_SOURCE, "utf8");
  const inner = source.slice(
    source.indexOf(">", source.indexOf("<svg")) + 1,
    source.lastIndexOf("</svg>"),
  );

  return { inner: inner.replace(MARK_FILL, `fill="${INK}"`), viewBox: viewBoxOf("0 0 342 369") };
};

const drawingOf = (artwork: Artwork) => {
  if (artwork.kind === "lucide") return lucideDrawing(artwork.icon);
  if (artwork.kind === "path") return pathDrawing(artwork.source, artwork.name);

  return markDrawing();
};

const renderGlyph = async ({ name, tile, artwork }: Glyph) => {
  const { inner, viewBox } = await drawingOf(artwork);
  const [minX, minY, width, height] = viewBox;
  const scale = ART_SIZE / Math.max(width, height);
  const offsetX = (SIZE - width * scale) / 2;
  const offsetY = (SIZE - height * scale) / 2;
  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}" viewBox="0 0 ${SIZE} ${SIZE}">`,
    `<rect width="${SIZE}" height="${SIZE}" rx="${RADIUS}" fill="${tile}"/>`,
    `<g transform="translate(${offsetX} ${offsetY}) scale(${scale}) translate(${-minX} ${-minY})">`,
    inner,
    "</g></svg>",
  ].join("");
  const png = new Resvg(svg, { font: { loadSystemFonts: false } }).render().asPng();

  await writeFile(resolve(OUTPUT_DIR, `${name}.png`), png);

  return `${name}.png`;
};

await mkdir(OUTPUT_DIR, { recursive: true });

const written = await Promise.all(GLYPHS.map(renderGlyph));

process.stdout.write(`Wrote ${written.join(", ")} to ${OUTPUT_DIR}\n`);

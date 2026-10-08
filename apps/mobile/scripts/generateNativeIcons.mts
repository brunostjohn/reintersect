import type { BrandGlyph } from "@/components/brand/brandGlyphs";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { Resvg } from "@resvg/resvg-js";
import brandNames from "./nativeBrandIconNames.json" with { type: "json" };
import iconNames from "./nativeIconNames.json" with { type: "json" };

const APP_ROOT = join(import.meta.dirname, "..");
const LUCIDE_ICONS_DIR = join(APP_ROOT, "node_modules", "lucide-static", "icons");
const BRAND_GLYPHS_PATH = join(APP_ROOT, "components", "brand", "brandGlyphs.ts");
const OUTPUT_DIR = join(APP_ROOT, "assets", "native-icons");
const REGISTRY_PATH = join(APP_ROOT, "lib", "nativeIcons.generated.ts");
const BRAND_PREFIX = "brand-";
const POINT_SIZE = 24;
const SCALES = [1, 2, 3];

const { BRAND_GLYPHS }: { BRAND_GLYPHS: Record<string, BrandGlyph> } = await import(
  pathToFileURL(BRAND_GLYPHS_PATH).href
);

const scaleSuffix = (scale: number) => (scale === 1 ? "" : `@${scale}x`);

const fileNamesFor = (name: string) => SCALES.map((scale) => `${name}${scaleSuffix(scale)}.png`);

const squareViewBox = (viewBox: string) => {
  const [x, y, width, height] = viewBox.split(/\s+/).map(Number);
  const side = Math.max(width, height);

  return [x - (side - width) / 2, y - (side - height) / 2, side, side].join(" ");
};

const brandSvg = (name: string) => {
  const glyph = BRAND_GLYPHS[name];
  if (glyph === undefined) throw new Error(`Unknown brand glyph: ${name}`);
  const fillRule = glyph.evenOdd ? "evenodd" : "nonzero";
  const paths = glyph.paths.map(
    (d) => `<path d="${d}" fill="#000000" fill-rule="${fillRule}" clip-rule="${fillRule}"/>`,
  );

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${squareViewBox(glyph.viewBox)}">${paths.join("")}</svg>`;
};

const lucideSvg = async (name: string) =>
  (await readFile(join(LUCIDE_ICONS_DIR, `${name}.svg`), "utf8")).replaceAll(
    "currentColor",
    "#000000",
  );

const renderIcon = async (name: string) => {
  const svg = name.startsWith(BRAND_PREFIX)
    ? brandSvg(name.slice(BRAND_PREFIX.length))
    : await lucideSvg(name);

  await Promise.all(
    SCALES.map((scale) =>
      writeFile(
        join(OUTPUT_DIR, `${name}${scaleSuffix(scale)}.png`),
        new Resvg(svg, { fitTo: { mode: "width", value: POINT_SIZE * scale } }).render().asPng(),
      ),
    ),
  );
};

const registryKey = (name: string) => (/^[a-z][a-z0-9]*$/.test(name) ? name : `"${name}"`);

const registrySource = (sortedNames: readonly string[]) =>
  [
    "export const NATIVE_ICONS = {",
    ...sortedNames.map(
      (name) => `  ${registryKey(name)}: require("@/assets/native-icons/${name}.png"),`,
    ),
    "} as const;",
    "",
    "export type NativeIconName = keyof typeof NATIVE_ICONS;",
    "",
  ].join("\n");

const names = [
  ...new Set([...iconNames, ...brandNames.map((name) => `${BRAND_PREFIX}${name}`)]),
].sort();
const expectedFiles = new Set(names.flatMap(fileNamesFor));

await mkdir(OUTPUT_DIR, { recursive: true });

const staleFiles = (await readdir(OUTPUT_DIR)).filter((file) => !expectedFiles.has(file));

await Promise.all(staleFiles.map((file) => rm(join(OUTPUT_DIR, file))));
await Promise.all(names.map(renderIcon));
await writeFile(REGISTRY_PATH, registrySource(names));

process.stdout.write(
  `Rendered ${names.length} native icons, removed ${staleFiles.length} stale files\n`,
);

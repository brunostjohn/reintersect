import type { MermaidScheme } from "./mermaidDocument";
import type { MermaidRaster } from "./types";
import { Array } from "effect";

export const MERMAID_CACHE_LIMIT = 40;

export const MERMAID_RASTER_PIXEL_BUDGET = 8_000_000;

export interface RenderedMermaid {
  readonly svg: string;
  readonly height: number;
  readonly raster: MermaidRaster | undefined;
}

interface RememberMermaidOptions {
  readonly code: string;
  readonly scheme: MermaidScheme;
  readonly svg: string;
  readonly height: number;
}

interface RememberRasterOptions {
  readonly code: string;
  readonly scheme: MermaidScheme;
  readonly raster: MermaidRaster;
}

interface RasterTrim {
  readonly total: number;
  readonly keys: readonly string[];
}

const rendered = new Map<string, RenderedMermaid>();

const cacheKey = (code: string, scheme: MermaidScheme) => `${scheme}\u0000${code}`;

const refresh = (key: string, entry: RenderedMermaid) => {
  rendered.delete(key);
  rendered.set(key, entry);
};

const rastersOverBudget = () => {
  const entries = Array.fromIterable(rendered.entries());
  const total = Array.reduce(entries, 0, (sum, [, entry]) => sum + (entry.raster?.pixels ?? 0));
  const start: RasterTrim = { total, keys: [] };
  const trim = Array.reduce(entries, start, (current, [key, { raster }]) =>
    current.total <= MERMAID_RASTER_PIXEL_BUDGET || raster === undefined
      ? current
      : { total: current.total - raster.pixels, keys: [...current.keys, key] },
  );

  return trim.keys;
};

const trimRasters = () => {
  for (const key of rastersOverBudget()) {
    const entry = rendered.get(key);
    if (entry !== undefined) rendered.set(key, { ...entry, raster: undefined });
  }
};

export const peekMermaid = (code: string, scheme: MermaidScheme) =>
  rendered.get(cacheKey(code, scheme));

export const knownMermaidHeight = (code: string) =>
  (peekMermaid(code, "light") ?? peekMermaid(code, "dark"))?.height;

export const touchMermaid = (code: string, scheme: MermaidScheme) => {
  const key = cacheKey(code, scheme);
  const hit = rendered.get(key);

  if (hit !== undefined) refresh(key, hit);
};

export const rememberMermaid = ({ code, scheme, svg, height }: RememberMermaidOptions) => {
  const key = cacheKey(code, scheme);

  refresh(key, { svg, height, raster: rendered.get(key)?.raster });

  const oldest = rendered.keys().next();

  if (rendered.size > MERMAID_CACHE_LIMIT && !oldest.done) rendered.delete(oldest.value);
};

export const rememberMermaidRaster = ({ code, scheme, raster }: RememberRasterOptions) => {
  const key = cacheKey(code, scheme);
  const entry = rendered.get(key);

  if (entry === undefined) return;

  refresh(key, { ...entry, raster });
  trimRasters();
};

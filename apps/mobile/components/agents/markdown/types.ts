import type { ImageRef } from "expo-image";
import type { Token } from "marked";
import type { ReactNode } from "react";
import type { MermaidScheme } from "./mermaidDocument";

export type MdxAttributeValue = string | number | boolean;

export type MdxAttributes = Readonly<Record<string, MdxAttributeValue>>;

export interface MdxToken {
  type: "mdx";
  raw: string;
  tagName: string;
  attributes: MdxAttributes;
  tokens: Token[];
}

export interface MathToken {
  type: "math";
  raw: string;
  text: string;
  display: boolean;
}

export type RenderBlocks = (
  tokens: readonly Token[],
  className?: string,
  group?: string,
) => ReactNode;

export interface MdxBlockProps {
  token: MdxToken;
  renderBlocks: RenderBlocks;
}

export interface ChartPoint {
  label: string;
  value: number;
}

export interface MermaidRaster {
  readonly image: ImageRef;
  readonly width: number;
  readonly height: number;
  readonly pixels: number;
}

export interface HeldMermaidRaster {
  readonly scheme: MermaidScheme;
  readonly raster: MermaidRaster;
}

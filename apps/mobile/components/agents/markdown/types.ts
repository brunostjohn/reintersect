import type { Token } from "marked";
import type { ReactNode } from "react";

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

export type RenderBlocks = (tokens: readonly Token[], className?: string) => ReactNode;

export interface MdxBlockProps {
  token: MdxToken;
  renderBlocks: RenderBlocks;
}

export interface ChartPoint {
  label: string;
  value: number;
}

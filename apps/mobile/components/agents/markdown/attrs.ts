import type { MdxAttributeValue, MdxToken } from "./types";
import { isMdxToken } from "./lexer";

export const stringAttr = (value: MdxAttributeValue | undefined) =>
  typeof value === "string" ? value : undefined;

export const boolAttr = (value: MdxAttributeValue | undefined) =>
  value === true || value === "true";

export const numberAttr = (value: MdxAttributeValue | undefined) => {
  if (typeof value === "number") return Number.isFinite(value) ? value : undefined;
  if (typeof value !== "string" || value.trim().length === 0) return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
};

interface EnumAttrOptions<T extends string> {
  values: readonly T[];
  value: MdxAttributeValue | undefined;
  fallback: T;
}

export const enumAttr = <T extends string>({ values, value, fallback }: EnumAttrOptions<T>) =>
  values.find((candidate) => candidate === value) ?? fallback;

export const mdxChildren = (token: MdxToken, tagName: string) =>
  token.tokens.filter(isMdxToken).filter((child) => child.tagName === tagName);

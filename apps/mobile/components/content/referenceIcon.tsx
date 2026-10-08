import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
import { BrandLogo } from "@/components/brand/BrandLogo";

export const renderReferenceIcon = ({ provider }: ExternalReferenceAttrs, size: number) =>
  provider === "github" || provider === "linear" || provider === "granola" ? (
    <BrandLogo name={provider} size={size} tone="secondary" />
  ) : null;

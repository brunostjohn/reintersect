import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { IntegrationReferenceGlyph } from "./integrationReference";

export const renderReferenceIcon = (attrs: ExternalReferenceAttrs, size: number) => {
  if (attrs.provider === "integration") {
    return <IntegrationReferenceGlyph attrs={attrs} size={size} />;
  }

  return attrs.provider === "github" ||
    attrs.provider === "linear" ||
    attrs.provider === "granola" ? (
    <BrandLogo name={attrs.provider} size={size} tone="secondary" />
  ) : null;
};

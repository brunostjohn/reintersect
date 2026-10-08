import type { ModelProvider } from "@reintersect/database";
import type { IntegrationProviderValue } from "@reintersect/effect/schema";
import Svg, { Path } from "react-native-svg";
import { BRAND_GLYPHS } from "@/components/brand/brandGlyphs";
import { type IconTone, useIconColor } from "@/components/native/Icon";

export type BrandName = keyof typeof BRAND_GLYPHS;

export const INTEGRATION_BRANDS = {
  Github: "github",
  Granola: "granola",
  Linear: "linear",
} as const satisfies Record<IntegrationProviderValue, BrandName>;

export const MODEL_PROVIDER_BRANDS = {
  AnthropicClaudeCode: "claude",
  OpenAICodex: "openai",
} as const satisfies Record<ModelProvider, BrandName>;

export interface BrandLogoProps {
  name: BrandName;
  size?: number;
  tone?: IconTone;
  color?: string;
}

export const BrandLogo = ({ name, size = 20, tone = "label", color }: BrandLogoProps) => {
  const toneColor = useIconColor(tone);
  const glyph = BRAND_GLYPHS[name];
  const fill = color ?? toneColor;
  const fillRule = glyph.evenOdd ? "evenodd" : "nonzero";

  return (
    <Svg
      width={size}
      height={size}
      viewBox={glyph.viewBox}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {glyph.paths.map((d) => (
        <Path key={d} d={d} fill={fill} fillRule={fillRule} clipRule={fillRule} />
      ))}
    </Svg>
  );
};

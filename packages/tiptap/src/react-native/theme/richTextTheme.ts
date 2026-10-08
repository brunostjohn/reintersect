import type { EnrichedInputStyle, HtmlStyle } from "react-native-enriched-html";
import { hslWithAlpha, THEME, type ThemeScheme } from "@reintersect/ui-react-native/theme";

export const HEADING_FONT_SIZES = { 1: 22, 2: 20, 3: 17 } as const;

const LINK_COLORS = { light: "#2563eb", dark: "#60a5fa" } as const;

const MENTION_CHIP_ALPHA = 0.1;

export interface BuildEnrichedInputThemeOptions {
  readonly scheme: ThemeScheme;
}

export interface EnrichedInputTheme {
  readonly htmlStyle: HtmlStyle;
  readonly style: EnrichedInputStyle;
  readonly placeholderColor: string;
}

export const buildEnrichedInputTheme = ({
  scheme,
}: BuildEnrichedInputThemeOptions): EnrichedInputTheme => {
  const tokens = THEME[scheme];

  return {
    htmlStyle: {
      a: { color: LINK_COLORS[scheme], textDecorationLine: "underline" },
      blockquote: {
        borderColor: tokens.border,
        borderWidth: 3,
        color: tokens.mutedForeground,
        gapWidth: 12,
      },
      code: {
        backgroundColor: tokens.muted,
        color: tokens.foreground,
      },
      codeblock: {
        backgroundColor: tokens.muted,
        borderRadius: 12,
        color: tokens.foreground,
      },
      h1: { bold: true, fontSize: HEADING_FONT_SIZES[1] },
      h2: { bold: true, fontSize: HEADING_FONT_SIZES[2] },
      h3: { bold: true, fontSize: HEADING_FONT_SIZES[3] },
      mention: {
        backgroundColor: hslWithAlpha(tokens.foreground, MENTION_CHIP_ALPHA),
        color: tokens.foreground,
        textDecorationLine: "none",
      },
      ol: { gapWidth: 8, marginLeft: 16, markerColor: tokens.mutedForeground },
      ul: { bulletColor: tokens.mutedForeground, bulletSize: 6, gapWidth: 8, marginLeft: 16 },
    },
    style: { color: tokens.foreground, fontSize: 17, lineHeight: 22 },
    placeholderColor: tokens.mutedForeground,
  };
};

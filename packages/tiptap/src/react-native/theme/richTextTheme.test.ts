import { THEME } from "@reintersect/ui-react-native/theme";
import { describe, expect, it } from "vitest";
import { buildEnrichedInputTheme, HEADING_FONT_SIZES } from "./richTextTheme";

describe("richTextTheme", () => {
  it("locks heading sizes to the renderer's title2, title3 and headline text styles", () => {
    expect(HEADING_FONT_SIZES).toStrictEqual({ 1: 22, 2: 20, 3: 17 });
  });

  it("derives colours from the scheme tokens", () => {
    const dark = buildEnrichedInputTheme({ scheme: "dark" });
    expect(dark.htmlStyle.blockquote).toStrictEqual({
      borderColor: THEME.dark.border,
      borderWidth: 3,
      color: THEME.dark.mutedForeground,
      gapWidth: 12,
    });
    expect(dark.htmlStyle.codeblock?.backgroundColor).toBe(THEME.dark.muted);
    expect(dark.htmlStyle.a?.color).toBe("#60a5fa");
    expect(dark.style).toStrictEqual({
      color: THEME.dark.foreground,
      fontSize: 17,
      lineHeight: 22,
    });
    expect(dark.placeholderColor).toBe(THEME.dark.mutedForeground);
  });

  it("styles mentions as neutral chips that stay visible on glass in both themes", () => {
    const { htmlStyle } = buildEnrichedInputTheme({ scheme: "light" });
    expect(htmlStyle.mention).toStrictEqual({
      backgroundColor: "hsla(240, 10%, 3.9%, 0.1)",
      color: THEME.light.foreground,
      textDecorationLine: "none",
    });
  });

  it("never styles checkbox lists (schema has no taskList)", () => {
    const { htmlStyle } = buildEnrichedInputTheme({ scheme: "dark" });
    expect("ulCheckbox" in htmlStyle).toBe(false);
  });
});

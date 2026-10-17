export const BRAND = "#773aed";

export const BRAND_DARK = "#9068f7";

const HSL_PATTERN = /^hsl\(\s*([\d.]+)\s+([\d.]+)%\s+([\d.]+)%\s*\)$/;

export const hslWithAlpha = (hslColour: string, alpha: number) => {
  const match = hslColour.match(HSL_PATTERN);

  if (!match) {
    return hslColour;
  }

  return `hsla(${match[1]}, ${match[2]}%, ${match[3]}%, ${alpha})`;
};

export const hslToRgb = (hslColour: string) => {
  const match = hslColour.match(HSL_PATTERN);

  if (!match) {
    return hslColour;
  }

  const hue = Number(match[1]);
  const saturation = Number(match[2]) / 100;
  const lightness = Number(match[3]) / 100;
  const chroma = saturation * Math.min(lightness, 1 - lightness);
  const channel = (offset: number) => {
    const k = (offset + hue / 30) % 12;
    const value = lightness - chroma * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(value * 255);
  };

  return `rgb(${channel(0)}, ${channel(8)}, ${channel(4)})`;
};

export const THEME = {
  light: {
    background: "hsl(0 0% 100%)",
    foreground: "hsl(240 10% 3.9%)",
    card: "hsl(0 0% 100%)",
    cardForeground: "hsl(240 10% 3.9%)",
    popover: "hsl(0 0% 100%)",
    popoverForeground: "hsl(240 10% 3.9%)",
    elevated: "hsl(0 0% 100%)",
    primary: "hsl(240 5.9% 10%)",
    primaryForeground: "hsl(0 0% 98%)",
    brand: "hsl(260 83% 58%)",
    brandForeground: "hsl(0 0% 100%)",
    secondary: "hsl(240 4.8% 95.9%)",
    secondaryForeground: "hsl(240 5.9% 10%)",
    muted: "hsl(240 4.8% 95.9%)",
    mutedForeground: "hsl(240 3.8% 46.1%)",
    accent: "hsl(240 4.8% 95.9%)",
    accentForeground: "hsl(240 5.9% 10%)",
    destructive: "hsl(0 72.2% 50.6%)",
    border: "hsl(240 5.9% 90%)",
    input: "hsl(240 5.9% 90%)",
    ring: "hsl(240 10% 3.9%)",
    grouped: "hsl(0 0% 100%)",
    cell: "hsl(0 0% 100%)",
    tertiary: "hsl(240 5% 64.9%)",
    swipeAction: "hsl(240 5.2% 33.9%)",
    swipeActionForeground: "hsl(0 0% 100%)",
    radius: "0.625rem",
    success: "hsl(135.9 60.4% 29.1%)",
    successForeground: "hsl(0 0% 98%)",
    warning: "hsl(38.1 93.8% 29%)",
    warningForeground: "hsl(0 0% 98%)",
    info: "hsl(211.1 81.8% 41.7%)",
    infoForeground: "hsl(0 0% 98%)",
    done: "hsl(277.2 48.8% 50.6%)",
    doneForeground: "hsl(0 0% 98%)",
    chart1: "hsl(0 0% 9.1%)",
    chart2: "hsl(0 0% 30.2%)",
    chart3: "hsl(0 0% 47.9%)",
    chart4: "hsl(0 0% 64.5%)",
    chart5: "hsl(0 0% 79.3%)",
    toneNeutralInk: "hsl(240 3.8% 37.7%)",
    toneInfoInk: "hsl(211.1 81.8% 37.9%)",
    toneSuccessInk: "hsl(135.9 60.4% 26.5%)",
    toneWarningInk: "hsl(38.1 93.8% 26.5%)",
    toneDangerInk: "hsl(0 72.2% 41.5%)",
    blockChart1: "hsl(0 0% 9%)",
    blockChart2: "hsl(0 0% 20.8%)",
    blockChart3: "hsl(0 0% 31.4%)",
    blockChart4: "hsl(0 0% 41.2%)",
    blockChart5: "hsl(0 0% 50.2%)",
  },
  dark: {
    background: "hsl(240 10% 3.9%)",
    foreground: "hsl(0 0% 98%)",
    card: "hsl(240 10% 3.9%)",
    cardForeground: "hsl(0 0% 98%)",
    popover: "hsl(240 5.9% 10%)",
    popoverForeground: "hsl(0 0% 98%)",
    elevated: "hsl(240 5.9% 10%)",
    primary: "hsl(0 0% 98%)",
    primaryForeground: "hsl(240 5.9% 10%)",
    brand: "hsl(257 90% 69%)",
    brandForeground: "hsl(0 0% 100%)",
    secondary: "hsl(240 3.7% 15.9%)",
    secondaryForeground: "hsl(0 0% 98%)",
    muted: "hsl(240 3.7% 15.9%)",
    mutedForeground: "hsl(240 5% 64.9%)",
    accent: "hsl(240 3.7% 15.9%)",
    accentForeground: "hsl(0 0% 98%)",
    destructive: "hsl(0 72.2% 50.6%)",
    border: "hsl(240 3.7% 15.9%)",
    input: "hsl(240 3.7% 15.9%)",
    ring: "hsl(240 4.9% 83.9%)",
    grouped: "hsl(240 10% 3.9%)",
    cell: "hsl(240 10% 3.9%)",
    tertiary: "hsl(240 5% 34%)",
    swipeAction: "hsl(240 3.8% 46.1%)",
    swipeActionForeground: "hsl(0 0% 100%)",
    success: "hsl(133.4 44.8% 48.7%)",
    successForeground: "hsl(240 5.9% 10%)",
    warning: "hsl(36.3 69.6% 49.5%)",
    warningForeground: "hsl(240 5.9% 10%)",
    info: "hsl(213.3 94.5% 66.7%)",
    infoForeground: "hsl(240 5.9% 10%)",
    done: "hsl(275.4 82.9% 73.4%)",
    doneForeground: "hsl(240 5.9% 10%)",
    chart1: "hsl(0 0% 98%)",
    chart2: "hsl(0 0% 73.1%)",
    chart3: "hsl(0 0% 52.5%)",
    chart4: "hsl(0 0% 35.6%)",
    chart5: "hsl(0 0% 22.9%)",
    toneNeutralInk: "hsl(240 5% 64.9%)",
    toneInfoInk: "hsl(213.3 94.5% 66.7%)",
    toneSuccessInk: "hsl(133.4 44.8% 48.7%)",
    toneWarningInk: "hsl(36.3 69.6% 49.5%)",
    toneDangerInk: "hsl(0 72.2% 64.6%)",
    blockChart1: "hsl(0 0% 98%)",
    blockChart2: "hsl(0 0% 82%)",
    blockChart3: "hsl(0 0% 68.2%)",
    blockChart4: "hsl(0 0% 56.1%)",
    blockChart5: "hsl(0 0% 46.7%)",
    radius: "0.625rem",
  },
};

export type ThemeScheme = keyof typeof THEME;
export type ThemeTokens = (typeof THEME)[ThemeScheme];

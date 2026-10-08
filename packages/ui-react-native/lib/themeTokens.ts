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
    radius: "0.625rem",
    chart1: "hsl(12 76% 61%)",
    chart2: "hsl(173 58% 39%)",
    chart3: "hsl(197 37% 24%)",
    chart4: "hsl(43 74% 66%)",
    chart5: "hsl(27 87% 67%)",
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
    chart1: "hsl(220 70% 50%)",
    chart2: "hsl(160 60% 45%)",
    chart3: "hsl(30 80% 55%)",
    chart4: "hsl(280 65% 60%)",
    chart5: "hsl(340 75% 55%)",
    radius: "0.625rem",
  },
};

export type ThemeScheme = keyof typeof THEME;
export type ThemeTokens = (typeof THEME)[ThemeScheme];

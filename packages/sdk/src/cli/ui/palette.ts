import { defaultTheme, extendTheme } from "@inkjs/ui";
import { createContext, useContext } from "react";

export interface Palette {
  readonly accent?: string;
  readonly success?: string;
  readonly warning?: string;
  readonly danger?: string;
}

interface OptionState {
  readonly isFocused: boolean;
  readonly isSelected: boolean;
}

export const COLOR_PALETTE: Palette = {
  accent: "cyan",
  success: "green",
  warning: "yellow",
  danger: "red",
};

export const paletteFor = (noColor: boolean): Palette => (noColor ? {} : COLOR_PALETTE);

export const PaletteContext = createContext<Palette>(COLOR_PALETTE);

export const usePalette = () => useContext(PaletteContext);

const optionColor = (palette: Palette, { isFocused, isSelected }: OptionState) => {
  if (isFocused) return palette.accent;

  return isSelected ? palette.success : undefined;
};

export const themeFor = (palette: Palette) =>
  extendTheme(defaultTheme, {
    components: {
      Spinner: { styles: { frame: () => ({ color: palette.accent }) } },
      Select: {
        styles: {
          focusIndicator: () => ({ color: palette.accent }),
          selectedIndicator: () => ({ color: palette.success }),
          label: (state: OptionState) => ({ color: optionColor(palette, state) }),
        },
      },
    },
  });

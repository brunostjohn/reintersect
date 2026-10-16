/** @jsxImportSource react */
import type { ReactNode } from "react";
import type { Palette } from "./palette";
import { ThemeProvider } from "@inkjs/ui";
import { useMemo } from "react";
import { PaletteContext, themeFor } from "./palette";

export interface ThemedProps {
  readonly palette: Palette;
  readonly children: ReactNode;
}

export const Themed = ({ palette, children }: ThemedProps) => {
  const theme = useMemo(() => themeFor(palette), [palette]);

  return (
    <ThemeProvider theme={theme}>
      <PaletteContext.Provider value={palette}>{children}</PaletteContext.Provider>
    </ThemeProvider>
  );
};

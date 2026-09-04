// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import {
  resolveTerminalSurface,
  resolveTerminalTheme,
  TERMINAL_ANSI_PALETTE,
  toXtermColor,
} from "./terminalTheme";

const mountTranslucentChild = (surfaceBackground: string) => {
  const surface = document.createElement("div");
  surface.style.backgroundColor = surfaceBackground;

  const wash = document.createElement("div");
  wash.style.backgroundColor = "rgba(0, 0, 0, 0.3)";

  surface.appendChild(wash);
  document.body.appendChild(surface);

  return wash;
};

afterEach(() => {
  document.body.replaceChildren();
});

describe("toXtermColor", () => {
  it("returns colours xterm parses natively unchanged", () => {
    const accepted = ["#18181b", "#fff", "#18181bcc", "rgb(24, 24, 27)", "rgba(24, 24, 27, 0.3)"];

    for (const value of accepted) {
      expect(toXtermColor(value), value).toBe(value);
    }
  });

  it("rewrites the space separated form to the comma form", () => {
    expect(toXtermColor("rgb(24 24 27 / 0.3)")).toBe("rgba(24, 24, 27, 0.3)");
    expect(toXtermColor("rgb(24 24 27)")).toBe("rgb(24, 24, 27)");
  });

  it("rejects colours xterm would silently replace", () => {
    const rejected = [
      "oklch(0.205 0 0)",
      "hsl(240 10% 3.9%)",
      "transparent",
      "currentColor",
      "",
      "   ",
    ];

    for (const value of rejected) {
      expect(toXtermColor(value), value).toBeUndefined();
    }
  });
});

describe("TERMINAL_ANSI_PALETTE", () => {
  it("survives the xterm colour parser unchanged in both schemes", () => {
    for (const [scheme, palette] of Object.entries(TERMINAL_ANSI_PALETTE)) {
      const colors = {
        ...palette.ansi,
        foreground: palette.foreground,
        background: palette.background,
        selection: palette.selection,
        selectionInactive: palette.selectionInactive,
      };

      for (const [key, value] of Object.entries(colors)) {
        expect(toXtermColor(value), `${scheme}.${key}`).toBe(value);
      }
    }
  });
});

describe("resolveTerminalSurface", () => {
  it("finds nothing when every ancestor is transparent", () => {
    expect(resolveTerminalSurface(document.createElement("div"))).toBeUndefined();
  });

  it("walks past a translucent wash to the nearest opaque ancestor", () => {
    const wash = mountTranslucentChild("rgb(255, 255, 255)");

    expect(resolveTerminalSurface(wash)).toEqual({
      background: "rgb(255, 255, 255)",
      scheme: "light",
    });
  });

  it("classifies a dark opaque ancestor as the dark scheme", () => {
    const wash = mountTranslucentChild("rgb(9, 9, 11)");

    expect(resolveTerminalSurface(wash)).toEqual({
      background: "rgb(9, 9, 11)",
      scheme: "dark",
    });
  });
});

describe("resolveTerminalTheme", () => {
  it("falls back to the dark palette when no surface is resolvable", () => {
    const theme = resolveTerminalTheme(document.createElement("div"));

    expect(theme.background).toBe(TERMINAL_ANSI_PALETTE.dark.background);
    expect(theme.cursorAccent).toBe(TERMINAL_ANSI_PALETTE.dark.background);
    expect(theme.selectionBackground).toBe(TERMINAL_ANSI_PALETTE.dark.selection);
    expect(theme).toMatchObject(TERMINAL_ANSI_PALETTE.dark.ansi);
    expect(Object.keys(TERMINAL_ANSI_PALETTE.dark.ansi)).toHaveLength(16);
  });
});

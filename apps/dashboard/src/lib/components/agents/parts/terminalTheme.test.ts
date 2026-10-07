// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  reflowWhenTerminalFontLoads,
  resolveTerminalSurface,
  resolveTerminalTheme,
  TERMINAL_ANSI_PALETTE,
  TERMINAL_FONT_FAMILY,
  toXtermColor,
} from "./terminalTheme";

class FakeFontFaceSet extends EventTarget {
  available = false;
  readonly checked: string[] = [];

  check(font: string) {
    this.checked.push(font);

    return this.available;
  }
}

const installFonts = () => {
  const fonts = new FakeFontFaceSet();

  Object.defineProperty(document, "fonts", { configurable: true, value: fonts });

  return fonts;
};

const recordingTerminal = () => {
  const assigned: string[] = [];
  const options = {
    fontSize: 12,
    get fontFamily() {
      return assigned.at(-1) ?? TERMINAL_FONT_FAMILY;
    },
    set fontFamily(value: string) {
      assigned.push(value);
    },
  };

  return { terminal: { options }, assigned };
};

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

describe("reflowWhenTerminalFontLoads", () => {
  afterEach(() => {
    Reflect.deleteProperty(document, "fonts");
  });

  it("re-measures and reflows once the terminal font finishes loading", () => {
    const fonts = installFonts();
    const { terminal, assigned } = recordingTerminal();
    const reflow = vi.fn();

    reflowWhenTerminalFontLoads({ terminal, reflow });
    fonts.dispatchEvent(new Event("loadingdone"));

    expect(fonts.checked[0]).toBe("12px 'Geist Mono Variable'");
    expect(assigned).toEqual([]);
    expect(reflow).not.toHaveBeenCalled();

    fonts.available = true;
    fonts.dispatchEvent(new Event("loadingdone"));
    fonts.dispatchEvent(new Event("loadingdone"));

    expect(assigned).toEqual(["monospace", TERMINAL_FONT_FAMILY]);
    expect(reflow).toHaveBeenCalledOnce();
  });

  it("leaves the terminal alone when its font is already available", () => {
    const fonts = installFonts();
    const { terminal, assigned } = recordingTerminal();
    const reflow = vi.fn();

    fonts.available = true;
    reflowWhenTerminalFontLoads({ terminal, reflow });
    fonts.dispatchEvent(new Event("loadingdone"));

    expect(assigned).toEqual([]);
    expect(reflow).not.toHaveBeenCalled();
  });

  it("stops listening once disposed", () => {
    const fonts = installFonts();
    const { terminal, assigned } = recordingTerminal();
    const reflow = vi.fn();

    reflowWhenTerminalFontLoads({ terminal, reflow }).dispose();
    fonts.available = true;
    fonts.dispatchEvent(new Event("loadingdone"));

    expect(assigned).toEqual([]);
    expect(reflow).not.toHaveBeenCalled();
  });

  it("does nothing where the document has no font loading API", () => {
    const { terminal, assigned } = recordingTerminal();
    const reflow = vi.fn();

    reflowWhenTerminalFontLoads({ terminal, reflow }).dispose();

    expect(assigned).toEqual([]);
    expect(reflow).not.toHaveBeenCalled();
  });
});

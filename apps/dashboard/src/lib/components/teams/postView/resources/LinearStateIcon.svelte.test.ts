import { cleanup, render } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import LinearStateIcon, {
  CARD_DARK,
  CARD_LIGHT,
  linearStateGlyph,
  readableStateColor,
} from "./LinearStateIcon.svelte";

const PALE = "#e2e2e2";
const VERY_DARK = "#101014";
const READABLE = "#5e6ad2";
const LINEAR_ORANGE = "#fc7840";

const rgb = (hex: string) =>
  [0, 2, 4].map((at) => Number.parseInt(hex.slice(1).slice(at, at + 2), 16) / 255);

const relativeLuminance = (hex: string) => {
  const [red, green, blue] = rgb(hex).map((channel) =>
    channel <= 0.040_45 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
  );

  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
};

const contrastAgainst = (hex: string, surface: string) => {
  const [left, right] = [relativeLuminance(hex), relativeLuminance(surface)];

  return (Math.max(left, right) + 0.05) / (Math.min(left, right) + 0.05);
};

const glyphOf = (stateType: string | null) => {
  const { container } = render(LinearStateIcon, { stateType });

  return container.querySelector("svg")?.getAttribute("data-glyph") ?? null;
};

const tintsOf = (stateType: string, color?: string) => {
  const { container } = render(LinearStateIcon, { stateType, color });
  const { style } = container.querySelector("svg") as SVGSVGElement;

  return {
    light: style.getPropertyValue("--linear-state-light").trim(),
    dark: style.getPropertyValue("--linear-state-dark").trim(),
  };
};

afterEach(cleanup);

describe("linearStateGlyph", () => {
  it("gives every workflow state type Linear reports its own shape", () => {
    expect(linearStateGlyph("triage")).toBe("triage");
    expect(linearStateGlyph("backlog")).toBe("dashedRing");
    expect(linearStateGlyph("unstarted")).toBe("ring");
    expect(linearStateGlyph("started")).toBe("wedge");
    expect(linearStateGlyph("completed")).toBe("check");
    expect(linearStateGlyph("canceled")).toBe("cross");
    expect(linearStateGlyph("duplicate")).toBe("cross");
  });

  it("reads a type Linear sends padded or in another case", () => {
    expect(linearStateGlyph("  Started ")).toBe("wedge");
    expect(linearStateGlyph("BACKLOG")).toBe("dashedRing");
  });

  it("has no shape for a type this build does not know", () => {
    expect(linearStateGlyph("in_review")).toBeNull();
    expect(linearStateGlyph("")).toBeNull();
    expect(linearStateGlyph(null)).toBeNull();
    expect(linearStateGlyph(undefined)).toBeNull();
  });
});

describe("readableStateColor", () => {
  it("leaves a colour that already reads against the card exactly as Linear sent it", () => {
    expect(readableStateColor(READABLE, CARD_LIGHT)).toBe(READABLE);
    expect(readableStateColor(READABLE, CARD_DARK)).toBe(READABLE);
    expect(readableStateColor(PALE, CARD_DARK)).toBe(PALE);
    expect(readableStateColor(VERY_DARK, CARD_LIGHT)).toBe(VERY_DARK);
  });

  it("darkens Linear's pale default Todo grey until it reads on the light card", () => {
    const clamped = readableStateColor(PALE, CARD_LIGHT);

    expect(contrastAgainst(PALE, CARD_LIGHT)).toBeLessThan(3);
    expect(clamped).not.toBe(PALE);
    expect(contrastAgainst(clamped, CARD_LIGHT)).toBeGreaterThanOrEqual(3);
    expect(relativeLuminance(clamped)).toBeLessThan(relativeLuminance(PALE));
  });

  it("lightens a very dark custom colour until it reads on the dark card", () => {
    const clamped = readableStateColor(VERY_DARK, CARD_DARK);

    expect(contrastAgainst(VERY_DARK, CARD_DARK)).toBeLessThan(3);
    expect(clamped).not.toBe(VERY_DARK);
    expect(contrastAgainst(clamped, CARD_DARK)).toBeGreaterThanOrEqual(3);
    expect(relativeLuminance(clamped)).toBeGreaterThan(relativeLuminance(VERY_DARK));
  });

  it("keeps the hue Linear chose while it moves the lightness", () => {
    const clamped = readableStateColor(LINEAR_ORANGE, CARD_LIGHT);
    const [red, green, blue] = rgb(clamped);

    expect(clamped).not.toBe(LINEAR_ORANGE);
    expect(red).toBeGreaterThan(green);
    expect(green).toBeGreaterThan(blue);
    expect(contrastAgainst(clamped, CARD_LIGHT)).toBeGreaterThanOrEqual(3);
  });

  it("reads a three digit hex the same way as a six digit one", () => {
    expect(readableStateColor("#eee", CARD_DARK)).toBe("#eee");
    expect(readableStateColor("#eee", CARD_LIGHT)).toBe(readableStateColor("#eeeeee", CARD_LIGHT));
  });
});

describe("LinearStateIcon", () => {
  it("draws the shape its state type names", () => {
    expect(glyphOf("triage")).toBe("triage");
    expect(glyphOf("completed")).toBe("check");
  });

  it("draws nothing for a state type it has no shape for", () => {
    expect(glyphOf("in_review")).toBeNull();
    expect(glyphOf(null)).toBeNull();
  });

  it("carries a readable tint for each theme and falls back to the text colour", () => {
    expect(tintsOf("started", READABLE)).toStrictEqual({ light: READABLE, dark: READABLE });
    expect(tintsOf("unstarted", PALE)).toStrictEqual({
      light: readableStateColor(PALE, CARD_LIGHT),
      dark: PALE,
    });
    expect(tintsOf("started", VERY_DARK)).toStrictEqual({
      light: VERY_DARK,
      dark: readableStateColor(VERY_DARK, CARD_DARK),
    });
    expect(tintsOf("started")).toStrictEqual({ light: "currentColor", dark: "currentColor" });
  });

  it("paints the glyph from the theme's tint rather than a baked-in colour", () => {
    const { container } = render(LinearStateIcon, { stateType: "started", color: READABLE });

    expect(container.querySelector("circle")?.getAttribute("stroke")).toBe("currentColor");
    expect(container.querySelector("path")?.getAttribute("fill")).toBe("currentColor");
  });

  it("gives each knocked-out glyph its own mask so two rows never share one", () => {
    const { container } = render(LinearStateIcon, { stateType: "canceled" });
    const first = container.querySelector("mask")?.getAttribute("id");

    cleanup();

    const second = render(LinearStateIcon, { stateType: "completed" })
      .container.querySelector("mask")
      ?.getAttribute("id");

    expect(first).toBeTruthy();
    expect(second).toBeTruthy();
    expect(first).not.toBe(second);
  });
});

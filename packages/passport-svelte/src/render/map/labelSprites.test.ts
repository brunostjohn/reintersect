import type { MapPaint } from "./types";
import { describe, expect, it, vi } from "vitest";
import { recordingContext } from "#render/recordingContext.ts";
import { mapFont, PASSPORT_THEMES } from "#render/theme.ts";
import { createLabelSprites } from "./labelSprites";

const SPEC = { font: mapFont(600, 13), color: "#ffffff", h: 15 };

const paintOf = () =>
  ({
    dpr: 2,
    theme: PASSPORT_THEMES.dark,
    textWidth: (text: string) => text.length * 6,
  }) as unknown as MapPaint;

describe("createLabelSprites", () => {
  it("draws no sprite for an empty name", () => {
    const createSurface = vi.fn(() => ({
      canvas: { width: 0, height: 0 } as unknown as HTMLCanvasElement,
      ctx: recordingContext().ctx,
    }));
    const sprites = createLabelSprites({ createSurface });

    expect(sprites.get(paintOf(), { ...SPEC, text: "" })).toBeNull();
    expect(createSurface).not.toHaveBeenCalled();
    expect(sprites.get(paintOf(), { ...SPEC, text: "Atlas" })).not.toBeNull();
    expect(createSurface).toHaveBeenCalledOnce();
  });
});

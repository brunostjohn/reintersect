import { describe, expect, it } from "vitest";
import { DITHER_IMAGE_PRESETS } from "./image-presets";
import { toFramePoint, withinLensReach } from "./lens-scroll";

const { lens } = DITHER_IMAGE_PRESETS.portrait;
const FRAME = { width: 400, height: 400, lens };
const REACH = lens * 400;

describe("lens frame point", () => {
  it("reads the cursor against the frame's current position", () => {
    const box = new DOMRect(100, 50, 400, 400);

    expect(toFramePoint({ client: { x: 300, y: 250 }, box })).toEqual({ x: 200, y: 200 });
    expect(toFramePoint({ client: { x: 100, y: 50 }, box })).toEqual({ x: 0, y: 0 });
  });

  it("moves with the frame under a still cursor", () => {
    const client = { x: 300, y: 250 };
    const before = toFramePoint({ client, box: new DOMRect(100, 50, 400, 400) });
    const after = toFramePoint({ client, box: new DOMRect(100, -10, 400, 400) });

    expect(after.x).toBe(before.x);
    expect(after.y - before.y).toBe(60);
  });
});

describe("lens reach", () => {
  it("accepts points inside the frame", () => {
    expect(withinLensReach({ point: { x: 200, y: 200 }, ...FRAME })).toBe(true);
    expect(withinLensReach({ point: { x: 0, y: 400 }, ...FRAME })).toBe(true);
  });

  it("accepts a band of the lens radius around the frame", () => {
    expect(withinLensReach({ point: { x: 200, y: 400 + REACH - 1 }, ...FRAME })).toBe(true);
    expect(withinLensReach({ point: { x: -REACH + 1, y: 200 }, ...FRAME })).toBe(true);
  });

  it("rejects points beyond that band on either axis", () => {
    expect(withinLensReach({ point: { x: 200, y: 400 + REACH }, ...FRAME })).toBe(false);
    expect(withinLensReach({ point: { x: -REACH, y: 200 }, ...FRAME })).toBe(false);
    expect(withinLensReach({ point: { x: 200, y: -REACH - 1 }, ...FRAME })).toBe(false);
  });

  it("measures the band off the longer side", () => {
    const wide = { point: { x: 0, y: 320 }, width: 800, height: 200, lens };

    expect(withinLensReach(wide)).toBe(true);
    expect(withinLensReach({ ...wide, width: 200 })).toBe(false);
  });
});

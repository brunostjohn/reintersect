import { describe, expect, it } from "vitest";
import {
  cameraLayout,
  cameraTargetBoxes,
  focusedCamera,
  framedZoom,
  framesTarget,
} from "./camera-geometry";

describe("camera target predicate", () => {
  it.each(["source-quote", "updated-clause", "github-credit", "pull-request", "citation-popover"])(
    "frames %s",
    (target) => {
      expect(framesTarget(target)).toBe(true);
    },
  );

  it.each([null, "decision", "context-claim", "agent-leo"])(
    "leaves %s at the reading camera",
    (target) => {
      expect(framesTarget(target)).toBe(false);
    },
  );
});

describe("framed zoom", () => {
  it("pushes the commit credit closer than an ordinary framed target", () => {
    expect(framedZoom("github-credit", false)).toBe(1.8);
    expect(framedZoom("github-credit", true)).toBe(1.35);
    expect(framedZoom("pull-request", false)).toBe(1.25);
    expect(framedZoom("pull-request", true)).toBe(1.1);
    expect(framedZoom("source-quote", false)).toBe(1.1);
    expect(framedZoom("source-quote", true)).toBe(1.04);
  });
});

describe("focus camera bounds", () => {
  it("fits fixed navigation with a lower passage while spotlighting only the passage", () => {
    const { box, framingBox } = cameraTargetBoxes({
      camera: { left: -288, top: 0 },
      target: { left: 16, top: 570, width: 708, height: 42 },
      chrome: { left: 0, top: 0, width: 740, height: 42 },
      scale: 1,
    });
    const camera = { width: 1028, height: 640, x: -288, y: 0, scale: 1 };
    const framed = focusedCamera({
      camera,
      target: framingBox,
      width: 740,
      height: 640,
      compact: false,
      zoom: framedZoom("source-quote", false),
    });

    expect(box).toEqual({ x: 304, y: 570, width: 708, height: 42 });
    expect(framed.y + framingBox.y * framed.scale).toBeGreaterThanOrEqual(0);
    expect(framed.y + (box.y + box.height) * framed.scale).toBeLessThanOrEqual(640);
    expect(framed.x + framingBox.x * framed.scale).toBeGreaterThanOrEqual(0);
  });

  it.each([320, 390, 430])(
    "fits a full-width mobile paragraph at %ipx without excessive zoom",
    (width) => {
      const target = { x: 16, y: 100, width: width - 32, height: 150 };
      const camera = cameraLayout({ width, height: 440, compact: true, content: 1, dialog: 0 });
      const result = focusedCamera({
        camera,
        target,
        width,
        height: 440,
        compact: true,
        zoom: framedZoom("source-quote", true),
      });

      expect(result.scale).toBeLessThanOrEqual(1.04);
      expect(result.x + target.x * result.scale).toBeGreaterThanOrEqual(12 - 0.000_001);
      expect(result.x + (target.x + target.width) * result.scale).toBeLessThanOrEqual(
        width - 12 + 0.000_001,
      );
    },
  );

  it("keeps the canvas layout height constant while camera focus changes", () => {
    const options = { width: 900, height: 580, compact: false };
    const overview = cameraLayout({ ...options, content: 0, dialog: 0 });
    const content = cameraLayout({ ...options, content: 1, dialog: 0 });
    const dialog = cameraLayout({ ...options, content: 0, dialog: 1 });

    expect(overview.height).toBe(content.height);
    expect(dialog.height).toBe(content.height);
  });
});

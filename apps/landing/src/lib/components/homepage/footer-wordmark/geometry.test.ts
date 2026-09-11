import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { projectPointer, smoothTowards, WORDMARK_VIEW_BOX, wordmarkCentre } from "./geometry";
import { WORDMARK_GLYPHS } from "./glyphs";
import { cutArmWithRing } from "./ring-cut";

const componentsDir = resolve(import.meta.dirname, "..", "..");
const logoSource = readFileSync(resolve(componentsDir, "LogoWithText.svelte"), "utf8");
const footerCss = readFileSync(resolve(componentsDir, "homepage", "footer.css"), "utf8");
const rect = { left: 40, top: 20, width: 1110, height: 156 };
const startX = (d: string) => Number(/M(-?\d+\.?\d*)/.exec(d)?.[1]);

describe("wordmark glyphs", () => {
  it("copies every letterform verbatim from the brand wordmark", () => {
    WORDMARK_GLYPHS.filter((glyph) => glyph.id !== "r2").forEach((glyph) => {
      expect(logoSource).toContain(`d="${glyph.d}"`);
    });
  });

  it("derives the second r from the source r and its ring cut", () => {
    const sourcePaths = [...logoSource.matchAll(/d="([^"]+)"/g)].map((match) => match[1] ?? "");
    const sourceR = sourcePaths.find((d) => d.startsWith("M488.074 52.8902")) ?? "";
    const ring = sourcePaths.find((d) => d.startsWith("M491.682 103.821")) ?? "";
    const outerCircle = ring.split(/(?<=Z)(?=M)/)[1] ?? "";
    const derived = cutArmWithRing({ path: sourceR, ring: outerCircle });
    const r2 = WORDMARK_GLYPHS.find((glyph) => glyph.id === "r2");
    const start = /^M([\d.]+) ([\d.]+)/.exec(derived);
    const distance = Math.hypot(Number(start?.[1]) - 478.797, Number(start?.[2]) - 48.7646);

    expect(r2?.d).toBe(derived);
    expect(derived).not.toContain("474.01 33.0783");
    expect(derived.match(/A/g)).toHaveLength(1);
    expect(derived).toContain("V102H453.349V41.4275H466.048V49.856A12.765 12.765 0 0 0 ");
    expect(Math.abs(distance - 12.765)).toBeLessThan(0.01);
  });

  it("keeps the eleven dots out of the footer wordmark", () => {
    const dotPaths = [...logoSource.matchAll(/d="([^"]+)"/g)].map((match) => match[1]).slice(0, 11);
    const glyphPaths = new Set(WORDMARK_GLYPHS.map((glyph) => glyph.d));

    expect(WORDMARK_GLYPHS).toHaveLength(13);
    expect(new Set(WORDMARK_GLYPHS.map((glyph) => glyph.id)).size).toBe(13);
    dotPaths.forEach((dot) => {
      expect(glyphPaths.has(dot)).toBe(false);
    });
  });

  it("staggers letters left to right with dots sharing their letter", () => {
    const orders = [...new Set(WORDMARK_GLYPHS.map((glyph) => glyph.order))].sort((a, b) => a - b);
    const letters = WORDMARK_GLYPHS.filter((glyph) => !glyph.id.includes("-"));
    const letterStarts = letters.map((glyph) => startX(glyph.d));

    expect(orders).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(letters.map((glyph) => glyph.order)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(letterStarts).toEqual([...letterStarts].sort((a, b) => a - b));
    expect(WORDMARK_GLYPHS.find((glyph) => glyph.id === "i-dot")?.order).toBe(
      WORDMARK_GLYPHS.find((glyph) => glyph.id === "i")?.order,
    );
    expect(WORDMARK_GLYPHS.find((glyph) => glyph.id === "r2-dot")?.order).toBe(
      WORDMARK_GLYPHS.find((glyph) => glyph.id === "r2")?.order,
    );
  });

  it("fits inside the cropped view box and matches the CSS aspect ratio", () => {
    const numbers = WORDMARK_GLYPHS.flatMap((glyph) =>
      [...glyph.d.matchAll(/(-?\d+\.?\d*(?:e-?\d+)?)/g)].map((match) => Number(match[1])),
    );

    WORDMARK_GLYPHS.forEach((glyph) => {
      expect(startX(glyph.d)).toBeGreaterThanOrEqual(WORDMARK_VIEW_BOX.x);
    });
    expect(Math.max(...numbers)).toBeLessThanOrEqual(WORDMARK_VIEW_BOX.x + WORDMARK_VIEW_BOX.width);
    expect(footerCss).toContain(
      `aspect-ratio: ${WORDMARK_VIEW_BOX.width} / ${WORDMARK_VIEW_BOX.height}`,
    );
  });

  it("hides the strokes without measuring them and rests them without scripting", () => {
    expect(footerCss).not.toContain("var(--length)");
    expect(footerCss).toContain("@media (prefers-reduced-motion: reduce), (scripting: none)");
  });
});

describe("projectPointer", () => {
  it("maps the rendered box corners and centre onto view box units", () => {
    const project = (clientX: number, clientY: number) =>
      projectPointer({ clientX, clientY, rect, viewBox: WORDMARK_VIEW_BOX });

    expect(project(40, 20)).toEqual({ x: 154, y: 16 });
    expect(project(1150, 176)).toEqual({ x: 709, y: 94 });
    expect(project(595, 98)).toEqual(wordmarkCentre(WORDMARK_VIEW_BOX));
  });

  it("does not divide by zero for a collapsed box", () => {
    const point = projectPointer({
      clientX: 10,
      clientY: 10,
      rect: { left: 0, top: 0, width: 0, height: 0 },
      viewBox: WORDMARK_VIEW_BOX,
    });

    expect(Number.isFinite(point.x)).toBe(true);
    expect(Number.isFinite(point.y)).toBe(true);
  });
});

describe("smoothTowards", () => {
  it.each([30, 60, 120])(
    "approaches monotonically and settles exactly on target at %i fps",
    (fps) => {
      const target = { x: 640, y: 70 };
      const deltaMs = 1000 / fps;
      const trail = [{ point: { x: 200, y: 30 }, settled: false }];

      while (!trail.at(-1)?.settled && trail.length < 2000) {
        const current = trail.at(-1)?.point ?? target;
        trail.push(smoothTowards({ current, target, deltaMs }));
      }

      const distances = trail.map(({ point }) =>
        Math.hypot(target.x - point.x, target.y - point.y),
      );

      expect(trail.at(-1)?.point).toEqual(target);
      expect(trail.length).toBeLessThan(2000);
      distances.slice(1).forEach((distance, index) => {
        expect(distance).toBeLessThanOrEqual(distances[index] ?? Number.POSITIVE_INFINITY);
      });
    },
  );

  it("treats a first frame without a delta as one 16ms step", () => {
    const first = smoothTowards({ current: { x: 0, y: 0 }, target: { x: 100, y: 0 }, deltaMs: 0 });
    const step = smoothTowards({ current: { x: 0, y: 0 }, target: { x: 100, y: 0 }, deltaMs: 16 });

    expect(first).toEqual(step);
    expect(first.point.x).toBeGreaterThan(0);
  });
});

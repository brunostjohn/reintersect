import { readFileSync } from "node:fs";
import { join } from "node:path";
import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import BlockUiSpinner from "./BlockUiSpinner.svelte";

const source = readFileSync(
  join(process.cwd(), "src/svelte/nodes/blockUi/frame/spinner/BlockUiSpinner.svelte"),
  "utf8",
);

const reducedMotion = source.match(
  /@media \(prefers-reduced-motion: reduce\) \{([\s\S]*?)\n {2}\}/u,
)?.[1];

describe("BlockUiSpinner", () => {
  it("rotates only when the viewer allows motion", () => {
    const html = render(BlockUiSpinner, { props: {} }).body;

    expect(html).toMatch(/<span class="block-ui-spinner [^"]*motion-safe:animate-spin/u);
    expect(html).not.toMatch(/class="[^"]*(?<!motion-safe:)animate-spin/u);
    expect(html).toContain('aria-hidden="true"');
  });

  it("pulses opacity instead of rotating under reduced motion", () => {
    expect(reducedMotion).toContain("animation: block-ui-busy-pulse 1.6s ease-in-out infinite;");
    expect(reducedMotion).not.toMatch(/rotate|transform|\bspin\b/u);
    expect(source).toMatch(/@keyframes block-ui-busy-pulse \{[\s\S]*opacity: 0\.45;/u);
  });

  it("stops animating offscreen", () => {
    expect(source).toMatch(
      /\.block-ui-spinner:global\(\[data-offscreen\]\) \{\s*animation: none;/u,
    );
  });
});

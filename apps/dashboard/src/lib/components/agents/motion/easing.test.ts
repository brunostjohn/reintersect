import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { DISCLOSURE_MS, EASE_OUT_STRONG } from "./easing";

const themeSource = readFileSync(
  createRequire(import.meta.url).resolve("@reintersect/tailwind-config"),
  "utf8",
);

describe("motion easing", () => {
  it("mirrors the Tailwind theme's strong ease-out", () => {
    expect(themeSource).toContain(`const EASE_OUT_STRONG = "${EASE_OUT_STRONG}";`);
  });

  it("matches the theme's collapsible timing", () => {
    const seconds = DISCLOSURE_MS / 1000;

    expect(themeSource).toContain(
      `"collapsible-down": \`collapsible-down ${seconds}s \${EASE_OUT_STRONG}\``,
    );
    expect(themeSource).toContain(
      `"collapsible-up": \`collapsible-up ${seconds}s \${EASE_OUT_STRONG}\``,
    );
  });
});

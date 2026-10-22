// @vitest-environment jsdom

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const stylesheet = readFileSync(
  join(process.cwd(), "src/svelte/staticRenderer/tiptap.css"),
  "utf8",
);
const listRules = [...stylesheet.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
  .filter(
    ([, selector, declarations]) =>
      selector.includes("ol") && declarations.includes("grid-column:"),
  )
  .map(([, selector]) => selector.trim().replace(/::before$/, ""));

afterEach(() => document.body.replaceChildren());

describe("ordered list style boundaries", () => {
  it("keeps custom step layouts and counters outside the rich-text grid", () => {
    const root = document.createElement("div");
    root.className = "tiptapEditor";
    document.body.append(root);
    root.innerHTML = `
      <ol class="notiptap">
        <li><span></span><p class="notiptap">Step title</p><div>
          <ol><li><p>Nested ordinary list</p></li></ol>
        </div></li>
      </ol>`;

    expect(listRules).toHaveLength(3);
    for (const selector of listRules) {
      expect(root.querySelector("ol > li")?.matches(selector)).toBe(false);
      expect(root.querySelector("ol > li > span")?.matches(selector)).toBe(false);
      expect(root.querySelector("ol > li > div")?.matches(selector)).toBe(false);
      expect(document.querySelectorAll(selector)).toHaveLength(1);
    }
  });

  it("keeps ordinary lists styled while respecting subtree exclusions", () => {
    const root = document.createElement("div");
    root.className = "tiptapEditor";
    document.body.append(root);
    root.innerHTML = `
      <ol start="9"><li><p>Wrapped item</p></li><li><p>Next item</p></li></ol>
      <div class="notiptap-subtree"><ol><li><p>Custom content</p></li></ol></div>`;

    for (const selector of listRules) {
      expect(document.querySelectorAll(selector)).toHaveLength(2);
      expect(root.querySelector(".notiptap-subtree")?.querySelectorAll(selector)).toHaveLength(0);
    }
  });
});

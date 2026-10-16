// @vitest-environment jsdom

import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, onTestFinished } from "vitest";

const directory = dirname(fileURLToPath(import.meta.url));
const dashboardCss = readFileSync(resolve(directory, "app.css"), "utf8");
const shellHtml = readFileSync(resolve(directory, "app.html"), "utf8");

afterEach(() => {
  document.body.replaceChildren();
});

it("disables root overscroll in the initial shell before hydration", () => {
  const shell = new DOMParser().parseFromString(shellHtml, "text/html");
  const stylesheet = document.createElement("style");
  stylesheet.textContent = shell.querySelector("style")?.textContent ?? "";
  document.head.append(stylesheet);
  onTestFinished(() => stylesheet.remove());

  expect(getComputedStyle(document.documentElement).getPropertyValue("overscroll-behavior")).toBe(
    "none",
  );
  expect(getComputedStyle(document.body).getPropertyValue("overscroll-behavior")).toBe("none");
});

describe("editable rich-content overscroll", () => {
  it.each(["pre", ".tableWrapper"])(
    "suppresses bounce in editable %s scrollers only",
    (selector) => {
      const stylesheet = document.createElement("style");
      stylesheet.textContent = dashboardCss;
      document.head.append(stylesheet);
      onTestFinished(() => stylesheet.remove());
      document.body.innerHTML = `
      <div class="tiptapEditor editable"><div contenteditable="true">
        <pre>Long code</pre><div class="tableWrapper"><table></table></div>
      </div></div>
      <div class="tiptapEditor read-only">
        <pre>Long code</pre><div class="tableWrapper"><table></table></div>
      </div>
    `;
      const editable = document.querySelector(`.editable ${selector}`);
      const readOnly = document.querySelector(`.read-only ${selector}`);
      if (!(editable && readOnly)) throw new Error("Rich-content scroll fixtures did not render");

      expect(getComputedStyle(editable).getPropertyValue("overscroll-behavior-x")).toBe("none");
      expect(getComputedStyle(editable).getPropertyValue("overscroll-behavior-y")).not.toBe("none");
      expect(getComputedStyle(readOnly).getPropertyValue("overscroll-behavior-x")).toBe("");
    },
  );
});

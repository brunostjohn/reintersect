// @vitest-environment jsdom

import type { ReferenceContextRow } from "@reintersect/zero";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import { referenceContextRow } from "#svelte/nodes/externalReference/referenceContextFixtures.ts";
import ReferenceWhy from "./ReferenceWhy.svelte";

const mounted: Array<ReturnType<typeof mount>> = [];

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
});

const render = (context: ReferenceContextRow | undefined, quote?: string) => {
  const target = document.createElement("div");
  document.body.append(target);
  mounted.push(mount(ReferenceWhy, { target, props: { context, quote } }));
  flushSync();

  return target;
};

describe("ReferenceWhy", () => {
  it("renders nothing without a context row", () => {
    expect(render(undefined).innerHTML.trim().replaceAll("<!---->", "")).toBe("");
  });

  it.each(["pending", "skipped", "failed"] as const)("renders nothing for a %s row", (status) => {
    const target = render(referenceContextRow(status, { line: "Hidden line." }));

    expect(target.textContent?.trim()).toBe("");
  });

  it("renders nothing for a ready row without a line", () => {
    const target = render({ ...referenceContextRow("ready"), line: null });

    expect(target.textContent?.trim()).toBe("");
  });

  it("renders the line behind the brain mark with no label", () => {
    const target = render(referenceContextRow("ready", { line: "This is the checklist." }));

    expect(target.textContent).not.toContain("Why it matters");
    expect(target.textContent).toContain("This is the checklist.");
    expect(target.querySelector("svg")).not.toBeNull();
    expect(target.querySelector("blockquote")).toBeNull();
  });

  it("renders a quote as a blockquote under the line only when one is handed in", () => {
    const row = referenceContextRow("ready", {
      line: "This is the checklist.",
      quote: "Mobile drafts land first.",
      quoteSource: "note",
    });

    expect(render(row).querySelector("blockquote")).toBeNull();
    expect(
      render(row, "Mobile drafts land first.").querySelector("blockquote")?.textContent,
    ).toContain("Mobile drafts land first.");
  });
});

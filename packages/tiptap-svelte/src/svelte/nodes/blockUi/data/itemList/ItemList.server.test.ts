import type { JSONContent } from "@tiptap/core";
import { LIST_STACK_BELOW_PX } from "@reintersect/tiptap/isomorphic/blockUiView";
import { render } from "svelte/server";
import { describe, expect, it, vi } from "vitest";
import BlockUiDataStoryHarness from "#svelte/nodes/blockUi/data/BlockUiDataStoryHarness.svelte";
import { node, person, status, text } from "#svelte/nodes/blockUi/data/storyNodes.ts";

vi.mock("#svelte/nodes/blockUi/data/chart/Chart.svelte", () => ({ default: vi.fn() }));

const html = (...content: ReadonlyArray<JSONContent>) =>
  render(BlockUiDataStoryHarness, { props: { content } }).body.replace(/<!--[\s\S]*?-->/gu, "");

const item = (attrs: Record<string, unknown>) =>
  node("uiItem", attrs, [
    node("uiItemLeading", {}, [status("running")]),
    node("uiItemTitle", {}, [text("Checkout times out")]),
    node("uiItemDescription", {}, [text("Payments squad")]),
    node("uiItemTrailing", {}, [text("3d")]),
  ]);

describe("ItemList", () => {
  it("renders every slot of an item in one list grid", () => {
    const body = html(node("uiItemList", {}, [item({}), item({})]));

    expect(body).toMatch(/data-type="uiItemList"[\s\S]*data-list-grid="items"[\s\S]*<ul/u);
    expect(body.match(/data-list-grid=/gu)).toHaveLength(1);
    for (const slot of ["Leading", "Title", "Description", "Trailing"]) {
      expect(body).toContain(`data-type="uiItem${slot}"`);
    }
    expect(body).not.toContain("<a");
  });

  it("shares one grid with a fixed leading column and a capped trailing column", () => {
    const body = html(node("uiItemList", {}, [item({})]));

    expect(body).toContain("@container/list");
    expect(body).toContain("--list-leading: 24px");
    expect(body).toContain("--list-trailing-max: 40%");
    expect(body).toContain("grid-cols-subgrid");
    expect(body).toContain(`@[${LIST_STACK_BELOW_PX}px]/list:col-start-3`);
    expect(body).not.toContain("divide-y");
  });

  it("links only the item title, leaving the rest of the row untouched", () => {
    const body = html(
      node("uiItemList", {}, [item({ href: "https://linear.app/acme/issue/ENG-1" })]),
    );
    const link =
      body.match(/<a\b(?:[^>"]|"[^"]*")*data-title-link(?:[^>"]|"[^"]*")*>[\s\S]*?<\/a>/u)?.[0] ??
      "";

    expect(body.match(/data-title-link/gu)).toHaveLength(1);
    expect(link).toContain('href="https://linear.app/acme/issue/ENG-1"');
    expect(link).toContain("Checkout times out");
    expect(link).toContain("lucide-arrow-up-right");
    expect(link).not.toContain("Payments squad");
    expect(link).not.toContain("3d");
    expect(body).not.toContain("data-row-link");
    expect(body).not.toContain("absolute inset-0");
    expect(body).toContain("hover:bg-foreground/[0.04]");
  });

  it("renders a linked title's chips and link marks as plain content with no nested target", () => {
    const body = html(
      node("uiItemList", {}, [
        node("uiItem", { href: "https://linear.app/acme/issue/ENG-1" }, [
          node("uiItemTitle", {}, [
            text("Owned by "),
            person({
              name: "Ada Lovelace",
              memberId: "member_ada",
              href: "https://people.example.com/ada",
            }),
            text(" with "),
            {
              type: "text",
              text: "the runbook",
              marks: [
                { type: "bold" },
                { type: "link", attrs: { href: "https://runbooks.example.com/1" } },
              ],
            },
          ]),
        ]),
      ]),
    );
    const link =
      body.match(/<a\b(?:[^>"]|"[^"]*")*data-title-link(?:[^>"]|"[^"]*")*>[\s\S]*?<\/a>/u)?.[0] ??
      "";

    expect(link).toContain("Ada Lovelace");
    expect(link).toContain("the runbook");
    expect(link).toContain("data-inert-link");
    expect(link.slice(2)).not.toMatch(/<a\b/u);
    expect(link).not.toMatch(/<button\b/u);
    expect(body).not.toContain("people.example.com");
    expect(body).not.toContain("runbooks.example.com");
  });
});

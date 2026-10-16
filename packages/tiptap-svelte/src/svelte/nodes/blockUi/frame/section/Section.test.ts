// @vitest-environment jsdom

import { sectionStatesOf } from "@reintersect/tiptap/isomorphic/blockUiView";
import { type ComponentProps, flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import { BlockUiSections } from "#svelte/nodes/blockUi/frame/sections.svelte.ts";
import { block, line, node } from "#svelte/nodes/blockUi/frame/storyTree.ts";
import SectionHarness from "./SectionHarness.test.svelte";

const mounted: Array<ReturnType<typeof mount>> = [];

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
});

const mountSection = (props: Omit<ComponentProps<typeof SectionHarness>, "sections">) => {
  const sections = new BlockUiSections("block-1", () => new Map([["s:history", false]]));
  const target = document.createElement("div");
  document.body.append(target);
  mounted.push(mount(SectionHarness, { target, props: { sections, ...props } }));
  flushSync();

  return { sections, target };
};

describe("sectionStatesOf", () => {
  it("opens every handled section unless it starts collapsed", () => {
    const { content } = block(
      "Summary",
      node("uiSection", { handle: "s:history", collapsed: true }, [line("History")]),
      node("uiStack", undefined, [
        node("uiSection", { handle: "s:checks", title: "Checks" }, [line("Checks")]),
      ]),
      node("uiSection", { title: "No handle" }, [line("Plain")]),
      node("uiSection", { handle: "bad handle" }, [line("Invalid")]),
    );

    expect([...sectionStatesOf(content)]).toStrictEqual([
      ["s:history", false],
      ["s:checks", true],
    ]);
  });
});

describe("BlockUiSections", () => {
  it("follows declared defaults that arrive later, such as a slot's sections", () => {
    const defaults = { current: new Map<string, boolean>() };
    const sections = new BlockUiSections("block-1", () => defaults.current);

    expect(sections.has("s:admin")).toBe(false);

    defaults.current = new Map([["s:admin", true]]);

    expect(sections.has("s:admin")).toBe(true);
    expect(sections.isOpen("s:admin")).toBe(true);

    sections.toggle("s:admin");

    expect(sections.isOpen("s:admin")).toBe(false);
  });
});

describe("Section", () => {
  it("opens and closes a handled section from the shared store", () => {
    const { sections, target } = mountSection({
      handle: "s:history",
      title: "History",
      collapsed: true,
    });
    const details = target.querySelector("details");

    expect(details?.id).toBe("block-1-history");
    expect(details?.open).toBe(false);

    sections.toggle("s:history");
    flushSync();

    expect(details?.open).toBe(true);
  });

  it("writes a viewer's toggle back to the shared store", () => {
    const { sections, target } = mountSection({
      handle: "s:history",
      title: "History",
      collapsed: true,
    });
    const details = target.querySelector("details");

    if (!details) throw new Error("details missing");

    details.open = true;
    details.dispatchEvent(new Event("toggle"));
    flushSync();

    expect(sections.isOpen("s:history")).toBe(true);
  });

  it("hides an untitled toggle target until the store opens it", () => {
    const { sections, target } = mountSection({ handle: "s:history", collapsed: true });
    const region = target.querySelector("#block-1-history");

    expect(region?.hasAttribute("hidden")).toBe(true);

    sections.setOpen("s:history", true);
    flushSync();

    expect(region?.hasAttribute("hidden")).toBe(false);
  });

  it("renders a titled group without a disclosure when it is not collapsible", () => {
    const { target } = mountSection({ title: "Owners" });

    expect(target.querySelector("details")).toBeNull();
    expect(target.querySelector("h4")?.textContent?.trim()).toBe("Owners");
    expect(target.textContent).toContain("Section body");
  });
});

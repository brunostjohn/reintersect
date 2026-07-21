// @vitest-environment jsdom
import type { RichContentAction } from "./richContentActions";
import Copy from "@lucide/svelte/icons/copy";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import RichContentActionNode from "./RichContentActionNode.test.svelte";
import RichContentActionProvider from "./RichContentActionProvider.test.svelte";
import { RichContentActionRegistry } from "./richContentActions";

const makeAction = (id: string, enabled = true): RichContentAction => ({
  id,
  label: id,
  icon: Copy,
  enabled,
  execute: vi.fn(),
});

const mountTree = () => {
  const boundary = document.createElement("article");
  const outer = document.createElement("section");
  const inner = document.createElement("pre");
  const target = document.createElement("code");
  inner.append(target);
  outer.append(inner);
  boundary.append(outer);
  document.body.append(boundary);
  return { boundary, outer, inner, target };
};

afterEach(() => {
  document.body.replaceChildren();
});

describe("RichContentActionRegistry", () => {
  it("resolves the nearest registered ancestor", () => {
    const registry = new RichContentActionRegistry();
    const { boundary, outer, inner, target } = mountTree();
    registry.register(outer, () => [makeAction("outer")]);
    registry.register(inner, () => [makeAction("inner")]);

    expect(registry.resolve(target, boundary).map(({ id }) => id)).toStrictEqual(["inner"]);
  });

  it("never resolves a registration above the invocation boundary", () => {
    const registry = new RichContentActionRegistry();
    const { boundary, target } = mountTree();
    const page = document.createElement("main");
    boundary.replaceWith(page);
    page.append(boundary);
    registry.register(page, () => [makeAction("page")]);

    expect(registry.resolve(target, boundary)).toStrictEqual([]);
  });

  it("evaluates the factory for every resolution", () => {
    const registry = new RichContentActionRegistry();
    const { boundary, inner, target } = mountTree();
    let enabled = false;
    registry.register(inner, () => [makeAction("copy", enabled)]);

    expect(registry.resolve(target, boundary)[0]?.enabled).toBe(false);
    enabled = true;
    expect(registry.resolve(target, boundary)[0]?.enabled).toBe(true);
  });

  it("treats an empty nearest registration as authoritative", () => {
    const registry = new RichContentActionRegistry();
    const { boundary, outer, inner, target } = mountTree();
    registry.register(outer, () => [makeAction("outer")]);
    registry.register(inner, () => []);

    expect(registry.resolve(target, boundary)).toStrictEqual([]);
  });

  it("unregisters idempotently without deleting a newer registration", () => {
    const registry = new RichContentActionRegistry();
    const { boundary, inner, target } = mountTree();
    const unregisterOld = registry.register(inner, () => [makeAction("old")]);
    const unregisterNew = registry.register(inner, () => [makeAction("new")]);

    unregisterOld();
    unregisterOld();
    expect(registry.resolve(target, boundary)[0]?.id).toBe("new");

    unregisterNew();
    unregisterNew();
    expect(registry.resolve(target, boundary)).toStrictEqual([]);
  });
});

describe("useRichContentActions", () => {
  it("registers through context and unregisters when the attachment is destroyed", async () => {
    const registry = new RichContentActionRegistry();
    const boundary = document.createElement("article");
    document.body.append(boundary);
    const component = mount(RichContentActionProvider, {
      target: boundary,
      props: { registry },
    });
    flushSync();
    const actionRoot = boundary.querySelector<HTMLElement>('[data-testid="action-root"]');
    const target = boundary.querySelector<HTMLElement>('[data-testid="action-target"]');
    if (!(actionRoot && target)) throw new Error("action fixture did not mount");

    expect(registry.resolve(target, boundary)[0]?.id).toBe("test.copy");

    await unmount(component);
    boundary.append(actionRoot);
    expect(registry.resolve(target, boundary)).toStrictEqual([]);
  });

  it("is a no-op when no registry provider is present", async () => {
    const boundary = document.createElement("article");
    document.body.append(boundary);

    const component = mount(RichContentActionNode, { target: boundary });
    flushSync();
    expect(boundary.querySelector('[data-testid="action-target"]')).toBeInstanceOf(HTMLElement);
    await unmount(component);
  });
});

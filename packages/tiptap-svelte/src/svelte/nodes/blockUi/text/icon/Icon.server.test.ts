import type { BlockUiFrameHost } from "#svelte/nodes/blockUi/frame/types.ts";
import { LUCIDE_ICON_NAMES } from "@reintersect/tiptap/isomorphic/blockUi";
import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import BlockUiStoryHarness from "#svelte/nodes/blockUi/frame/BlockUiStoryHarness.svelte";
import {
  block,
  icon,
  STORY_APP_ICON_URL,
  STORY_HOST,
  uiText,
} from "#svelte/nodes/blockUi/frame/storyTree.ts";
import { LUCIDE_ICONS } from "./lucideIcons.ts";

const ICON_MARKUP =
  /<svg[^>]*data-type="uiIcon"[^>]*>|<img[\s\S]*?data-app-mark="icon"[^>]*>|<span[^>]*data-app-mark="fallback"[^>]*>/u;

const iconOf = (attrs: Record<string, unknown>, host: BlockUiFrameHost = STORY_HOST) => {
  const { name, ...rest } = attrs;
  const html = render(BlockUiStoryHarness, {
    props: {
      tree: block("Icon", uiText(undefined, icon(String(name), rest))),
      host: { ...host, bare: true },
    },
  }).body;

  return html.match(ICON_MARKUP)?.[0] ?? "";
};

describe("Icon", () => {
  it("maps every allowed icon name to a component", () => {
    expect(Object.keys(LUCIDE_ICONS).sort()).toStrictEqual([...LUCIDE_ICON_NAMES].sort());
  });

  it("hides decorative icons from assistive technology", () => {
    const svg = iconOf({ name: "rocket" });

    expect(svg).toContain("lucide-rocket");
    expect(svg).toContain('aria-hidden="true"');
  });

  it("speaks a toned icon's label with its tone and colours it with the tone ink", () => {
    const svg = iconOf({ name: "lock", label: "Private", tone: "warning" });

    expect(svg).toContain('role="img"');
    expect(svg).toContain('aria-label="Private, Warning"');
    expect(svg).toContain("text-tone-warning");
  });

  it("drops a tone that arrives without a label", () => {
    expect(iconOf({ name: "lock", tone: "danger" })).toBe("");
  });

  it("uses the app's own icon for the app glyph", () => {
    const img = iconOf(
      { name: "app", label: "Acme Deploys" },
      { attribution: { name: "Acme Deploys", iconUrl: STORY_APP_ICON_URL } },
    );

    expect(img).toMatch(/^<img src="data:image\/svg\+xml/u);
    expect(img).toContain('alt="Acme Deploys"');
    expect(img).toContain("size-[1.1em]");
  });

  it("falls back to the square app mark for the app icon without an image", () => {
    const fallback = iconOf({ name: "app" }, { attribution: { name: "Acme Deploys" } });

    expect(fallback).toContain('data-app-mark="fallback"');
    expect(fallback).toContain("rounded-[3px]");
  });

  it("renders nothing for names outside the allowlist", () => {
    expect(iconOf({ name: "skull" })).toBe("");
  });
});

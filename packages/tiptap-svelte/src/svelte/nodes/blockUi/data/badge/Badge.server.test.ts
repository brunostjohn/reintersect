import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import BlockUiStoryHarness from "#svelte/nodes/blockUi/frame/BlockUiStoryHarness.svelte";
import { badge, block, uiText } from "#svelte/nodes/blockUi/frame/storyTree.ts";

const htmlOf = (...badges: ReadonlyArray<ReturnType<typeof badge>>) =>
  render(BlockUiStoryHarness, {
    props: { tree: block("Badges", uiText(undefined, ...badges)) },
  }).body.replace(/<!--[^>]*-->/gu, "");

describe("Badge", () => {
  it("draws a toned badge in its ink on its wash with the tone glyph and spoken tone", () => {
    const body = htmlOf(badge({ label: "Passing", tone: "success" }));

    expect(body).toMatch(/data-type="uiBadge" data-tone="success"/u);
    expect(body).toContain("bg-success/10");
    expect(body).toContain("text-tone-success");
    expect(body).toContain('data-block-glyph="circle-check"');
    expect(body).toContain(
      '<span aria-hidden="true">Passing</span><span class="sr-only">Passing, Success</span>',
    );
  });

  it("speaks a neutral badge by its label alone", () => {
    const body = htmlOf(badge({ label: "Billing", icon: "credit-card" }));

    expect(body).toMatch(/data-type="uiBadge" data-tone="neutral"/u);
    expect(body).toContain("lucide-credit-card");
    expect(body).not.toContain("sr-only");
  });

  it("paints a label swatch as a dot on a neutral chip", () => {
    const body = htmlOf(badge({ label: "bug", swatch: "#d73a4a" }));

    expect(body).toContain("background-color: #d73a4a");
    expect(body).toMatch(/data-type="uiBadge" data-tone="neutral"/u);
    expect(body).toContain("data-chip-swatch");
  });

  it("drops an unknown tone to neutral and drops a badge without a visible label", () => {
    const body = htmlOf(
      badge({ label: "Flaky", tone: "rainbow" }),
      badge({ label: "" }),
      badge({ label: "Merged", tone: "done" }),
    );
    const badges = Array.from(
      body.matchAll(
        /data-type="uiBadge" data-tone="(\w+)"[\s\S]*?data-block-label="chip"[^>]*>([^<]*)</gu,
      ),
      ([, tone, label]) => `${label}:${tone}`,
    );

    expect(badges).toStrictEqual(["Flaky:neutral", "Merged:neutral"]);
  });
});

import type { ComponentProps } from "svelte";
import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import BlockUiChip from "./BlockUiChip.svelte";

const chipOf = (props: Partial<ComponentProps<typeof BlockUiChip>>) =>
  render(BlockUiChip, {
    props: {
      tone: "neutral",
      label: "Canary",
      glyph: { kind: "none" },
      dataType: "uiBadge",
      ...props,
    },
  }).body.replace(/<!--[^>]*-->/gu, "");

const classesOf = (html: string) =>
  html
    .match(/class="([^"]*)"/u)?.[1]
    ?.replaceAll("&amp;", "&")
    .split(" ") ?? [];

describe("BlockUiChip", () => {
  it("is one centred atom that wraps as a unit and never shrinks below six characters", () => {
    expect(classesOf(chipOf({}))).toEqual(
      expect.arrayContaining([
        "inline-flex",
        "items-center",
        "align-middle",
        "min-h-5",
        "max-w-full",
        "min-w-[min(100%,6ch)]",
        "[[data-block-atom]+&]:ms-1",
      ]),
    );
  });

  it("marks itself as an atom and follows the text direction of its label", () => {
    expect(chipOf({ label: "שלום" })).toMatch(
      /<span dir="auto" class="[^"]*" data-type="uiBadge" data-tone="neutral" data-block-atom=/u,
    );
  });

  it("clamps its label to two lines through the chip label role", () => {
    const html = chipOf({ label: "A label that keeps going past what one line holds" });

    expect(html).toMatch(/data-block-label="chip"/u);
    expect(html).toContain("--block-ui-lines: 2");
    expect(html).toContain("[-webkit-line-clamp:var(--block-ui-lines)]");
  });

  it("appends the spoken text for assistive technology and hides the duplicate label", () => {
    const html = chipOf({ tone: "danger", label: "Broken", spoken: "Broken, Important" });

    expect(html).toContain(
      '<span aria-hidden="true">Broken</span><span class="sr-only">Broken, Important</span>',
    );
  });

  it("skips the spoken suffix when it only repeats the label", () => {
    expect(chipOf({ spoken: "Canary" })).not.toContain("sr-only");
  });

  it("draws toned chips in the tone ink on the tone wash and neutral chips in soft foreground", () => {
    expect(classesOf(chipOf({ tone: "warning" }))).toEqual(
      expect.arrayContaining(["bg-warning/10", "text-tone-warning"]),
    );
    expect(classesOf(chipOf({ tone: "neutral" }))).toEqual(
      expect.arrayContaining(["bg-foreground/[0.06]", "text-foreground/80"]),
    );
  });

  it("draws the tone glyph at 12px in the tone ink", () => {
    const html = chipOf({ tone: "success", glyph: { kind: "tone", glyph: "circle-check" } });
    const svg = html.match(/<svg[^>]*>/u)?.[0] ?? "";

    expect(svg).toContain('data-block-glyph="circle-check"');
    expect(svg).toContain('aria-hidden="true"');
    expect(svg).toMatch(/class="[^"]*size-3 text-tone-success/u);
  });
});

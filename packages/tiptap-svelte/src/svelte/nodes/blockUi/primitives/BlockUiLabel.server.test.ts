import type { ComponentProps } from "svelte";
import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import BlockUiStoryHarness from "#svelte/nodes/blockUi/frame/BlockUiStoryHarness.svelte";
import { block, line } from "#svelte/nodes/blockUi/frame/storyTree.ts";
import BlockUiLabel from "./BlockUiLabel.svelte";
import LabelInButton from "./LabelInButton.test.svelte";

const htmlOf = (props: ComponentProps<typeof BlockUiLabel>) =>
  render(BlockUiLabel, { props }).body.replace(/<!--[^>]*-->/gu, "");

const toggleOf = (html: string) => html.match(/<button[^>]*data-block-show-more[^>]*>/u)?.[0];

describe("BlockUiLabel on the server", () => {
  it("clamps a tooltip label without making it focusable before it is measured", () => {
    const html = htmlOf({ labelRole: "title", text: "Quarterly access review" });

    expect(html).toContain("--block-ui-lines: 2");
    expect(html).toContain('data-block-label="title"');
    expect(html).not.toContain("tabindex");
  });

  it("paints Show more in the first paint when the text is clearly over its clamp", () => {
    const toggle = toggleOf(htmlOf({ labelRole: "description", text: "x".repeat(2000) }));

    expect(toggle).toBeDefined();
    expect(toggle).toContain("flex visible");
    expect(toggle).toContain("@[760px]:flex @[760px]:visible");
    expect(toggle).not.toContain("invisible");
  });

  it("paints no toggle when the text is clearly under its clamp", () => {
    expect(
      toggleOf(htmlOf({ labelRole: "description", text: "Short description." })),
    ).toBeUndefined();
  });

  it("reserves the toggle's row invisibly where the estimate is uncertain", () => {
    const toggle = toggleOf(htmlOf({ labelRole: "description", text: "x".repeat(240) }));

    expect(toggle).toContain("@[480px]:flex @[480px]:invisible");
    expect(toggle).toContain('aria-controls="');
  });

  it("clamps body text to maxLines and leaves unclamped body text alone", () => {
    expect(htmlOf({ labelRole: "body", maxLines: 1, text: "One line" })).toContain(
      "--block-ui-lines: 1",
    );
    expect(htmlOf({ labelRole: "body", text: "Never clamps" })).not.toContain("--block-ui-lines");
  });

  it("renders no nested focusable element for a long label inside a button", () => {
    const html = render(LabelInButton, {
      props: { text: "Approve the production deploy for web, api and the export worker" },
    }).body;
    const inside = html.slice(html.indexOf("<button"), html.indexOf("</button>"));

    expect(inside).toContain('data-block-label="action"');
    expect(inside).not.toContain("tabindex");
    expect(inside).not.toContain("data-tooltip-trigger");
  });

  it("applies the three bands to children-only labels through estimateText", () => {
    const over = toggleOf(htmlOf({ labelRole: "description", estimateText: "x".repeat(2000) }));
    const under = toggleOf(htmlOf({ labelRole: "description", estimateText: "Short." }));
    const unsure = toggleOf(htmlOf({ labelRole: "description", estimateText: "x".repeat(240) }));

    expect(over).toContain("flex visible");
    expect(over).not.toContain("invisible");
    expect(under).toBeUndefined();
    expect(unsure).toContain("@[480px]:flex @[480px]:invisible");
  });

  it("reserves the toggle row invisibly when there is nothing to estimate", () => {
    const toggle = toggleOf(htmlOf({ labelRole: "prose" }));

    expect(toggle).toContain("flex invisible");
    expect(toggle).toContain("@[760px]:flex @[760px]:invisible");
    expect(toggle).not.toMatch(/[\s:]visible[\s"]/u);
  });

  it("gives Show more a target at least 24px tall that hugs the start edge", () => {
    const toggle = toggleOf(htmlOf({ labelRole: "description", text: "x".repeat(2000) }));
    const classes = toggle?.match(/class="([^"]*)"/u)?.[1]?.split(" ") ?? [];

    expect(classes).toEqual(expect.arrayContaining(["min-h-6", "py-0.5", "self-start"]));
    expect(classes).not.toContain("mt-0.5");
  });

  it("keeps a 300 character unbroken token inside a 320px frame", () => {
    const html = render(BlockUiStoryHarness, {
      props: { tree: block("Token", line("x".repeat(300), { maxLines: 2 })), width: "narrow" },
    }).body.replace(/<!--[^>]*-->/gu, "");
    const text = html.slice(html.indexOf('data-type="uiText"'), html.indexOf("</article>"));
    const wrapper = text.match(
      /<div class="([^"]*)"><div id="[^"]+" dir="auto" class="([^"]*)"[^>]*data-block-label="body"/u,
    );

    expect(wrapper?.[1]?.split(" ")).toStrictEqual(["flex", "min-w-0", "flex-col"]);
    expect(wrapper?.[2]?.split(" ")).toEqual(expect.arrayContaining(["min-w-0", "break-words"]));
    expect(text.slice(0, text.indexOf('data-block-label="body"'))).not.toMatch(
      /items-start|w-fit|w-max|whitespace-nowrap/u,
    );
  });
});

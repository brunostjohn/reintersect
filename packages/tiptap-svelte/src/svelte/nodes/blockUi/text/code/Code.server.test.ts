import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import { block, node, text } from "#svelte/nodes/blockUi/frame/storyTree.ts";
import CodeHost from "./CodeHost.test.svelte";

describe("Code", () => {
  it("renders a code block through the product code block inside prose", () => {
    const html = render(CodeHost, {
      props: {
        tree: block(
          "Command",
          node("uiProse", undefined, [
            node("codeBlock", { language: "bash" }, [text("npx reintersect deploy --preview")]),
          ]),
        ),
      },
    }).body;
    const prose = html.slice(html.indexOf('data-type="uiProse"'));

    expect(prose).toContain("data-node-view-wrapper");
    expect(prose).toContain("code-block-body");
    expect(prose).toMatch(/<code class="language-bash">[\s\S]*npx[\s\S]*<\/code>/u);
  });

  it("lets a long language name wrap inside the toolbar instead of pushing it past the frame", () => {
    const html = render(CodeHost, {
      props: {
        tree: block(
          "Command",
          node("uiProse", undefined, [
            node("codeBlock", { language: "xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx" }, [text("% W")]),
          ]),
        ),
      },
    }).body;
    const label = html.match(/<span class="([^"]*)" data-code-language/u)?.[1]?.split(" ") ?? [];

    expect(label).toEqual(expect.arrayContaining(["min-w-0", "break-words"]));
    expect(label).not.toContain("whitespace-nowrap");
  });
});

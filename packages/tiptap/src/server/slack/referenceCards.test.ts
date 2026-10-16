import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { documentNode, paragraphNode, textNode } from "#isomorphic/index.ts";
import { EMPTY_SLACK_RESOURCES, tiptapToSlack } from "./index.ts";

const VIEW = "https://shared.reintersect.com/connect/cn_8f2k/k3y/c/post_91";
const GLYPHS = "https://shared.reintersect.com/slack";
const DEPLOYMENT = "https://vercel.com/acme/web/dpl_9fJ2kQ";

const APP_REFERENCE = {
  provider: "integration",
  identifier: "cm8x2k1v40000abcd1234efgh:deployment:dpl_9fJ2kQ",
  url: DEPLOYMENT,
  title: "Production deploy",
};

const render = (...content: ReadonlyArray<JSONContent>) =>
  tiptapToSlack({
    type: "posts",
    content: documentNode(content),
    viewUrl: VIEW,
    resources: EMPTY_SLACK_RESOURCES,
    glyphBaseUrl: GLYPHS,
    safeBlocks: false,
  });

describe("app references in Slack", () => {
  it("renders a reference card as its title and host", () => {
    const result = render({ type: "referenceBlock", attrs: APP_REFERENCE });

    expect(result.blocks).toEqual([
      {
        type: "context",
        elements: [
          { type: "image", image_url: `${GLYPHS}/web.png`, alt_text: "Web page" },
          { type: "mrkdwn", text: "vercel.com" },
        ],
      },
      { type: "section", text: { type: "mrkdwn", text: `*<${DEPLOYMENT}|Production deploy>*` } },
      {
        type: "context",
        elements: [{ type: "mrkdwn", text: `<${VIEW}|View in full on Reintersect>` }],
      },
    ]);
    expect(result.text).toBe("Production deploy (vercel.com)");
  });

  it("falls back to the trimmed address when the reference carries no title", () => {
    const result = render(
      paragraphNode([
        textNode("Shipped in "),
        { type: "externalReference", attrs: { ...APP_REFERENCE, title: null } },
      ]),
    );

    expect(result.blocks[0]).toEqual({
      type: "rich_text",
      elements: [
        {
          type: "rich_text_section",
          elements: [
            { type: "text", text: "Shipped in " },
            {
              type: "link",
              url: DEPLOYMENT,
              text: "vercel.com/acme/web/dpl_9fJ2kQ",
              style: { bold: true },
            },
            { type: "text", text: " · vercel.com" },
          ],
        },
      ],
    });
  });
});

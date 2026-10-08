import { getSchema } from "@tiptap/core";
import { Node } from "@tiptap/pm/model";
import {
  domOutputSpecToHTMLString,
  type NodeProps,
  renderToHTMLString,
} from "@tiptap/static-renderer";
import { describe, expect, it } from "vitest";
import { NODE_PLAIN_TEXT_CASES, PLAIN_TEXT_FIXTURES } from "#svelte/contentToPlainTextFixtures.ts";
import {
  EMPTY_TABLE,
  LIMIT_TABLE,
  MERGED_TABLE,
  NO_HEADER_TABLE,
  PLAIN_TABLE,
  RICH_TABLE,
  WIDE_TABLE,
} from "#svelte/nodes/table/tableStoryFixtures.ts";
import { getReadOnlyPresetExtensions } from "#svelte/readOnlyPresets/presets.ts";
import { paragraphOutputSpec, pmInlineChildren } from "./jumboParagraph";
import { renderContentHTML, renderStaticHTML } from "./staticRenderCache";

const CONTENT_CASES = [
  ...PLAIN_TEXT_FIXTURES.map(([type, content]) => ({ name: type, type, content })),
  ...NODE_PLAIN_TEXT_CASES.map(([name, type, content]) => ({ name, type, content })),
  ...Object.entries({
    PLAIN_TABLE,
    NO_HEADER_TABLE,
    WIDE_TABLE,
    MERGED_TABLE,
    RICH_TABLE,
    EMPTY_TABLE,
    LIMIT_TABLE,
  }).flatMap(([name, table]) =>
    (["posts", "comments"] as const).map((type) => ({
      name: `${type} ${name}`,
      type,
      content: { type: "doc", content: [table] },
    })),
  ),
  {
    name: "jumbo emoji",
    type: "posts" as const,
    content: {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "emoji", attrs: { name: "tada" } }] }],
    },
  },
];

describe("static renderer parity", () => {
  it.each(CONTENT_CASES)(
    "only removes nullish attributes from $name",
    ({ name, type, content }) => {
      const config = { editable: false };
      const extensions = getReadOnlyPresetExtensions(type, config);
      const original = renderToHTMLString({
        content: Node.fromJSON(getSchema(extensions), content),
        extensions,
        options: {
          nodeMapping: {
            paragraph: ({ node, children }: NodeProps<Node, string | string[]>) =>
              domOutputSpecToHTMLString(paragraphOutputSpec(pmInlineChildren(node)))(children),
          },
        },
      });
      const expected = original.replace(/ [\w:-]+="(?:null|undefined)"/g, "");
      const options = { content, type, config };

      expect(renderContentHTML(options)).toBe(expected);
      expect(renderStaticHTML({ ...options, memoKey: `parity:${name}` })).toBe(expected);
      expect(renderStaticHTML({ ...options, memoKey: `parity:${name}` })).toBe(expected);
    },
  );
});

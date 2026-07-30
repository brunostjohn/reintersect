// @vitest-environment jsdom
import type { JSONContent } from "@tiptap/core";
import { Emoji } from "@tiptap/extension-emoji";
import { generateJSON } from "@tiptap/html/server";
import { StarterKit } from "@tiptap/starter-kit";
import { describe, expect, it } from "vitest";
import { Mention } from "#isomorphic/mention/index.ts";
import { cleanPastedHTML } from "./pasteCleanup";

/**
 * Schema-equivalent subset of the posts preset (see svelte/editor/presets/posts.ts).
 * The real preset drags in Svelte components and app contexts; generateJSON only
 * needs the schema, never plugins.
 */
const postsSchemaExtensions = [
  StarterKit.configure({
    heading: {
      levels: [1, 2, 3],
      HTMLAttributes: {
        class: "tiptap-heading",
      },
    },
    link: false,
    codeBlock: false,
  }),
  Emoji,
  Mention().baseNodeCreate(),
];

const pasteToDoc = (html: string) => generateJSON(cleanPastedHTML(html), postsSchemaExtensions);

const textNodes = (doc: JSONContent): JSONContent[] =>
  (doc.content ?? []).flatMap((node) => node.content ?? []);

describe("paste pipeline → ProseMirror document", () => {
  it("keeps a bold label separate from following text (headline regression)", () => {
    // WebKit-style serialization of Reintersect's own rendered content.
    const doc = pasteToDoc(
      '<p><span style="font-weight: 600;">External signals</span><br><span style="color: rgb(20,20,20);">Hiring pace</span></p>',
    );

    const [label, hardBreak, rest] = textNodes(doc);
    expect(label).toMatchObject({ text: "External signals", marks: [{ type: "bold" }] });
    expect(hardBreak).toMatchObject({ type: "hardBreak" });
    expect(rest?.text).toBe("Hiring pace");
    expect(rest?.marks ?? []).toStrictEqual([]);
  });

  it("parses a full Google Docs payload into heading + bold/plain runs", () => {
    const doc = pasteToDoc(
      '<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-x"><h2 dir="ltr"><span style="font-size:17pt;">Title</span></h2><p dir="ltr"><span style="font-weight:700;">External signals</span><span style="font-weight:400;"> rest</span></p></b>',
    );

    const [heading, paragraph] = doc.content ?? [];
    expect(heading).toMatchObject({ type: "heading", attrs: { level: 2 } });
    expect(heading?.content?.[0]?.text).toBe("Title");

    const [bold, plain] = paragraph?.content ?? [];
    expect(bold).toMatchObject({ text: "External signals", marks: [{ type: "bold" }] });
    expect(plain?.text).toBe(" rest");
    expect(plain?.marks ?? []).toStrictEqual([]);
  });

  it("keeps Google Docs list structure without bolding font-weight:400 items", () => {
    const doc = pasteToDoc(
      '<b style="font-weight:normal;" id="docs-internal-guid-y"><ul><li dir="ltr"><p dir="ltr"><span style="font-weight:400;">item</span></p></li></ul></b>',
    );

    const list = doc.content?.[0];
    expect(list?.type).toBe("bulletList");
    const paragraph = list?.content?.[0]?.content?.[0];
    expect(paragraph?.type).toBe("paragraph");
    expect(paragraph?.content?.[0]).toMatchObject({ text: "item" });
    expect(paragraph?.content?.[0]?.marks ?? []).toStrictEqual([]);
  });

  it("keeps Slack paragraph separation as a hard break", () => {
    const doc = pasteToDoc(
      '<b data-stringify-type="bold">External signals</b><span data-stringify-type="paragraph-break"></span>Hiring pace',
    );

    const nodes = textNodes(doc);
    expect(nodes[0]).toMatchObject({ text: "External signals", marks: [{ type: "bold" }] });
    expect(nodes.some((node) => node.type === "hardBreak")).toBe(true);
    const merged = nodes.find((node) => node.text?.includes("signalsHiring"));
    expect(merged).toBeUndefined();
  });

  it("locks in stock bold parse semantics for styles the old cleanup destroyed", () => {
    expect(
      textNodes(pasteToDoc('<p><span style="font-weight:600">x</span></p>'))[0]?.marks,
    ).toEqual([{ type: "bold" }]);
    expect(
      textNodes(pasteToDoc('<p><span style="font-weight:400">x</span></p>'))[0]?.marks ?? [],
    ).toStrictEqual([]);
    expect(
      textNodes(pasteToDoc('<p><b style="font-weight:normal">x</b></p>'))[0]?.marks ?? [],
    ).toStrictEqual([]);
  });

  it("round-trips mentions through a Word-detected paste", () => {
    const doc = pasteToDoc(
      '<p class="MsoNormal"><span data-type="mention" data-id="u1" data-text="Ada" data-mention-type="person">@Ada</span> hi</p>',
    );

    const mention = textNodes(doc).find((node) => node.type === "mention");
    expect(mention).toMatchObject({
      type: "mention",
      attrs: { id: "u1", text: "Ada", itemType: "person" },
    });
  });
});

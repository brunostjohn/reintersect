// @vitest-environment jsdom
import type { JSONContent } from "@tiptap/core";
import type { Schema as ProseMirrorSchema } from "@tiptap/pm/model";
import { generateText, getSchema } from "@tiptap/core";
import { generateHTML, generateJSON } from "@tiptap/html/server";
import { describe, expect, it } from "vitest";
import { paragraphNode, textNode, textParagraphNode } from "#isomorphic/contentBuilders.ts";
import { type TiptapContentType, TiptapContentTypeSchema } from "#isomorphic/contentTypes.ts";
import { cleanPastedHTML } from "#isomorphic/editorExtensions/pasteCleanup.ts";
import { getBaseExtensions } from "#isomorphic/extensions.ts";
import { getServerExtensions } from "#server/extensions.ts";
import { getTableExtensions, TABLE_NODE_TYPES, tableRows } from "./index.ts";

const postExtensions = getBaseExtensions({ type: "posts" });

const cell = (type: "tableHeader" | "tableCell", text: string, colwidth: number[] | null) => ({
  type,
  attrs: { colspan: 1, rowspan: 1, colwidth, align: null },
  content: [textParagraphNode(text)],
});

const table: JSONContent = {
  type: "table",
  content: [
    {
      type: "tableRow",
      content: [cell("tableHeader", "Metric", [100]), cell("tableHeader", "Value", [120])],
    },
    {
      type: "tableRow",
      content: [cell("tableCell", "Revenue", [100]), cell("tableCell", "10", [120])],
    },
  ],
};

const tableDocument: JSONContent = {
  type: "doc",
  content: [textParagraphNode("Intro"), table, textParagraphNode("Outro")],
};

const tableSpecs = (schema: ProseMirrorSchema) =>
  TABLE_NODE_TYPES.map((name) => ({
    name,
    content: schema.nodes[name]?.spec.content,
    attrs: Object.keys(schema.nodes[name]?.spec.attrs ?? {}).sort(),
  }));

const MISSING_TABLE: JSONContent = { type: "missing" };

const pastedTable = (html: string): JSONContent =>
  (generateJSON(cleanPastedHTML(html), postExtensions).content ?? []).find(
    (node: JSONContent) => node.type === "table",
  ) ?? MISSING_TABLE;

describe("table schema registries", () => {
  it.each(["posts", "comments"] as const)(
    "exposes the same table nodes in the isomorphic and server %s schemas",
    (type) => {
      const base = tableSpecs(getSchema(getBaseExtensions({ type })));

      expect(tableSpecs(getSchema(getServerExtensions({ type })))).toEqual(base);
      expect(base).toEqual([
        { name: "table", content: "tableRow+", attrs: [] },
        { name: "tableRow", content: "(tableCell | tableHeader)*", attrs: [] },
        {
          name: "tableHeader",
          content: "paragraph+",
          attrs: ["align", "colspan", "colwidth", "rowspan"],
        },
        {
          name: "tableCell",
          content: "paragraph+",
          attrs: ["align", "colspan", "colwidth", "rowspan"],
        },
      ]);
    },
  );

  it("exposes the post table nodes in the story schema with block ids", () => {
    expect(tableSpecs(getSchema(getBaseExtensions({ type: "story" })))).toEqual(
      tableSpecs(getSchema(postExtensions)).map((spec) => ({
        ...spec,
        attrs: [...spec.attrs, "blockId"].sort(),
      })),
    );
  });

  it.each(
    TiptapContentTypeSchema.literals.filter(
      (type): type is Exclude<TiptapContentType, "posts" | "comments" | "story"> =>
        type !== "posts" && type !== "comments" && type !== "story",
    ),
  )("keeps tables out of %s", (type) => {
    for (const schema of [
      getSchema(getBaseExtensions({ type })),
      getSchema(getServerExtensions({ type })),
    ]) {
      expect(TABLE_NODE_TYPES.filter((name) => schema.nodes[name] !== undefined)).toEqual([]);
    }
  });

  it("keeps the editor's resizable table on the canonical schema", () => {
    const [canonical] = getTableExtensions();
    const [resizable] = getTableExtensions({ resizable: true });

    expect(canonical?.options).toMatchObject({ resizable: false, renderWrapper: true });
    expect(resizable?.options).toMatchObject({ resizable: true, renderWrapper: true });
    expect(tableSpecs(getSchema([...postExtensions.slice(0, 1), ...getTableExtensions()]))).toEqual(
      tableSpecs(
        getSchema([...postExtensions.slice(0, 1), ...getTableExtensions({ resizable: true })]),
      ),
    );
  });
});

describe("table rendering", () => {
  it("renders a scroll wrapper and a colgroup carrying the stored widths", () => {
    const html = generateHTML({ type: "doc", content: [table] }, postExtensions);

    expect(html).toContain('<div class="tableWrapper"><table style="width: 220px;">');
    expect(html).toContain(
      '<colgroup><col style="width: 100px;"><col style="width: 120px;"></colgroup>',
    );
    expect(html).toContain('<th colspan="1" rowspan="1" colwidth="100"><p>Metric</p></th>');
  });

  it("renders only a known alignment into the cell style", () => {
    const aligned = (align: string): JSONContent => ({
      type: "doc",
      content: [
        {
          type: "table",
          content: [
            {
              type: "tableRow",
              content: [{ type: "tableCell", attrs: { align }, content: [textParagraphNode("x")] }],
            },
          ],
        },
      ],
    });

    expect(generateHTML(aligned("right"), postExtensions)).toContain('style="text-align: right;"');
    expect(generateHTML(aligned("left; position: fixed"), postExtensions)).not.toContain(
      "position",
    );
  });

  it("projects rows as lines with a blank line after the table", () => {
    expect(generateText(tableDocument, postExtensions, { blockSeparator: "\n" })).toBe(
      "Intro\nMetric | Value\nRevenue | 10\n\nOutro",
    );
  });

  it("renders the same row lines from the server registry", () => {
    expect(
      generateText(tableDocument, getServerExtensions({ type: "posts" }), {
        blockSeparator: "\n",
      }),
    ).toBe("Intro\nMetric | Value\nRevenue | 10\n\nOutro");
  });

  it("renders GFM through the node's markdown hook with the caller's inline renderer", () => {
    const [tableExtension] = getTableExtensions();
    const bold: JSONContent = {
      type: "table",
      content: [
        {
          type: "tableRow",
          content: [
            {
              type: "tableHeader",
              content: [paragraphNode([textNode("Metric", [{ type: "bold" }])])],
            },
          ],
        },
      ],
    };
    const markdown = tableExtension?.config.renderMarkdown?.(
      bold,
      {
        renderChildren: (nodes: JSONContent | JSONContent[]) =>
          [nodes]
            .flat()
            .map((node) => (node.marks?.length ? `**${node.text}**` : (node.text ?? "")))
            .join(""),
        wrapInBlock: (_prefix: string, content: string) => content,
        indent: (content: string) => content,
      },
      {} as never,
    );

    expect(markdown).toBe("| **Metric** |\n| --- |");
  });
});

describe("pasted tables", () => {
  const rows = [
    ["Metric", "Value"],
    ["Revenue", "10"],
  ];

  it("keeps a Google Sheets table and its alignment", () => {
    const parsed = pastedTable(
      '<meta charset="utf-8"><google-sheets-html-origin><style type="text/css"><!--td {border: 1px solid #cccccc;}br {mso-data-placement:same-cell;}--></style><table cellspacing="0" cellpadding="0" dir="ltr" border="1" data-sheets-root="1"><colgroup><col width="100"/><col width="120"/></colgroup><tbody><tr style="height:21px;"><td style="font-weight:bold;">Metric</td><td style="font-weight:bold;">Value</td></tr><tr style="height:21px;"><td>Revenue</td><td style="text-align:right;">10</td></tr></tbody></table></google-sheets-html-origin>',
    );

    expect(tableRows(parsed)).toEqual(rows);
    expect(parsed.content?.[1]?.content?.[1]?.attrs?.align).toBe("right");
  });

  it("keeps an Excel table through Office cleanup and clamps narrow columns", () => {
    const parsed = pastedTable(
      `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel"><head><style><!--.xl65 {font-weight:700;}--></style></head><body><table border=0 cellpadding=0 cellspacing=0 width=107><!--StartFragment--><col width=87><col width=20><tr height=20><td height=20 class=xl65 width=87>Metric</td><td class=xl65 width=20>Value</td></tr><tr height=20><td height=20>Revenue</td><td align=right>10</td></tr><!--EndFragment--></table></body></html>`,
    );

    expect(tableRows(parsed)).toEqual(rows);
    expect(parsed.content?.[0]?.content?.[1]?.attrs?.colwidth).toEqual([40]);
  });

  it("keeps a Google Docs table inside the docs wrapper", () => {
    const parsed = pastedTable(
      '<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-abc"><div dir="ltr" align="left"><table style="border:none;border-collapse:collapse;"><colgroup><col width="301" /><col width="301" /></colgroup><tbody><tr><td><p dir="ltr"><span style="font-weight:400;">Metric</span></p></td><td><p dir="ltr"><span style="font-weight:400;">Value</span></p></td></tr><tr><td><p dir="ltr"><span>Revenue</span></p></td><td><p dir="ltr"><span>10</span></p></td></tr></tbody></table></div></b>',
    );

    expect(tableRows(parsed)).toEqual(rows);
  });

  it("keeps a Notion simple table", () => {
    const parsed = pastedTable(
      '<table id="t1" class="simple-table"><tbody><tr id="r1"><td id="c1" class="">Metric</td><td id="c2" class="">Value</td></tr><tr id="r2"><td id="c3" class="">Revenue</td><td id="c4" class="">10</td></tr></tbody></table>',
    );

    expect(tableRows(parsed)).toEqual(rows);
  });
});

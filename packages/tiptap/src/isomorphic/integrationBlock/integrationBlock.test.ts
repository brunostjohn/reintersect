// @vitest-environment jsdom
import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { generateHTML, generateJSON } from "@tiptap/html/server";
import { Effect, Either, HashMap, Schema } from "effect";
import { projectAnchorText } from "#isomorphic/anchor/index.ts";
import { documentNode, textParagraphNode } from "#isomorphic/contentBuilders.ts";
import { DESKTOP_REGIME, estimateBlockHeight } from "#isomorphic/contentHeight.ts";
import { getContentStatus, hasInteractiveNode } from "#isomorphic/contentHelpers.ts";
import { getBaseExtensions } from "#isomorphic/extensions.ts";
import { projectDocumentSegments, projectPreviewSegments } from "#isomorphic/projection.ts";
import { quoteNode } from "#isomorphic/quote/attrs.ts";
import { quoteContentBlocks } from "#isomorphic/quote/content.ts";
import { TiptapDocumentValidationSchema, TiptapTitleSchema } from "#isomorphic/validators.ts";
import { convertToMarkdown, convertToPlainText } from "#server/index.ts";
import {
  decodeIntegrationBlockAttrs,
  INTEGRATION_BLOCK,
  type IntegrationBlockAttrs,
  integrationBlockText,
} from "./attrs.ts";
import { getIntegrationBlocks } from "./content.ts";
import { makeIntegrationBlockNode } from "./extension.ts";

const ATTRS: IntegrationBlockAttrs = {
  blockId: "block_1",
  appId: "app_1",
  blockType: "deploy",
  title: "Deploy web",
  summary: "Ships main to production after approval.",
};

const blockNode = makeIntegrationBlockNode(ATTRS);
const reply = documentNode([textParagraphNode("Ready to ship."), blockNode]);

const decodeDocument = Schema.decodeUnknownEither(TiptapDocumentValidationSchema);

const isValid = (type: string, document: JSONContent) =>
  Either.isRight(decodeDocument({ type, document }));

const ANCHOR = { exact: "ship", prefix: "", suffix: "", start: 0 };

describe("integrationBlock attrs", () => {
  it("decodes valid attrs", () => {
    expect(Either.getOrThrow(decodeIntegrationBlockAttrs(ATTRS))).toEqual(ATTRS);
  });

  it.each([
    { ...ATTRS, blockId: "" },
    { ...ATTRS, blockId: "block 1" },
    { ...ATTRS, appId: "app/1" },
    { ...ATTRS, blockType: "Deploy" },
    { ...ATTRS, blockType: "d".repeat(49) },
    { ...ATTRS, title: "   " },
    { ...ATTRS, summary: "x".repeat(281) },
    { ...ATTRS, summary: null },
  ])("rejects %o", (attrs) => {
    expect(Either.isLeft(decodeIntegrationBlockAttrs(attrs))).toBe(true);
  });

  it("builds a node from valid attrs only", () => {
    expect(blockNode).toEqual({ type: INTEGRATION_BLOCK, attrs: ATTRS });
    expect(() => makeIntegrationBlockNode({ ...ATTRS, blockId: "" })).toThrow();
  });

  it("falls back to its title and summary as text", () => {
    expect(integrationBlockText(ATTRS)).toBe(
      "Deploy web\nShips main to production after approval.",
    );
    expect(integrationBlockText({ ...ATTRS, summary: "Deploy web" })).toBe("Deploy web");
    expect(integrationBlockText({ blockId: "block_1" })).toBe("");
  });
});

describe("integrationBlock validation", () => {
  it.each(["posts", "comments", "messages"])("accepts a block in %s", (type) => {
    expect(isValid(type, reply)).toBe(true);
    expect(isValid(type, documentNode([blockNode]))).toBe(true);
  });

  it.each(["decisions", "resolutionNote", "agentPrompt", "title"])(
    "rejects a block in %s",
    (type) => {
      expect(isValid(type, reply)).toBe(false);
    },
  );

  it.each([{ ...ATTRS, blockType: "Deploy" }, { ...ATTRS, title: "" }, { blockId: "block_1" }])(
    "rejects a block whose attrs are %o",
    (attrs) => {
      expect(isValid("posts", documentNode([{ type: INTEGRATION_BLOCK, attrs }]))).toBe(false);
    },
  );

  it("rejects a block inside a quote", () => {
    const quoted = quoteNode({
      source: { kind: "post", id: "post_1" },
      anchor: ANCHOR,
      content: [textParagraphNode("ship"), blockNode],
    });

    expect(isValid("comments", documentNode([quoted]))).toBe(false);
  });

  it("rejects a block in a post title", () => {
    expect(Either.isLeft(Schema.decodeUnknownEither(TiptapTitleSchema)(reply))).toBe(true);
  });

  it("counts as ready, non-empty interactive content", () => {
    expect(getContentStatus(documentNode([blockNode]))).toEqual({
      isEmpty: false,
      hasPlaceholder: false,
      hasInteractive: true,
      ready: true,
    });
    expect(hasInteractiveNode(reply)).toBe(true);
  });
});

describe("integrationBlock serialization", () => {
  const extensions = getBaseExtensions({ type: "posts" });

  it("renders an empty atom and parses it back with the same attrs", () => {
    const html = generateHTML(reply, extensions);

    expect(html).toContain(
      '<div data-type="integrationBlock" data-block-id="block_1" data-app-id="app_1" data-block-type="deploy" data-title="Deploy web" data-summary="Ships main to production after approval."></div>',
    );
    expect(generateJSON(html, extensions)).toEqual(reply);
  });

  it("drops pasted markup whose attrs do not decode", () => {
    const html =
      '<p>Before</p><div data-type="integrationBlock" data-block-id="block 1" data-app-id="app_1" data-block-type="deploy" data-title="Deploy" data-summary="Ships"></div>';

    expect(generateJSON(html, extensions)).toEqual(documentNode([textParagraphNode("Before")]));
  });

  it.effect("writes its title and summary into plain text and Markdown", () =>
    Effect.gen(function* () {
      expect(yield* convertToPlainText("posts", reply)).toBe(
        "Ready to ship.\n\nDeploy web\nShips main to production after approval.",
      );
      expect(yield* convertToMarkdown("comments", reply)).toBe(
        "Ready to ship.\n\nDeploy web\n\nShips main to production after approval.",
      );
    }),
  );

  it.effect("prefers the injected block text keyed by block id", () =>
    Effect.gen(function* () {
      const integrationBlocks = HashMap.make(["block_1", "Deploy web\nStatus: Running"]);

      expect(yield* convertToPlainText("messages", reply, { integrationBlocks })).toBe(
        "Ready to ship.\n\nDeploy web\nStatus: Running",
      );
      expect(yield* convertToMarkdown("posts", reply, { integrationBlocks })).toBe(
        "Ready to ship.\n\nDeploy web\n\nStatus: Running",
      );
      expect(
        yield* convertToPlainText("posts", reply, {
          integrationBlocks: HashMap.make(["block_2", "Other block"]),
        }),
      ).toBe("Ready to ship.\n\nDeploy web\nShips main to production after approval.");
    }),
  );

  it("adds nothing to the anchor projection", () => {
    expect(projectAnchorText(reply)).toBe("Ready to ship.\n");
  });

  it("projects its title and summary into document and preview segments", () => {
    expect(projectDocumentSegments(documentNode([blockNode]))).toEqual([
      { type: "text", text: "Deploy web\n" },
      { type: "text", text: "Ships main to production after approval.\n" },
    ]);
    expect(projectPreviewSegments(documentNode([blockNode])).map(({ type }) => type)).toEqual([
      "text",
      "text",
    ]);
  });

  it("estimates the same fixed height whatever its text", () => {
    expect(estimateBlockHeight(blockNode, DESKTOP_REGIME)).toBe(
      estimateBlockHeight(makeIntegrationBlockNode({ ...ATTRS, summary: "x".repeat(280) })),
    );
    expect(estimateBlockHeight(blockNode)).toBeGreaterThan(
      estimateBlockHeight(textParagraphNode("Deploy web")),
    );
  });
});

describe("integrationBlock content", () => {
  it("becomes its title and summary when quoted", () => {
    expect(quoteContentBlocks([textParagraphNode("ship"), blockNode])).toEqual([
      textParagraphNode("ship"),
      textParagraphNode("Deploy web"),
      textParagraphNode("Ships main to production after approval."),
    ]);
  });

  it("lists decoded authored blocks once, skipping quotes and invalid attrs", () => {
    const second = makeIntegrationBlockNode({ ...ATTRS, blockId: "block_2" });
    const quoted = quoteNode({
      source: { kind: "post", id: "post_1" },
      anchor: ANCHOR,
      content: [makeIntegrationBlockNode({ ...ATTRS, blockId: "block_quoted" })],
    });

    expect(
      getIntegrationBlocks(
        documentNode([blockNode, quoted, { type: INTEGRATION_BLOCK, attrs: { blockId: "x" } }]),
        documentNode([second, blockNode]),
        null,
      ).map(({ blockId }) => blockId),
    ).toEqual(["block_1", "block_2"]);
  });
});

import { describe, expect, it } from "@effect/vitest";
import { Node } from "@tiptap/pm/model";
import { Either, Schema } from "effect";
import { actionButton, actions, block, header, line, node } from "./__fixtures__";
import { BlockUiDocumentSchema } from "./document.ts";
import { IconNameSchema, LUCIDE_ICON_NAMES } from "./icons";
import {
  BLOCK_UI_CONTAINER_NODES,
  BLOCK_UI_FLOW_GROUP,
  BLOCK_UI_INLINE_GROUP,
  BLOCK_UI_INLINE_NODES,
  BLOCK_UI_LEAF_NODES,
  BLOCK_UI_MARKS,
  BLOCK_UI_NODES,
  BLOCK_UI_REUSED_NODES,
  BLOCK_UI_TEXTBLOCK_NODES,
} from "./names.ts";
import { blockUiSchema, getBlockUiExtensions } from "./schema.ts";

describe("blockUiSchema", () => {
  it("is memoized", () => {
    expect(blockUiSchema()).toBe(blockUiSchema());
    expect(getBlockUiExtensions()).toBe(getBlockUiExtensions());
  });

  it("uses uiBlock as the top node", () => {
    expect(blockUiSchema().topNodeType.name).toBe("uiBlock");
  });

  it("defines exactly the catalog nodes and marks", () => {
    expect(Object.keys(blockUiSchema().nodes).sort()).toEqual(
      [...BLOCK_UI_NODES, ...BLOCK_UI_REUSED_NODES].sort(),
    );
    expect(Object.keys(blockUiSchema().marks).sort()).toEqual([...BLOCK_UI_MARKS].sort());
  });

  it("gives renderText to leaves only", () => {
    const { nodes } = blockUiSchema();

    expect(
      BLOCK_UI_CONTAINER_NODES.filter((name) => nodes[name].spec.toText !== undefined),
    ).toEqual([]);
    expect(
      [...BLOCK_UI_LEAF_NODES, ...BLOCK_UI_INLINE_NODES].filter(
        (name) => nodes[name].spec.toText === undefined || !nodes[name].isAtom,
      ),
    ).toEqual([]);
  });

  it("keeps catalog nodes out of the rich-text groups", () => {
    const { nodes } = blockUiSchema();

    expect(
      BLOCK_UI_NODES.filter((name) => {
        const groups = (nodes[name].spec.group ?? "").split(" ");

        return groups.includes("block") || groups.includes("inline");
      }),
    ).toEqual([]);
    expect(BLOCK_UI_INLINE_NODES.every((name) => nodes[name].isInline)).toBe(true);
    expect(BLOCK_UI_TEXTBLOCK_NODES.every((name) => nodes[name].isTextblock)).toBe(true);
    expect(nodes.uiText.spec.group).toBe(BLOCK_UI_FLOW_GROUP);
    expect(nodes.uiBadge.spec.group).toBe(BLOCK_UI_INLINE_GROUP);
  });

  it("keeps structure and zone nodes out of the flow group", () => {
    const { nodes } = blockUiSchema();

    expect(
      ["uiSection", "uiColumns", "uiTabs", "uiForm", "uiActions", "uiButton", "uiMenu"].filter(
        (name) => nodes[name].isInGroup(BLOCK_UI_FLOW_GROUP),
      ),
    ).toEqual([]);
    expect(nodes.uiSpacer).toBeUndefined();
    expect(blockUiSchema().marks.underline).toBeUndefined();
  });
});

const checks = (document: unknown) =>
  Either.isRight(Either.try(() => Node.fromJSON(blockUiSchema(), document).check()));

describe("block anatomy", () => {
  it.each([
    ["a header alone", block(header("Deploy finished"))],
    ["a body alone", block(line("Body"))],
    ["a zone alone", block(actions(actionButton("Go", "a0")))],
    ["a header and a zone", block(header("Deploy"), actions(actionButton("Go", "a0")))],
    [
      "header, body, zone and footer",
      block(
        header("Deploy"),
        line("Body"),
        actions(actionButton("Go", "a0")),
        node("uiFooter", undefined, [line("Updated")]),
      ),
    ],
  ])("accepts %s", (_, document) => {
    expect(checks(document)).toBe(true);
  });

  it.each([
    [
      "a header and a footer with nothing between",
      block(header("Deploy"), node("uiFooter", undefined, [line("Updated")])),
    ],
    ["a footer alone", block(node("uiFooter", undefined, [line("Updated")]))],
    ["a zone before the body", block(actions(actionButton("Go", "a0")), line("Body"))],
    [
      "two zones",
      block(line("Body"), actions(actionButton("Go", "a0")), actions(actionButton("Stop", "a1"))),
    ],
    ["a loose button", block(line("Body"), actionButton("Go", "a0"))],
    [
      "a zone inside a section",
      block(node("uiSection", undefined, [actions(actionButton("Go", "a0"))])),
    ],
  ])("rejects %s", (_, document) => {
    expect(checks(document)).toBe(false);
  });
});

describe("IconNameSchema", () => {
  it("allows the generated Lucide names and the app icon", () => {
    expect(LUCIDE_ICON_NAMES.length).toBeGreaterThanOrEqual(150);
    expect(Schema.is(IconNameSchema)("rocket")).toBe(true);
    expect(Schema.is(IconNameSchema)("app")).toBe(true);
  });

  it("rejects aliases and names outside the allowlist", () => {
    expect(Schema.is(IconNameSchema)("home")).toBe(false);
    expect(Schema.is(IconNameSchema)("skull")).toBe(false);
  });
});

describe("BlockUiDocumentSchema", () => {
  it("decodes a valid block", () => {
    expect(
      Either.isRight(Schema.decodeUnknownEither(BlockUiDocumentSchema)(block(line("x")))),
    ).toBe(true);
  });

  it("rejects unknown nodes and invalid attrs with paths", () => {
    const decoded = Schema.decodeUnknownEither(BlockUiDocumentSchema)(
      block(line("x"), { type: "uiCarousel" }, { type: "uiDivider", attrs: { style: "x" } }),
    );
    const message = Either.match(decoded, { onLeft: (error) => error.message, onRight: () => "" });

    expect(message).toContain("Unknown node uiCarousel");
    expect(message).toContain("style");
  });
});

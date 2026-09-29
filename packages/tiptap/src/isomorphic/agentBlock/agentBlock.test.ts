// @vitest-environment jsdom
import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { generateHTML, generateJSON } from "@tiptap/html/server";
import { Effect, Either, Schema } from "effect";
import { projectAnchorText } from "#isomorphic/anchor/index.ts";
import { documentNode, textParagraphNode } from "#isomorphic/contentBuilders.ts";
import { hasInteractiveNode } from "#isomorphic/contentHelpers.ts";
import { getBaseExtensions } from "#isomorphic/extensions.ts";
import { TiptapDocumentValidationSchema } from "#isomorphic/validators.ts";
import { convertToMarkdown, convertToPlainText } from "#server/index.ts";
import {
  AGENT_BLOCK_CHAT_TEXT,
  AGENT_BLOCK_DECISION_TEXT,
  AGENT_BLOCK_RUN_TEXT,
  decodeAgentBlockAttrs,
} from "./attrs.ts";
import { makeAgentBlockNode } from "./extension.ts";
import { containsAgentBlock, findAgentBlocks } from "./find.ts";

const runBlock = makeAgentBlockNode({ kind: "run", id: "conversation-1" });
const decisionBlock = makeAgentBlockNode({ kind: "decision", id: "decision-run-1" });
const chatBlock = makeAgentBlockNode({ kind: "chat", id: "conversation-2" });

const runReply = documentNode([textParagraphNode("Starting a run."), runBlock]);
const decisionReply = documentNode([decisionBlock]);
const chatReply = documentNode([textParagraphNode("Let's keep going in a chat."), chatBlock]);

const decodeDocument = Schema.decodeUnknownEither(TiptapDocumentValidationSchema);

const isValid = (type: string, document: JSONContent) =>
  Either.isRight(decodeDocument({ type, document }));

describe("agentBlock attrs", () => {
  it("decodes every kind", () => {
    expect(Either.getOrThrow(decodeAgentBlockAttrs({ kind: "run", id: "a" }))).toEqual({
      kind: "run",
      id: "a",
    });
    expect(Either.getOrThrow(decodeAgentBlockAttrs({ kind: "decision", id: "b" }))).toEqual({
      kind: "decision",
      id: "b",
    });
    expect(Either.getOrThrow(decodeAgentBlockAttrs({ kind: "chat", id: "c" }))).toEqual({
      kind: "chat",
      id: "c",
    });
  });

  it.each([
    { kind: "memo", id: "a" },
    { kind: "run", id: "" },
    { kind: "decision", id: "   " },
    { kind: "chat", id: "" },
    { kind: "run", id: null },
    { kind: null, id: "a" },
  ])("rejects %o", (attrs) => {
    expect(Either.isLeft(decodeAgentBlockAttrs(attrs))).toBe(true);
  });

  it("builds a node from valid attrs only", () => {
    expect(runBlock).toEqual({ type: "agentBlock", attrs: { kind: "run", id: "conversation-1" } });
    expect(() => makeAgentBlockNode({ kind: "run", id: "" })).toThrow();
  });
});

describe("agentBlock validation", () => {
  it("accepts a block after a paragraph in a comments document", () => {
    expect(isValid("comments", runReply)).toBe(true);
  });

  it("accepts a block as the only child of a comments document", () => {
    expect(isValid("comments", decisionReply)).toBe(true);
  });

  it("accepts a chat block after a paragraph in a comments document", () => {
    expect(isValid("comments", chatReply)).toBe(true);
  });

  it.each(["posts", "messages", "decisions", "resolutionNote", "agentPrompt", "title"])(
    "rejects a block in %s",
    (type) => {
      expect(isValid(type, runReply)).toBe(false);
    },
  );

  it.each([
    { kind: "memo", id: "conversation-1" },
    { kind: "run", id: "" },
  ])("rejects a block whose attrs are %o", (attrs) => {
    expect(isValid("comments", documentNode([{ type: "agentBlock", attrs }]))).toBe(false);
  });
});

describe("agentBlock serialization", () => {
  const extensions = getBaseExtensions({ type: "comments" });

  it("renders an empty div and drops the block when its HTML is parsed back", () => {
    const html = generateHTML(runReply, extensions);

    expect(html).toContain(
      '<div data-type="agentBlock" data-kind="run" data-id="conversation-1"></div>',
    );
    expect(generateJSON(html, extensions)).toEqual(
      documentNode([textParagraphNode("Starting a run.")]),
    );
  });

  it.effect("writes a fixed label per kind into plain text", () =>
    Effect.gen(function* () {
      const run = yield* convertToPlainText("comments", runReply);
      const decision = yield* convertToPlainText("comments", decisionReply);
      const chat = yield* convertToPlainText("comments", chatReply);

      expect(run).toContain("Starting a run.");
      expect(run).toContain(AGENT_BLOCK_RUN_TEXT);
      expect(decision).toBe(AGENT_BLOCK_DECISION_TEXT);
      expect(chat).toContain(AGENT_BLOCK_CHAT_TEXT);
    }),
  );

  it.effect("writes a fixed label per kind into Markdown", () =>
    Effect.gen(function* () {
      const run = yield* convertToMarkdown("comments", runReply);
      const decision = yield* convertToMarkdown("comments", decisionReply);
      const chat = yield* convertToMarkdown("comments", chatReply);

      expect(run).toContain(AGENT_BLOCK_RUN_TEXT);
      expect(decision).toContain(AGENT_BLOCK_DECISION_TEXT);
      expect(chat).toContain(AGENT_BLOCK_CHAT_TEXT);
    }),
  );

  it("adds nothing to the anchor projection", () => {
    expect(projectAnchorText(runReply)).toBe("Starting a run.\n");
    expect(projectAnchorText(decisionReply)).toBe("");
  });

  it("counts as an interactive node", () => {
    expect(hasInteractiveNode(decisionReply)).toBe(true);
  });
});

describe("findAgentBlocks", () => {
  it("returns decoded top-level blocks in document order", () => {
    const content = documentNode([
      decisionBlock,
      textParagraphNode("Between"),
      { type: "agentBlock", attrs: { kind: "run", id: "" } },
      runBlock,
      { type: "blockquote", content: [runBlock] },
    ]);

    expect(findAgentBlocks(content)).toEqual([
      { kind: "decision", id: "decision-run-1" },
      { kind: "run", id: "conversation-1" },
    ]);
  });

  it("returns nothing for empty content", () => {
    expect(findAgentBlocks(undefined)).toEqual([]);
    expect(findAgentBlocks(documentNode([textParagraphNode("Plain")]))).toEqual([]);
  });
});

describe("containsAgentBlock", () => {
  it("finds a block at any depth", () => {
    expect(containsAgentBlock(runReply)).toBe(true);
    expect(containsAgentBlock(documentNode([{ type: "blockquote", content: [runBlock] }]))).toBe(
      true,
    );
  });

  it("is false without a block", () => {
    expect(containsAgentBlock(documentNode([textParagraphNode("Plain")]))).toBe(false);
    expect(containsAgentBlock(null)).toBe(false);
  });
});

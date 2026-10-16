// @vitest-environment jsdom

import type { IntegrationBlockAttrs } from "@reintersect/tiptap/isomorphic";
import { m } from "@reintersect/copy/messages";
import {
  INTEGRATION_BLOCK,
  IntegrationBlock,
  isPlaceholderContentNode,
} from "@reintersect/tiptap/isomorphic";
import { Editor } from "@tiptap/core";
import { StarterKit } from "@tiptap/starter-kit";
import { flushSync } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import { getDocStatus } from "#svelte/editor/docStatus.ts";
import { DEPLOY_ATTRS } from "#svelte/nodes/integrationBlock/stories/storyBlocks.ts";
import {
  INTEGRATION_BLOCK_PLACEHOLDER,
  IntegrationBlockPlaceholder,
  insertPendingIntegrationBlock,
} from "./placeholder.ts";

const COMMAND = "/acme";

const PENDING = { title: "Deploy web", appName: "Acme Deploys", iconUrl: null };

type Answer = PromiseWithResolvers<IntegrationBlockAttrs | undefined>;

const editors: Array<Editor> = [];

afterEach(() => {
  for (const editor of editors.splice(0)) if (!editor.isDestroyed) editor.destroy();
  document.body.replaceChildren();
});

const editorWithCommand = () => {
  const element = document.createElement("div");
  const editor = new Editor({
    element,
    extensions: [StarterKit, IntegrationBlock().baseNodeCreate(), IntegrationBlockPlaceholder],
    content: `<p>Before</p><p>${COMMAND}</p>`,
  });
  const from = editor.state.doc.content.size - COMMAND.length - 1;

  document.body.append(element);
  editors.push(editor);
  flushSync();

  return { editor, element, range: { from, to: from + COMMAND.length } };
};

const insertPending = () => {
  const { editor, element, range } = editorWithCommand();
  const answer: Answer = Promise.withResolvers();
  const inserting = insertPendingIntegrationBlock({
    editor,
    range,
    pending: PENDING,
    insert: () => answer.promise,
  });

  flushSync();

  return { editor, element, answer, inserting };
};

const nodeTypes = (editor: Editor) => {
  const types: Array<string> = [];

  editor.state.doc.descendants((node) => {
    types.push(node.type.name);
  });

  return types;
};

const blockAttrs = (editor: Editor) =>
  editor.getJSON().content?.find(({ type }) => type === INTEGRATION_BLOCK)?.attrs;

describe("insertPendingIntegrationBlock", () => {
  it("shows the chosen block in place of the typed command and holds sending", () => {
    const { editor, element } = insertPending();
    const pending = element.querySelector("[data-integration-block-pending]");

    expect(nodeTypes(editor)).toContain(INTEGRATION_BLOCK_PLACEHOLDER);
    expect(editor.getText()).not.toContain(COMMAND);
    expect(pending?.getAttribute("aria-busy")).toBe("true");
    expect(pending?.textContent).toContain(PENDING.title);
    expect(pending?.textContent).toContain(
      m.integration_blocks_frame_attribution({ app: PENDING.appName }),
    );
    expect(getDocStatus(editor.state.doc)).toMatchObject({ hasPlaceholder: true, ready: false });
    expect(isPlaceholderContentNode(INTEGRATION_BLOCK_PLACEHOLDER)).toBe(true);
  });

  it("fills the block in place when the app answers, even after the person kept typing", async () => {
    const { editor, answer, inserting } = insertPending();

    editor.commands.insertContentAt(1, "Still ");
    editor.commands.insertContentAt(editor.state.doc.content.size, "<p>After</p>");
    answer.resolve(DEPLOY_ATTRS);
    await inserting;

    expect(nodeTypes(editor)).not.toContain(INTEGRATION_BLOCK_PLACEHOLDER);
    expect(blockAttrs(editor)).toEqual(DEPLOY_ATTRS);
    expect(editor.getJSON().content?.map(({ type }) => type)).toEqual([
      "paragraph",
      INTEGRATION_BLOCK,
      "paragraph",
      "paragraph",
    ]);
    expect(editor.getText()).toContain("Still Before");
    expect(editor.getText()).toContain("After");
    expect(getDocStatus(editor.state.doc)).toMatchObject({ hasPlaceholder: false, ready: true });
  });

  it.each([
    ["the app inserts nothing", (answer: Answer) => answer.resolve(undefined)],
    ["the request fails", (answer: Answer) => answer.reject(new Error("offline"))],
  ])("removes the pending block when %s", async (_, settle) => {
    const { editor, inserting, answer } = insertPending();

    settle(answer);
    await inserting;

    expect(nodeTypes(editor)).not.toContain(INTEGRATION_BLOCK_PLACEHOLDER);
    expect(nodeTypes(editor)).not.toContain(INTEGRATION_BLOCK);
    expect(editor.getText().trim()).toBe("Before");
  });

  it("undoes the insert in one step and redoes the finished block", async () => {
    const { editor, answer, inserting } = insertPending();

    answer.resolve(DEPLOY_ATTRS);
    await inserting;
    editor.commands.undo();

    expect(nodeTypes(editor)).not.toContain(INTEGRATION_BLOCK);
    expect(nodeTypes(editor)).not.toContain(INTEGRATION_BLOCK_PLACEHOLDER);
    expect(editor.getText()).toContain(COMMAND);

    editor.commands.redo();

    expect(blockAttrs(editor)).toEqual(DEPLOY_ATTRS);
    expect(nodeTypes(editor)).not.toContain(INTEGRATION_BLOCK_PLACEHOLDER);
  });

  it("finishes a pending block that redo brings back after the app answered", async () => {
    const { editor, answer, inserting } = insertPending();

    editor.commands.undo();
    answer.resolve(DEPLOY_ATTRS);
    await inserting;

    expect(nodeTypes(editor)).not.toContain(INTEGRATION_BLOCK);
    expect(editor.getText()).toContain(COMMAND);

    editor.commands.redo();

    expect(blockAttrs(editor)).toEqual(DEPLOY_ATTRS);
    expect(nodeTypes(editor)).not.toContain(INTEGRATION_BLOCK_PLACEHOLDER);

    editor.commands.undo();

    expect(nodeTypes(editor)).not.toContain(INTEGRATION_BLOCK);
    expect(nodeTypes(editor)).not.toContain(INTEGRATION_BLOCK_PLACEHOLDER);
    expect(editor.getText()).toContain(COMMAND);
  });

  it("settles quietly when the editor is gone before the app answers", async () => {
    const { editor, answer, inserting } = insertPending();

    editor.destroy();
    answer.resolve(DEPLOY_ATTRS);

    await expect(inserting).resolves.toBeUndefined();
  });

  it("never brings a pending block back from pasted html", () => {
    const { editor } = editorWithCommand();

    editor.commands.insertContent(
      `<div data-type="${INTEGRATION_BLOCK_PLACEHOLDER}" data-id="pasted"></div>`,
    );

    expect(nodeTypes(editor)).not.toContain(INTEGRATION_BLOCK_PLACEHOLDER);
  });
});

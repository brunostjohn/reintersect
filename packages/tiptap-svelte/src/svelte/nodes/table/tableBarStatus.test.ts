// @vitest-environment jsdom

import type { Editor } from "@tiptap/core";
import { Option } from "effect";
import { afterEach, describe, expect, it } from "vitest";
import { createTableEditor, tableJson } from "#svelte/nodes/table/__test__/tableFixtures.ts";
import { tableElementAt } from "./tableBarStatus.ts";

const editors: Editor[] = [];

const tableEditor = () => {
  const editor = createTableEditor([tableJson({ rows: 2, columns: 2 })]);
  editors.push(editor);

  return editor;
};

afterEach(() => {
  editors.splice(0).forEach((editor) => {
    editor.destroy();
  });
});

describe("tableElementAt", () => {
  it("returns the table element of a mounted editor", () => {
    const editor = tableEditor();

    expect(Option.isSome(tableElementAt(editor, 0))).toBe(true);
  });

  it("returns none after the editor unmounts", () => {
    const editor = tableEditor();
    editor.unmount();

    expect(tableElementAt(editor, 0)).toEqual(Option.none());
  });

  it("returns none after the editor is destroyed", () => {
    const editor = tableEditor();
    editor.destroy();

    expect(tableElementAt(editor, 0)).toEqual(Option.none());
  });
});

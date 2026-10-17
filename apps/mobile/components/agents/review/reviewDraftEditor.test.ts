/// <reference types="jest" />

import { ReviewDraftEditor } from "./reviewDraftEditor";

describe("ReviewDraftEditor", () => {
  it("keeps a draft body after its row unmounts so a recycled form gets it back", () => {
    const editor = new ReviewDraftEditor();

    editor.open("draft-a", "");
    editor.write("draft-a", "Rename this");

    expect(editor.bodyOf("draft-a")).toBe("Rename this");
  });

  it("starts an edit from the saved body and keeps typed text when reopened", () => {
    const editor = new ReviewDraftEditor();

    editor.open("comment-a", "Saved body");
    editor.write("comment-a", "Edited body");
    editor.open("comment-a", "Saved body");

    expect(editor.bodyOf("comment-a")).toBe("Edited body");
  });

  it("asks for focus once, until the form reports it focused", () => {
    const editor = new ReviewDraftEditor();

    editor.open("draft-a", "");

    expect(editor.wantsFocus("draft-a")).toBe(true);
    editor.focused("draft-a");
    expect(editor.wantsFocus("draft-a")).toBe(false);
  });

  it("drops a body on close and notifies subscribers only for real changes", () => {
    const editor = new ReviewDraftEditor();
    const listener = jest.fn();

    editor.subscribe(listener);
    editor.open("draft-a", "");
    editor.write("draft-a", "");
    editor.write("draft-a", "Text");
    editor.drop("draft-a");
    editor.drop("draft-a");

    expect(editor.bodyOf("draft-a")).toBeUndefined();
    expect(editor.wantsFocus("draft-a")).toBe(false);
    expect(listener).toHaveBeenCalledTimes(3);
  });
});

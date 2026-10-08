import type { JSONContent } from "@tiptap/core";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { editDrafts, messageEditKey } from "$lib/stores/editDrafts.svelte";
import EditAgentPromptEditor from "./EditAgentPromptEditor.svelte";

vi.mock("@reintersect/tiptap-svelte", () => ({
  Tiptap: () => undefined,
  createTiptap: (config: { content: JSONContent }) => ({
    getJSON: () => config.content,
    isBlank: false,
    editor: { state: { doc: config.content } },
  }),
  getDocStatus: () => ({ ready: true }),
  trimJsonContent: (content: JSONContent) => content,
}));

const EDIT_KEY = messageEditKey("user-1");

const EDITED: JSONContent = {
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "Ask again" }] }],
};

type ResendEdit = (options: {
  content: JSONContent;
  userMessageId: string;
  onApplied: () => void;
}) => Promise<boolean>;

const renderEditor = (onResendEdit: ResendEdit) => {
  editDrafts.start(EDIT_KEY, EDITED);

  return render(EditAgentPromptEditor, {
    props: { editKey: EDIT_KEY, userMessageId: "user-1", onResendEdit },
  });
};

afterEach(() => {
  cleanup();
  editDrafts.cancel(EDIT_KEY);
});

describe("EditAgentPromptEditor save", () => {
  it("leaves edit mode once the edit applies, while the reply is still streaming", async () => {
    const stream = Promise.withResolvers<boolean>();
    const onResendEdit = vi.fn<ResendEdit>(({ onApplied }) => {
      onApplied();

      return stream.promise;
    });

    renderEditor(onResendEdit);
    await fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(onResendEdit).toHaveBeenCalledWith(
      expect.objectContaining({ content: EDITED, userMessageId: "user-1" }),
    );
    expect(editDrafts.has(EDIT_KEY)).toBe(false);

    stream.resolve(true);
    await stream.promise;

    expect(editDrafts.has(EDIT_KEY)).toBe(false);
  });

  it("reopens with the edit when it is rejected after it applied", async () => {
    const onResendEdit = vi.fn<ResendEdit>(({ onApplied }) => {
      onApplied();

      return Promise.resolve(false);
    });

    renderEditor(onResendEdit);
    await fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await vi.waitFor(() => expect(editDrafts.has(EDIT_KEY)).toBe(true));

    expect(editDrafts.get(EDIT_KEY)).toStrictEqual(EDITED);
  });

  it("stays in edit mode when the edit is rejected before it applied", async () => {
    const onResendEdit = vi.fn<ResendEdit>(() => Promise.resolve(false));

    renderEditor(onResendEdit);
    await fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(onResendEdit).toHaveBeenCalledOnce();
    expect(editDrafts.has(EDIT_KEY)).toBe(true);
    expect(screen.getByRole("button", { name: "Save" })).toBeTruthy();
  });
});

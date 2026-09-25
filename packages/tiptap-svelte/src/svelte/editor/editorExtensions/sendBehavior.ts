import type { Editor } from "@tiptap/core";
import type { Contexts } from "#lib/svelte/index.ts";
import { Extension } from "@tiptap/core";
import {
  SEND_BEHAVIOR_CONTEXT_KEY,
  type SendBehaviorContext,
  type SendSurface,
} from "./sendBehaviorContext";
import { useSuggestionState } from "./suggestionState.svelte";

interface SendBehaviorOptions {
  contexts: Contexts;
  surface: SendSurface;
  onSend?: () => void;
  onModSend?: () => boolean;
}

const suggestionIsOpen = (editor: Editor) =>
  useSuggestionState().checkOpenByPrefix(`${editor.commands.getEditorId()}`);

const insertNewline = (editor: Editor) =>
  editor.commands.first(({ commands }) => [
    () => commands.splitListItem("listItem"),
    () => commands.newlineInCode(),
    () => commands.createParagraphNear(),
    () => commands.liftEmptyBlock(),
    () => commands.splitBlock(),
  ]);

export const sendBehavior = Extension.create<SendBehaviorOptions>({
  name: "sendBehavior",
  addOptions() {
    return {
      contexts: new Map(),
      surface: "messages",
      onSend: undefined,
      onModSend: undefined,
    };
  },
  addKeyboardShortcuts() {
    const sendsOnEnter = () => {
      const context: SendBehaviorContext | undefined =
        this.options.contexts.get(SEND_BEHAVIOR_CONTEXT_KEY);

      return context?.sendsOnEnter(this.options.surface) ?? false;
    };

    const handleModEnter = ({ editor }: { editor: Editor }) => {
      const { onSend, onModSend } = this.options;
      if (!(onSend || onModSend)) return false;
      if (suggestionIsOpen(editor)) return true;
      if (onModSend?.()) return true;
      if (sendsOnEnter()) return insertNewline(editor);
      if (!onSend) return false;

      onSend();
      return true;
    };

    return {
      "Shift-Enter": ({ editor }) => editor.chain().setHardBreak().scrollIntoView().run(),
      Enter: ({ editor }) => {
        const { onSend } = this.options;
        if (!onSend) return false;
        if (suggestionIsOpen(editor)) return false;
        if (!sendsOnEnter()) return false;

        onSend();
        return true;
      },
      "Mod-Enter": handleModEnter,
      "Ctrl-Enter": handleModEnter,
    };
  },
});

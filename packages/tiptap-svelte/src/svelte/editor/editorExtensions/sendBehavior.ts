import type { Editor, KeyboardShortcutCommand } from "@tiptap/core";
import type { Node as ProseMirrorNode, ResolvedPos } from "@tiptap/pm/model";
import type { Contexts } from "#lib/svelte/index.ts";
import { Extension } from "@tiptap/core";
import {
  type EditorState,
  NodeSelection,
  Plugin,
  PluginKey,
  TextSelection,
} from "@tiptap/pm/state";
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

interface CircleChatShortcutOptions {
  readonly options: SendBehaviorOptions;
  readonly sendsOnEnter: () => boolean;
}

const MULTILINE_CELL_TYPES: ReadonlySet<string> = new Set(["tableCell", "tableHeader"]);

const trailingParagraphKey = new PluginKey("circleChatTrailingParagraph");

const REUSE_TRAILING_PARAGRAPH = "reuse";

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

const breaksSoftly = ($from: ResolvedPos) =>
  $from.depth > 0 &&
  $from.parent.type.name === "paragraph" &&
  MULTILINE_CELL_TYPES.has($from.node($from.depth - 1).type.name);

const isEmptyParagraph = (node: ProseMirrorNode | null) =>
  node?.type.name === "paragraph" && node.content.size === 0;

const dropTrailingParagraphAfterCaret = (state: EditorState) => {
  const { doc, selection } = state;
  const { $from } = selection;
  const last = doc.lastChild;
  const lastStart = doc.content.size - (last?.nodeSize ?? 0);

  if (!(isEmptyParagraph(last) && isEmptyParagraph($from.parent))) return null;
  if ($from.depth !== 1 || $from.after() !== lastStart) return null;

  return state.tr.delete(lastStart, doc.content.size);
};

const continueBlock: KeyboardShortcutCommand = ({ editor }) => {
  const { $from } = editor.state.selection;
  const splitsParagraph = $from.depth === 1 && $from.parent.type.name === "paragraph";

  return editor
    .chain()
    .first(({ commands, state }) => [
      () => commands.newlineInCode(),
      () => breaksSoftly(state.selection.$from) && commands.setHardBreak(),
      () => commands.splitListItem("listItem"),
      () => commands.createParagraphNear(),
      () => commands.liftEmptyBlock(),
      () => commands.splitBlock(),
    ])
    .setMeta(trailingParagraphKey, splitsParagraph ? null : REUSE_TRAILING_PARAGRAPH)
    .scrollIntoView()
    .run();
};

const inMultilineBlock = (editor: Editor) => {
  const { $from } = editor.state.selection;
  const ancestors = Array.from({ length: $from.depth + 1 }, (_, depth) => $from.node(depth));

  return (
    $from.parent.type.spec.code === true ||
    ancestors.some((node) => MULTILINE_CELL_TYPES.has(node.type.name))
  );
};

const trailingParagraph = () =>
  new Plugin({
    key: trailingParagraphKey,
    appendTransaction: (transactions, previous, state) => {
      const { paragraph } = state.schema.nodes;
      const last = state.doc.lastChild;
      if (!transactions.some(({ docChanged }) => docChanged)) return null;

      const reuses = transactions.some(
        (transaction) => transaction.getMeta(trailingParagraphKey) === REUSE_TRAILING_PARAGRAPH,
      );
      const dropped = reuses ? dropTrailingParagraphAfterCaret(state) : null;
      if (dropped) return dropped;
      if (!(paragraph && last) || last.type === paragraph) return null;

      const end = state.doc.content.size;
      const { selection } = state;
      const tr = state.tr.insert(end, paragraph.create());
      if (
        selection.$head.parent.isTextblock ||
        selection.to !== end ||
        (selection instanceof NodeSelection &&
          previous.doc.content.content.includes(selection.node))
      ) {
        return tr;
      }

      return tr.setSelection(TextSelection.create(tr.doc, end + 1));
    },
  });

const circleChatShortcuts = ({ options, sendsOnEnter }: CircleChatShortcutOptions) => {
  const handleModEnter: KeyboardShortcutCommand = ({ editor }) => {
    const { onSend, onModSend } = options;
    if (!(onSend || onModSend)) return false;
    if (suggestionIsOpen(editor)) return true;
    if (onModSend?.()) return true;
    if (sendsOnEnter() && !inMultilineBlock(editor)) return insertNewline(editor);
    if (!onSend) return false;

    onSend();
    return true;
  };

  return {
    "Shift-Enter": continueBlock,
    Enter: ({ editor }) => {
      const { onSend } = options;
      if (!onSend) return false;
      if (suggestionIsOpen(editor)) return false;
      if (!sendsOnEnter() || inMultilineBlock(editor)) return false;

      onSend();
      return true;
    },
    "Mod-Enter": handleModEnter,
    "Ctrl-Enter": handleModEnter,
  } satisfies Record<string, KeyboardShortcutCommand>;
};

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
  addProseMirrorPlugins() {
    return this.options.surface === "circleChat" ? [trailingParagraph()] : [];
  },
  addKeyboardShortcuts() {
    const sendsOnEnter = () => {
      const context: SendBehaviorContext | undefined =
        this.options.contexts.get(SEND_BEHAVIOR_CONTEXT_KEY);

      return context?.sendsOnEnter(this.options.surface) ?? false;
    };

    if (this.options.surface === "circleChat") {
      return circleChatShortcuts({ options: this.options, sendsOnEnter });
    }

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

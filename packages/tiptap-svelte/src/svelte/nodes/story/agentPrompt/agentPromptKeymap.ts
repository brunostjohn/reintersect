import type { EditorState, Transaction } from "@tiptap/pm/state";
import type { Contexts } from "#lib/svelte/index.ts";
import type { StoryEditorAdapter } from "#svelte/nodes/story/types.ts";
import type { LocatedAgentPrompt } from "./agentPromptState.ts";
import { Extension } from "@tiptap/core";
import { Selection, TextSelection } from "@tiptap/pm/state";
import { Option, pipe } from "effect";
import { useSuggestionState } from "#svelte/editor/editorExtensions/suggestionState.svelte.ts";
import { getStoryEditorAdapter } from "#svelte/nodes/story/adapter.ts";
import { bindStoryBackspace } from "#svelte/nodes/story/blockBoundaries.ts";
import { agentPromptAround, agentPromptAt, agentPromptRequest } from "./agentPromptState.ts";

interface AgentPromptKeymapOptions {
  contexts: Contexts;
}

interface SubmitAgentPromptOptions {
  readonly state: EditorState;
  readonly ask: StoryEditorAdapter["ask"];
}

interface SubmitAgentPromptAtOptions extends SubmitAgentPromptOptions {
  readonly pos: number;
}

const askFor = ({ state, ask }: SubmitAgentPromptOptions, prompt: LocatedAgentPrompt) => {
  const request = agentPromptRequest({ doc: state.doc, prompt });

  if (ask && Option.isSome(request)) ask(request.value);
};

export const submitAgentPrompt = (options: SubmitAgentPromptOptions) =>
  Option.match(agentPromptAround(options.state.selection.$from), {
    onNone: () => false,
    onSome: (prompt) => {
      askFor(options, prompt);

      return true;
    },
  });

export const submitAgentPromptAt = ({ pos, ...options }: SubmitAgentPromptAtOptions) =>
  Option.match(agentPromptAt({ doc: options.state.doc, pos }), {
    onNone: () => false,
    onSome: (prompt) => {
      askFor(options, prompt);

      return true;
    },
  });

const removalTransaction = (state: EditorState, { node, pos }: LocatedAgentPrompt) => {
  const $prompt = state.doc.resolve(pos);
  const end = pos + node.nodeSize;

  if (!$prompt.parent.canReplace($prompt.index(), $prompt.index() + 1)) {
    const tr = state.tr.replaceWith(pos, end, state.schema.nodes.paragraph.create());

    return tr.setSelection(TextSelection.create(tr.doc, pos + 1));
  }

  const tr = state.tr.delete(pos, end);

  return tr.setSelection(Selection.near(tr.doc.resolve(pos), -1));
};

export const removeEmptyAgentPrompt = (state: EditorState, dispatch?: (tr: Transaction) => void) =>
  pipe(
    agentPromptAround(state.selection.$from),
    Option.filter(({ node }) => node.content.size === 0),
    Option.match({
      onNone: () => false,
      onSome: (prompt) => {
        dispatch?.(removalTransaction(state, prompt).scrollIntoView());

        return true;
      },
    }),
  );

export const holdInsideAgentPrompt = (state: EditorState) =>
  Option.isSome(agentPromptAround(state.selection.$from));

export const AgentPromptKeymap = Extension.create<AgentPromptKeymapOptions>({
  name: "storyAgentPromptKeymap",
  priority: 1000,

  addOptions() {
    return { contexts: new Map() };
  },

  addKeyboardShortcuts() {
    const suggestionOpen = () =>
      useSuggestionState().checkOpenByPrefix(this.editor.storage.editorId?.id ?? "");
    const submit = () =>
      !suggestionOpen() &&
      submitAgentPrompt({
        state: this.editor.state,
        ask: getStoryEditorAdapter(this.options.contexts)?.ask,
      });
    const remove = () => removeEmptyAgentPrompt(this.editor.state, this.editor.view.dispatch);

    return {
      Enter: submit,
      "Mod-Enter": submit,
      "Shift-Enter": () => holdInsideAgentPrompt(this.editor.state),
      Escape: remove,
      ...bindStoryBackspace(remove),
    };
  },
});

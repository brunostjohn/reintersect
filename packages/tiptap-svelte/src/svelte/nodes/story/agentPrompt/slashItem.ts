import type { Transaction } from "@tiptap/pm/state";
import type { SlashMenuItem } from "#svelte/editor/suggestions/slashMenu/types.ts";
import type { StoryAgentNoun, StoryEditorAdapter } from "#svelte/nodes/story/types.ts";
import WandSparkles from "@lucide/svelte/icons/wand-sparkles";
import { m } from "@reintersect/copy/messages";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { TextSelection } from "@tiptap/pm/state";
import { Array, Option, pipe } from "effect";

const STORY_AGENT_SLASH_KEY = "story-agent";

export const insertAgentPromptDraft = (tr: Transaction) => {
  const { $from } = tr.selection;
  const prompt = tr.doc.type.schema.nodes[STORY_NODE.agentPrompt].create({ state: "draft" });
  const replacesBlock = $from.parent.type.name === "paragraph" && $from.parent.content.size === 0;
  const from = replacesBlock ? $from.before() : $from.after();

  tr.replaceWith(from, $from.after(), prompt);

  return tr.setSelection(TextSelection.create(tr.doc, from + 1));
};

const agentSlashItem = (noun: StoryAgentNoun): SlashMenuItem => ({
  title: m.editor_stories_agent_slash_title({ agent: noun.title }),
  description: m.editor_stories_agent_slash_description({ agent: noun.title }),
  alias: Array.dedupe(["agent", "ask", "ai", "write", noun.lower]),
  icon: WandSparkles,
  key: STORY_AGENT_SLASH_KEY,
  command: ({ editor, range }) =>
    editor
      .chain()
      .focus()
      .deleteRange(range)
      .command(({ tr }) => {
        insertAgentPromptDraft(tr);

        return true;
      })
      .run(),
});

export const storyAgentSlashItems = (adapter: StoryEditorAdapter | undefined) =>
  pipe(
    Option.fromNullable(adapter),
    Option.filter(({ ask }) => ask !== undefined),
    Option.match({
      onNone: (): ReadonlyArray<SlashMenuItem> => [],
      onSome: ({ agentNoun }) => [agentSlashItem(agentNoun)],
    }),
  );

import type { SlashMenuItem } from "@reintersect/tiptap-svelte";
import FoldVertical from "@lucide/svelte/icons/fold-vertical";

interface AgentSlashCommandHandlers {
  readonly compact: () => void;
  readonly canCompact: () => boolean;
}

export const createAgentSlashCommands = ({
  compact,
  canCompact,
}: AgentSlashCommandHandlers): SlashMenuItem[] => [
  {
    title: "Compact context",
    description: "Summarize the conversation so far to free up context",
    alias: ["compact"],
    icon: FoldVertical,
    available: canCompact,
    command: ({ editor, range }) => {
      editor.chain().focus().deleteRange(range).run();
      compact();
    },
  },
];

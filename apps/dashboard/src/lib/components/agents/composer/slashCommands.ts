import type { SlashMenuItem } from "@reintersect/tiptap-svelte";
import FoldVertical from "@lucide/svelte/icons/fold-vertical";
import { m } from "@reintersect/copy/messages";

interface AgentSlashCommandHandlers {
  readonly compact: () => void;
  readonly canCompact: () => boolean;
}

export const createAgentSlashCommands = ({
  compact,
  canCompact,
}: AgentSlashCommandHandlers): SlashMenuItem[] => [
  {
    title: m.agents_slash_compact_title(),
    description: m.agents_slash_compact_description(),
    alias: ["compact"],
    icon: FoldVertical,
    available: canCompact,
    command: ({ editor, range }) => {
      editor.chain().focus().deleteRange(range).run();
      compact();
    },
  },
];

import type { AgentCapabilities } from "@reintersect/effect/schema";
import type { SlashMenuItem } from "@reintersect/tiptap-svelte";
import FoldVertical from "@lucide/svelte/icons/fold-vertical";
import { m } from "@reintersect/copy/messages";

interface AgentSlashCommandHandlers {
  readonly compact: () => void;
  readonly canCompact: () => boolean;
  readonly capabilities: () => AgentCapabilities;
}

export const createAgentSlashCommands = ({
  compact,
  canCompact,
  capabilities,
}: AgentSlashCommandHandlers): SlashMenuItem[] => [
  {
    title: m.agents_slash_compact_title(),
    description: m.agents_slash_compact_description(),
    alias: ["compact"],
    icon: FoldVertical,
    available: () => capabilities().compact && canCompact(),
    command: ({ editor, range }) => {
      editor.chain().focus().deleteRange(range).run();
      compact();
    },
  },
];

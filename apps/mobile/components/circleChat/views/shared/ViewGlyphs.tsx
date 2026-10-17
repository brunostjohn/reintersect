import type { LucideIcon } from "lucide-react-native";
import type { ConversationKind, ConversationPhase } from "@/components/chat/model/types";
import { m } from "@reintersect/copy/messages";
import {
  Bot,
  FileText,
  Gavel,
  GitPullRequest,
  Images,
  MessageSquare,
  Phone,
  Video,
} from "lucide-react-native";
import { View } from "react-native";
import { phaseToneColor, statusIconOf } from "@/components/chat/rows/statusVisuals";
import { Icon } from "@/components/native/Icon";
import { useAgentNoun } from "@/hooks/useAgentNoun";
import { useResolvedScheme, useTheme } from "@/hooks/useTheme";

const KIND_ICONS: Record<ConversationKind, LucideIcon> = {
  message: MessageSquare,
  call: Phone,
  agentRun: Bot,
  pullRequest: GitPullRequest,
  decision: Gavel,
  writeUp: FileText,
  video: Video,
  screenshots: Images,
};

const GLYPH_SIZE = 14;

export interface StatusGlyphProps {
  phase: ConversationPhase;
  icon?: string | null;
  size?: number;
}

export const StatusGlyph = ({ phase, icon = null, size = GLYPH_SIZE }: StatusGlyphProps) => {
  const scheme = useResolvedScheme();
  const theme = useTheme();

  return (
    <Icon
      icon={statusIconOf({ phase, icon })}
      size={size}
      color={phaseToneColor({ phase, scheme, mutedForeground: theme.mutedForeground })}
    />
  );
};

export interface KindGlyphProps {
  kind: ConversationKind;
}

export const KindGlyph = ({ kind }: KindGlyphProps) => {
  const agentNoun = useAgentNoun();

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={m.circle_chat_kind({ kind, agent: agentNoun.title })}
    >
      <Icon icon={KIND_ICONS[kind]} size={GLYPH_SIZE} tone="secondary" />
    </View>
  );
};

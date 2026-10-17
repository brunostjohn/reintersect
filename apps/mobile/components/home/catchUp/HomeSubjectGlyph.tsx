import type { HomeLine } from "./types";
import { Bot, CircleHelp } from "lucide-react-native";
import { SUBJECT_ICONS } from "@/components/activity/activityReasons";
import { AgentKindIcon } from "@/components/agents/AgentKindChip";
import { PHASE_ICONS, phaseToneColor } from "@/components/chat/rows/statusVisuals";
import { Icon } from "@/components/native/Icon";
import { useResolvedScheme, useTheme } from "@/hooks/useTheme";

const GLYPH_SIZE = 14;

const PhaseIcon = ({ phase }: { phase: NonNullable<HomeLine["phase"]> }) => {
  const scheme = useResolvedScheme();
  const theme = useTheme();

  return (
    <Icon
      icon={PHASE_ICONS[phase]}
      size={GLYPH_SIZE}
      color={phaseToneColor({ phase, scheme, mutedForeground: theme.mutedForeground })}
    />
  );
};

export interface HomeSubjectGlyphProps {
  line: Pick<HomeLine, "sure" | "subjectKind" | "phase" | "agentKind">;
}

export const HomeSubjectGlyph = ({ line }: HomeSubjectGlyphProps) => {
  const { sure, subjectKind, phase, agentKind } = line;

  if (!sure) return <Icon icon={CircleHelp} size={GLYPH_SIZE} tone="secondary" />;
  if ((subjectKind === "conversation" || subjectKind === "chatMessage") && phase !== null) {
    return <PhaseIcon phase={phase} />;
  }
  if (subjectKind === "agentChat" && agentKind !== null && agentKind !== "reintersect") {
    return <AgentKindIcon kind={agentKind} size={GLYPH_SIZE} tone="label" />;
  }
  if (subjectKind === "agentChat") return <Icon icon={Bot} size={GLYPH_SIZE} tone="label" />;

  return <Icon icon={SUBJECT_ICONS[subjectKind]} size={GLYPH_SIZE} tone="secondary" />;
};

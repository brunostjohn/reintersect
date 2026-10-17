import type { ConversationPhase } from "@reintersect/effect/schema";
import { phaseToneColor, statusIconOf } from "@/components/chat/rows/statusVisuals";
import { Icon } from "@/components/native/Icon";
import { useResolvedScheme, useTheme } from "@/hooks/useTheme";

export interface CircleStatusGlyphProps {
  phase: ConversationPhase;
  icon: string | null;
  size?: number;
}

export const CircleStatusGlyph = ({ phase, icon, size = 16 }: CircleStatusGlyphProps) => {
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

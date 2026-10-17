import type { ConversationType } from "@reintersect/database/browser";
import type { ActivityReason } from "@reintersect/effect/schema";
import type { ReasonTone } from "./activityReasons";
import type { ActivityEntry, ActivityPersonView } from "./types";
import { Bot } from "lucide-react-native";
import { AvatarWrapper } from "@/components/AvatarWrapper";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { PHASE_ICONS, phaseToneColor } from "@/components/chat/rows/statusVisuals";
import { Icon } from "@/components/native/Icon";
import { useStatusColor } from "@/hooks/useStatusColor";
import { useResolvedScheme, useTheme } from "@/hooks/useTheme";
import { hslWithAlpha } from "@/lib/theme";
import { REASON_GLYPHS, reasonTone, SUBJECT_ICONS } from "./activityReasons";

const ACTIVITY_GLYPH_SIZE = 14;

const SETTLED = { dark: "#34d399", light: "#059669" } as const;

const AGENT_BRANDS = { claudeCode: "claude", codex: "openai" } as const;

const useReasonToneColor = (tone: ReasonTone | undefined) => {
  const scheme = useResolvedScheme();
  const theme = useTheme();
  const warning = useStatusColor("warning");

  if (tone === "waiting") return warning;
  if (tone === "settled") return SETTLED[scheme];
  if (tone === "failed") return theme.destructive;

  return undefined;
};

interface AgentGlyphProps {
  readonly kind: ConversationType | null;
  readonly color: string;
}

const AgentGlyph = ({ kind, color }: AgentGlyphProps) =>
  kind === null || kind === "reintersect" ? (
    <Icon icon={Bot} size={ACTIVITY_GLYPH_SIZE} color={color} />
  ) : (
    <BrandLogo name={AGENT_BRANDS[kind]} size={ACTIVITY_GLYPH_SIZE} color={color} />
  );

export interface ActivitySubjectGlyphEntry extends Pick<ActivityEntry, "subjectKind" | "phase"> {
  readonly reason?: ActivityReason;
  readonly agentKind?: ConversationType | null;
}

export const ActivitySubjectGlyph = ({ entry }: { entry: ActivitySubjectGlyphEntry }) => {
  const scheme = useResolvedScheme();
  const theme = useTheme();
  const tone = useReasonToneColor(reasonTone(entry.reason));
  const phase =
    entry.subjectKind === "conversation" || entry.subjectKind === "chatMessage"
      ? entry.phase
      : null;

  if (phase !== null) {
    return (
      <Icon
        icon={PHASE_ICONS[phase]}
        size={ACTIVITY_GLYPH_SIZE}
        color={tone ?? phaseToneColor({ phase, scheme, mutedForeground: theme.mutedForeground })}
      />
    );
  }

  if (entry.subjectKind === "agentChat") {
    return (
      <AgentGlyph
        kind={entry.agentKind ?? null}
        color={tone ?? hslWithAlpha(theme.foreground, 0.8)}
      />
    );
  }

  return (
    <Icon
      icon={SUBJECT_ICONS[entry.subjectKind]}
      size={ACTIVITY_GLYPH_SIZE}
      color={tone ?? theme.mutedForeground}
    />
  );
};

export interface ActivityFaceProps {
  readonly person: ActivityPersonView;
  readonly className?: string;
}

export const ActivityFace = ({ person, className = "size-3.5" }: ActivityFaceProps) => (
  <AvatarWrapper
    memberId={person.id}
    user={{ name: person.name, image: person.image }}
    className={className}
  />
);

type MarkEntry = Pick<ActivityEntry, "reason" | "actor" | "agentKind">;

export const ActivityReasonMark = ({ entry }: { entry: MarkEntry }) => {
  const theme = useTheme();
  const glyph = REASON_GLYPHS[entry.reason];
  const color = useReasonToneColor(glyph.tone) ?? theme.mutedForeground;

  if (entry.actor !== null) return <ActivityFace person={entry.actor} className="size-4" />;
  if (glyph.icon === Bot) return <AgentGlyph kind={entry.agentKind} color={color} />;

  return <Icon icon={glyph.icon} size={ACTIVITY_GLYPH_SIZE} color={color} />;
};

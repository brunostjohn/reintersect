import type { MemberPresence } from "@reintersect/effect/schema";
import type { PresenceChoice } from "@/lib/presence/types";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { View } from "react-native";
import { PresenceGlyph } from "@/components/presence/PresenceGlyph";
import { usePresence } from "@/lib/presence/context";
import { presenceChoiceLabel } from "@/lib/presence/memberStatus";

const GLYPH_SIZE = 10;

const MEMBER_PRESENCE_GLYPHS = {
  online: "online",
  idle: "idle",
  dnd: "dnd",
  offline: "invisible",
} satisfies Record<MemberPresence, PresenceChoice>;

const presenceLabel = (presence: MemberPresence) =>
  presence === "offline" ? m.member_card_presence_offline() : presenceChoiceLabel(presence);

export interface MemberAvailabilityProps {
  memberId: string;
}

export const MemberAvailability = ({ memberId }: MemberAvailabilityProps) => {
  const { presence } = usePresence(memberId);

  return (
    <View className="min-w-0 flex-row items-center gap-2">
      <View className="size-4 shrink-0 items-center justify-center" importantForAccessibility="no">
        <PresenceGlyph presence={MEMBER_PRESENCE_GLYPHS[presence]} size={GLYPH_SIZE} />
      </View>
      <Text
        className="min-w-0 shrink text-[13px] text-muted-foreground leading-5"
        numberOfLines={1}
      >
        {presenceLabel(presence)}
      </Text>
    </View>
  );
};

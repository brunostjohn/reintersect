import type { ConversationPublicLinkKind } from "./useConversationPublicLinks";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { Globe } from "lucide-react-native";
import { View } from "react-native";
import { Icon } from "@/components/native/Icon";

const GLYPH_SIZE = 12;

const HINTS: Record<ConversationPublicLinkKind, () => string> = {
  post: m.public_links_chip_hint_post,
  outcome: m.public_links_chip_hint_outcome,
};

export interface PublicMarkerProps {
  kind: ConversationPublicLinkKind;
}

export const PublicMarker = ({ kind }: PublicMarkerProps) => (
  <View
    testID="conversationPublicLink"
    accessible
    accessibilityHint={HINTS[kind]()}
    className="h-4 shrink-0 flex-row items-center gap-1 rounded-full border border-border px-1.5"
  >
    <Icon icon={Globe} size={GLYPH_SIZE} tone="secondary" />
    <Text className="font-medium text-[11px] text-muted-foreground leading-[13px]">
      {m.public_links_chip()}
    </Text>
  </View>
);

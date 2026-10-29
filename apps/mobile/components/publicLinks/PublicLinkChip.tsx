import type { PublicLinkEntry, PublicLinkSource } from "@reintersect/effect/publicLinks";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { Globe } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { usePublicLink } from "@/hooks/publicLinks/usePublicLink";
import { haptics } from "@/lib/haptics";
import { usePublicLinkSheet } from "./PublicLinkSheetProvider";

const GLYPH_SIZE = 12;

const CHIP_CLASS = "h-4 flex-row items-center gap-1 rounded-full border border-border px-1.5";

const CHIP_HINTS = {
  post: m.public_links_chip_hint_post,
  decision: m.public_links_chip_hint_decision,
  agentChat: undefined,
  passport: undefined,
  chatMessage: m.public_links_chip_hint_message,
  chatConversation: m.public_links_chip_hint_post,
  story: m.public_links_chip_hint_story,
} satisfies Record<PublicLinkSource["kind"], (() => string) | undefined>;

export interface PublicLinkChipProps {
  source: PublicLinkSource;
  entry: PublicLinkEntry;
}

const ChipContent = () => (
  <>
    <Icon icon={Globe} size={GLYPH_SIZE} tone="secondary" />
    <Text className="font-medium text-[11px] text-muted-foreground leading-[13px]">
      {m.public_links_chip()}
    </Text>
  </>
);

export const PublicLinkChip = ({ source, entry }: PublicLinkChipProps) => {
  const { link, shareable } = usePublicLink(source);
  const sheet = usePublicLinkSheet();

  if (link === undefined) return null;

  if (!shareable) {
    return (
      <View
        testID="publicLinkChip"
        accessible
        accessibilityHint={CHIP_HINTS[source.kind]?.()}
        className={CHIP_CLASS}
      >
        <ChipContent />
      </View>
    );
  }

  return (
    <Pressable
      testID="publicLinkChip"
      accessibilityRole="button"
      accessibilityLabel={m.public_links_chip_manage()}
      hitSlop={8}
      onPress={() => {
        haptics.select();
        sheet.open(source, entry);
      }}
      className={`${CHIP_CLASS} active:bg-muted`}
    >
      <ChipContent />
    </Pressable>
  );
};

import type { PublicLinkListKind } from "@reintersect/effect/publicLinks";
import type { LucideIcon } from "lucide-react-native";
import type { NativeMenuItem } from "@/components/native/types";
import type { PublicLinkListItem, PublicLinksSettingsSurface } from "./types";
import { m } from "@reintersect/copy/messages";
import { Array, Predicate } from "effect";
import { useRouter } from "expo-router";
import {
  BookOpenText,
  BookUser,
  Bot,
  Gavel,
  MessageSquare,
  MessagesSquare,
  Phone,
} from "lucide-react-native";
import { Pressable, View } from "react-native";
import { NativeDropdown } from "@/components/menus/NativeDropdown";
import { Icon } from "@/components/native/Icon";
import { NativeContextMenu } from "@/components/native/NativeContextMenu";
import { CopyFeedbackIcon } from "@/components/publicLinks/CopyFeedbackIcon";
import { ELLIPSIS_GLYPH } from "@/components/publicLinks/morphGlyphs";
import { copyPublicLink, sharePublicLink } from "@/components/publicLinks/publicLinkActions";
import { useCopyFeedback } from "@/components/publicLinks/useCopyFeedback";
import { SettingsItem } from "@/components/settings/SettingsItem";
import { useAgentNoun } from "@/hooks/useAgentNoun";
import { publicLinkTimeLabel } from "./publicLinkTime";

const GLYPH_COLUMN = 32;

const claimMenuTouch = () => undefined;

const KIND_ICONS = {
  post: MessagesSquare,
  decision: Gavel,
  agentChat: Bot,
  passport: BookUser,
  chatMessage: MessageSquare,
  chatConversation: MessagesSquare,
  story: BookOpenText,
  callRecap: Phone,
} satisfies Record<PublicLinkListKind, LucideIcon>;

export interface PublicLinkRowProps {
  item: PublicLinkListItem;
  nowMs: number;
  surface: PublicLinksSettingsSurface;
  showSharer: boolean;
  separator: boolean;
  onStop: (item: PublicLinkListItem) => void;
}

export const PublicLinkRow = ({
  item,
  nowMs,
  surface,
  showSharer,
  separator,
  onStop,
}: PublicLinkRowProps) => {
  const router = useRouter();
  const agentNoun = useAgentNoun();
  const feedback = useCopyFeedback(item.url);

  const kindLabels = {
    post: () => m.public_links_row_kind_post(),
    decision: () => m.public_links_row_kind_decision(),
    agentChat: () => m.public_links_row_kind_chat({ nounTitle: agentNoun.title }),
    passport: () => m.public_links_row_kind_passport(),
    chatMessage: () => m.public_links_row_kind_message(),
    chatConversation: () => m.public_links_row_kind_post(),
    story: () => m.public_links_row_kind_story(),
    callRecap: () => m.public_links_row_kind_recap(),
  } satisfies Record<PublicLinkListKind, () => string>;
  const circleLabel =
    item.circle &&
    Array.join(Array.filter([item.circle.emoji, item.circle.name], Predicate.isNotNull), " ");
  const meta = Array.join(
    Array.filter(
      [
        kindLabels[item.kind](),
        circleLabel,
        showSharer ? (item.sharer?.name ?? null) : null,
        publicLinkTimeLabel(item, nowMs),
      ],
      Predicate.isNotNull,
    ),
    " · ",
  );
  const event = { link_kind: item.kind, target_link_id: item.id, link_surface: surface };
  const { sourceRoute } = item;

  const menuItems: NativeMenuItem[] = [
    {
      inline: true,
      label: "",
      submenu: [
        {
          icon: "copy",
          label: m.common_actions_copy_link(),
          onPress: () => feedback.copy(() => copyPublicLink({ url: item.url, event })),
        },
        {
          icon: "share",
          label: m.common_actions_share(),
          onPress: () => void sharePublicLink({ url: item.url, event }),
        },
      ],
    },
    {
      inline: true,
      label: "",
      submenu: [
        {
          destructive: true,
          icon: "link-2-off",
          label: m.public_links_dialog_stop(),
          onPress: () => onStop(item),
        },
      ],
    },
  ];

  return (
    <NativeContextMenu items={menuItems} title={item.title}>
      <SettingsItem
        testID={`publicLinkRow-${item.id}`}
        size="regular"
        title={item.title}
        subtitle={meta}
        leading={
          <View className="size-8 items-center justify-center rounded-md border border-border">
            <Icon icon={KIND_ICONS[item.kind]} size={16} tone="secondary" />
          </View>
        }
        leadingWidth={GLYPH_COLUMN}
        separator={separator}
        onPress={sourceRoute === null ? undefined : () => router.push(sourceRoute)}
        trailing={
          <NativeDropdown items={menuItems} label={item.title}>
            <Pressable
              testID={`publicLinkRowMenu-${item.id}`}
              accessibilityRole="button"
              accessibilityLabel={m.common_a11y_actions_for({ name: item.title })}
              onPress={claimMenuTouch}
              className="-mr-2 size-11 items-center justify-center"
            >
              <CopyFeedbackIcon copied={feedback.copied} idle={ELLIPSIS_GLYPH} tone="secondary" />
            </Pressable>
          </NativeDropdown>
        }
      />
    </NativeContextMenu>
  );
};

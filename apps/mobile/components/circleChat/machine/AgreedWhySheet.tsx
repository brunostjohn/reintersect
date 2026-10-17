import type { CitedMessage } from "@/components/chat/model/types";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { ArrowUpRight } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { ChatActorAvatar } from "@/components/chat/rows/ChatActorAvatar";
import { GlassSheet } from "@/components/native/GlassSheet";
import { Icon } from "@/components/native/Icon";
import { compactTime } from "@/components/posts/compactTime";

const FACE_SIZE = 16;
const META_CLASS = "font-medium font-sans text-[11px] leading-4";

export interface AgreedWhySheetProps {
  open: boolean;
  cited: CitedMessage;
  onClose: () => void;
  onJump: (messageId: string) => void;
}

export const AgreedWhySheet = ({ open, cited, onClose, onJump }: AgreedWhySheetProps) => (
  <GlassSheet open={open} onClose={onClose} testID="agreedWhySheet">
    <View
      accessibilityLabel={m.circle_chat_machine_agreed_why_label()}
      className="gap-3 px-5 pt-2 pb-6"
    >
      <Text className={`text-muted-foreground ${META_CLASS}`}>
        {m.circle_chat_machine_written()}
      </Text>
      <View className="gap-2">
        <View className="border-border border-l-2 pl-2.5">
          <Text
            numberOfLines={4}
            className="font-sans text-[13px] text-foreground/90 leading-[19px]"
          >
            {cited.snippet}
          </Text>
        </View>
        <View className="min-w-0 flex-row items-center gap-1 pl-3">
          <ChatActorAvatar identity={cited.author.identity} size={FACE_SIZE} />
          <Text numberOfLines={1} className={`ml-0.5 shrink text-foreground/80 ${META_CLASS}`}>
            {cited.author.name}
          </Text>
          <Text className={`text-muted-foreground ${META_CLASS}`}>·</Text>
          <Text className={`shrink-0 text-muted-foreground tabular-nums ${META_CLASS}`}>
            {compactTime(cited.at, Date.now())}
          </Text>
          <Pressable
            accessibilityRole="button"
            hitSlop={8}
            onPress={() => {
              onClose();
              onJump(cited.messageId);
            }}
            className="ml-auto h-6 shrink-0 flex-row items-center gap-0.5 rounded-md px-1.5 active:bg-muted/50"
            testID="agreedWhyJump"
          >
            <Text className={`text-foreground/80 ${META_CLASS}`}>{m.circle_chat_why_jump()}</Text>
            <Icon icon={ArrowUpRight} size={12} tone="label" />
          </Pressable>
        </View>
      </View>
    </View>
  </GlassSheet>
);

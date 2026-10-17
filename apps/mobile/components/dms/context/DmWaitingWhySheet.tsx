import type { CitedMessage, StatusChip } from "@/components/chat/model/types";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { ArrowUpRight } from "lucide-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { ChatActorAvatar } from "@/components/chat/rows/ChatActorAvatar";
import { statusChipLabel } from "@/components/chat/rows/statusChipLabel";
import { statusSetterLabel } from "@/components/circleChat/views/shared/StatusWhySheet";
import { StatusGlyph } from "@/components/circleChat/views/shared/ViewGlyphs";
import { GlassSheet } from "@/components/native/GlassSheet";
import { Icon } from "@/components/native/Icon";
import { compactTime } from "@/components/posts/compactTime";

const FACE_SIZE = 16;
const META_CLASS = "font-medium text-[11px] leading-4";

interface WhyCitedProps {
  readonly cited: CitedMessage;
  readonly now: number;
  readonly onJump: () => void;
}

const WhyCited = ({ cited, now, onJump }: WhyCitedProps) => (
  <View className="min-w-0 gap-2">
    <View className="border-border border-l-2 pl-2.5">
      <Text numberOfLines={4} className="text-[13px] text-foreground/90 leading-[19px]">
        {cited.snippet}
      </Text>
    </View>
    <View className="min-w-0 flex-row items-center gap-1 pl-3">
      <ChatActorAvatar identity={cited.author.identity} size={FACE_SIZE} />
      <Text numberOfLines={1} className={`ml-0.5 shrink text-foreground/80 ${META_CLASS}`}>
        {cited.author.name}
      </Text>
      <Text
        importantForAccessibility="no"
        accessibilityElementsHidden
        className={`text-muted-foreground ${META_CLASS}`}
      >
        ·
      </Text>
      <Text className={`shrink-0 text-muted-foreground tabular-nums ${META_CLASS}`}>
        {compactTime(cited.at, now)}
      </Text>
      <Pressable
        accessibilityRole="button"
        hitSlop={8}
        onPress={onJump}
        className="ml-auto h-6 shrink-0 flex-row items-center gap-0.5 rounded-md px-1.5 active:bg-muted/50"
        testID="dmWaitingWhyJump"
      >
        <Text className={`text-foreground/80 ${META_CLASS}`}>{m.circle_chat_why_jump()}</Text>
        <Icon icon={ArrowUpRight} size={12} tone="label" />
      </Pressable>
    </View>
  </View>
);

interface WhyBodyProps {
  readonly status: StatusChip;
  readonly onJump: (messageId: string) => void;
}

const WhyBody = ({ status, onJump }: WhyBodyProps) => {
  const now = Date.now();
  const cited = status.why;

  return (
    <View accessibilityLabel={m.circle_chat_status_why_label()} className="gap-3 px-5 pt-2 pb-6">
      <View className="min-w-0 flex-row items-start justify-between gap-x-3">
        <View className="min-w-0 shrink flex-row items-start gap-1.5">
          <View className="mt-[3px]">
            <StatusGlyph phase={status.phase} icon={status.icon} />
          </View>
          <Text className="shrink font-medium text-[13px] text-foreground leading-5">
            {statusChipLabel(status)}
          </Text>
        </View>
        <View className="mt-0.5 max-w-[60%] shrink-0 flex-row items-center gap-1">
          <Text numberOfLines={1} className={`shrink text-muted-foreground ${META_CLASS}`}>
            {statusSetterLabel(status.setBy)}
          </Text>
          <Text
            importantForAccessibility="no"
            accessibilityElementsHidden
            className={`text-muted-foreground ${META_CLASS}`}
          >
            ·
          </Text>
          <Text className={`text-muted-foreground tabular-nums ${META_CLASS}`}>
            {compactTime(status.changedAt, now)}
          </Text>
        </View>
      </View>
      {cited === null ? null : (
        <WhyCited cited={cited} now={now} onJump={() => onJump(cited.messageId)} />
      )}
    </View>
  );
};

export interface DmWaitingWhySheetProps {
  readonly status: StatusChip | null;
  readonly onClose: () => void;
  readonly onJump: (messageId: string) => void;
}

export const DmWaitingWhySheet = ({ status, onClose, onJump }: DmWaitingWhySheetProps) => {
  const [shown, setShown] = useState(status);

  if (status !== null && status !== shown) setShown(status);

  return (
    <GlassSheet open={status !== null} onClose={onClose} testID="dmWaitingWhySheet">
      {shown === null ? null : (
        <WhyBody
          status={shown}
          onJump={(messageId) => {
            onClose();
            onJump(messageId);
          }}
        />
      )}
    </GlassSheet>
  );
};

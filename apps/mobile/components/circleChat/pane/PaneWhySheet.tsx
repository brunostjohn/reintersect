import type { CitedMessage, StatusChip } from "@/components/chat/model/types";
import type { PaneWhy } from "./paneContext";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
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

const LONG_STATUS_LABEL = 32;
const CITED_AVATAR_SIZE = 16;
const META_CLASS = "font-medium text-[11px] text-muted-foreground leading-4";

interface CitedQuoteProps {
  cited: CitedMessage;
  now: number;
  onJump: (messageId: string) => void;
}

const CitedQuote = ({ cited, now, onJump }: CitedQuoteProps) => (
  <View className="min-w-0 gap-2">
    <View className="border-border border-l-2 pl-2.5">
      <Text numberOfLines={4} className="text-[13px] text-foreground/90 leading-[19px]">
        {cited.snippet}
      </Text>
    </View>
    <View className="min-w-0 flex-row items-center gap-1 pl-3">
      <ChatActorAvatar identity={cited.author.identity} size={CITED_AVATAR_SIZE} />
      <Text numberOfLines={1} className={cn(META_CLASS, "ml-0.5 shrink text-foreground/80")}>
        {cited.author.name}
      </Text>
      <Text importantForAccessibility="no" accessibilityElementsHidden className={META_CLASS}>
        ·
      </Text>
      <Text className={cn(META_CLASS, "tabular-nums")}>{compactTime(cited.at, now)}</Text>
      <Pressable
        accessibilityRole="button"
        hitSlop={8}
        onPress={() => onJump(cited.messageId)}
        className="-my-1 ml-auto h-6 shrink-0 flex-row items-center gap-0.5 rounded-md px-1.5 active:bg-muted"
        testID="paneWhyJump"
      >
        <Text className={cn(META_CLASS, "text-foreground/80")}>{m.circle_chat_why_jump()}</Text>
        <Icon icon={ArrowUpRight} size={12} tone="secondary" />
      </Pressable>
    </View>
  </View>
);

interface StatusSummaryProps {
  status: StatusChip;
  now: number;
}

const StatusSummary = ({ status, now }: StatusSummaryProps) => {
  const label = statusChipLabel(status);
  const metaBelow = label.length > LONG_STATUS_LABEL;

  return (
    <View className={cn("min-w-0 gap-x-3 gap-y-1", metaBelow ? "" : "flex-row justify-between")}>
      <View className="min-w-0 shrink flex-row items-start gap-1.5">
        <View className="mt-[3px]">
          <StatusGlyph phase={status.phase} icon={status.icon} />
        </View>
        <Text className="shrink font-medium text-[13px] text-foreground leading-5">{label}</Text>
      </View>
      <View
        className={cn(
          "min-w-0 flex-row items-center gap-1",
          metaBelow ? "pl-5" : "mt-0.5 max-w-[60%] shrink-0",
        )}
      >
        <Text numberOfLines={1} className={cn(META_CLASS, "shrink")}>
          {statusSetterLabel(status.setBy)}
        </Text>
        <Text importantForAccessibility="no" accessibilityElementsHidden className={META_CLASS}>
          ·
        </Text>
        <Text className={cn(META_CLASS, "tabular-nums")}>{compactTime(status.changedAt, now)}</Text>
      </View>
    </View>
  );
};

export interface PaneWhySheetProps {
  why: PaneWhy | null;
  onClose: () => void;
  onJump: (messageId: string) => void;
}

export const PaneWhySheet = ({ why, onClose, onJump }: PaneWhySheetProps) => {
  const [shown, setShown] = useState(why);
  const now = Date.now();

  if (why !== null && why !== shown) setShown(why);

  const jump = (messageId: string) => {
    onClose();
    onJump(messageId);
  };

  return (
    <GlassSheet open={why !== null} onClose={onClose} testID="paneWhySheet">
      {shown === null ? null : (
        <View aria-label={shown.label} className="gap-3 px-5 pt-2 pb-6">
          {shown.status === null ? (
            <Text className={META_CLASS}>{m.circle_chat_machine_written()}</Text>
          ) : (
            <StatusSummary status={shown.status} now={now} />
          )}
          {shown.cited === null ? null : <CitedQuote cited={shown.cited} now={now} onJump={jump} />}
        </View>
      )}
    </GlassSheet>
  );
};

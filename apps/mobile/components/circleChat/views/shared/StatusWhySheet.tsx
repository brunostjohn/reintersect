import type { CitedMessage, StatusChip, StatusSetter } from "@/components/chat/model/types";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { useState } from "react";
import { View } from "react-native";
import { ChatActorAvatar } from "@/components/chat/rows/ChatActorAvatar";
import { statusChipLabel } from "@/components/chat/rows/statusChipLabel";
import { GlassSheet } from "@/components/native/GlassSheet";
import { compactTime } from "@/components/posts/compactTime";
import { StatusGlyph } from "./ViewGlyphs";

const LONG_STATUS_LABEL = 32;
const CITED_AVATAR_SIZE = 16;
const META_CLASS = "font-medium text-[11px] text-muted-foreground leading-4";

export const statusSetterLabel = (setter: StatusSetter) => {
  if (setter.kind === "machine") return m.circle_chat_status_set_by_reintersect();
  if (setter.author === null) return m.circle_chat_status_set_by_person();
  if (setter.author.isViewer) return m.circle_chat_status_set_by_you();

  return m.circle_chat_status_set_by({ name: setter.author.shortName });
};

interface WhyCardProps {
  status: StatusChip;
  now: number;
}

interface CitedQuoteProps {
  cited: CitedMessage;
  now: number;
}

const CitedQuote = ({ cited, now }: CitedQuoteProps) => (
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
    </View>
  </View>
);

const WhyCard = ({ status, now }: WhyCardProps) => {
  const label = statusChipLabel(status);
  const metaBelow = label.length > LONG_STATUS_LABEL;

  return (
    <View className="gap-3 p-3" testID="statusWhy">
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
          <Text className={cn(META_CLASS, "tabular-nums")}>
            {compactTime(status.changedAt, now)}
          </Text>
        </View>
      </View>
      {status.why === null ? null : <CitedQuote cited={status.why} now={now} />}
    </View>
  );
};

export interface StatusWhySheetProps {
  status: StatusChip | null;
  onClose: () => void;
}

export const StatusWhySheet = ({ status, onClose }: StatusWhySheetProps) => {
  const [shown, setShown] = useState(status);

  if (status !== null && status !== shown) setShown(status);

  return (
    <GlassSheet open={status !== null} onClose={onClose} testID="statusWhySheet">
      <View aria-label={m.circle_chat_status_why_label()} className="px-2 pt-2 pb-6">
        {shown === null ? null : <WhyCard status={shown} now={Date.now()} />}
      </View>
    </GlassSheet>
  );
};

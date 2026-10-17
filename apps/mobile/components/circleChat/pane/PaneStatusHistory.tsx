import type { StatusHistoryItem } from "@/components/chat/model/cardTypes";
import type { StatusSetter } from "@/components/chat/model/types";
import type { PaneAgreement } from "./paneRows";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { History } from "lucide-react-native";
import { useCallback, useMemo, useState } from "react";
import { Pressable, View } from "react-native";
import { ChatActorAvatar } from "@/components/chat/rows/ChatActorAvatar";
import { statusChipLabel } from "@/components/chat/rows/statusChipLabel";
import { statusSetterLabel } from "@/components/circleChat/views/shared/StatusWhySheet";
import { StatusGlyph } from "@/components/circleChat/views/shared/ViewGlyphs";
import { FitSheetList } from "@/components/lists/FitSheetList";
import { GlassSheet } from "@/components/native/GlassSheet";
import { Icon } from "@/components/native/Icon";
import { compactTime } from "@/components/posts/compactTime";
import { ReintersectMarkAvatar } from "@/components/ReintersectMarkAvatar";
import { haptics } from "@/lib/haptics";
import { agreedStatementFor, renewsAgreement } from "./paneRows";

const SETTER_AVATAR_SIZE = 16;
const META_CLASS = "text-[11px] text-muted-foreground leading-4";
const TITLE_HEIGHT = 30;
const ENTRY_HEIGHT = 54;
const LIST_PADDING = { paddingBottom: 24, paddingHorizontal: 12, paddingTop: 4 } as const;

const statusCause = (setter: StatusSetter) =>
  setter.kind === "machine" && setter.cause !== null
    ? m.circle_chat_status_cause({ cause: setter.cause })
    : null;

const SetterFace = ({ setter }: { setter: StatusSetter }) => {
  if (setter.kind === "machine") return <ReintersectMarkAvatar size={SETTER_AVATAR_SIZE} />;
  if (setter.author === null) return null;

  return <ChatActorAvatar identity={setter.author.identity} size={SETTER_AVATAR_SIZE} />;
};

interface HistoryEntryProps {
  item: StatusHistoryItem;
  agreement: PaneAgreement | null;
  now: number;
}

const HistoryEntry = ({ item, agreement, now }: HistoryEntryProps) => {
  const renewed = renewsAgreement(item);
  const statement = renewed ? agreedStatementFor(item, agreement) : null;
  const { setBy, why } = item.status;
  const cause = statusCause(setBy);
  const label = renewed ? m.circle_chat_pane_status_new_agreement() : statusChipLabel(item.status);
  const detail = statement ?? why?.snippet ?? null;

  return (
    <View className="min-w-0 gap-0.5">
      <View className="min-w-0 flex-row items-center gap-2">
        <StatusGlyph phase={item.status.phase} />
        <Text
          numberOfLines={1}
          className="min-w-0 shrink font-medium text-[13px] text-foreground leading-5"
        >
          {label}
        </Text>
        <Text className={cn(META_CLASS, "ml-auto shrink-0 tabular-nums")}>
          {compactTime(item.status.changedAt, now)}
        </Text>
      </View>
      <View className="min-w-0 flex-row items-center gap-1 pl-[22px]">
        <SetterFace setter={setBy} />
        {cause === null ? (
          <Text numberOfLines={1} className={cn(META_CLASS, "shrink-0")}>
            {statusSetterLabel(setBy)}
          </Text>
        ) : (
          <>
            <Text className={cn(META_CLASS, "shrink-0")}>{m.common_labels_reintersect()}</Text>
            <Text className={META_CLASS}>·</Text>
            <Text numberOfLines={1} className={cn(META_CLASS, "min-w-0 shrink")}>
              {cause}
            </Text>
          </>
        )}
        {detail === null ? null : (
          <>
            <Text className={META_CLASS}>·</Text>
            <Text numberOfLines={1} className={cn(META_CLASS, "min-w-0 shrink")}>
              {detail}
            </Text>
          </>
        )}
      </View>
    </View>
  );
};

export interface PaneStatusHistoryProps {
  history: ReadonlyArray<StatusHistoryItem>;
  agreement: PaneAgreement | null;
  onJump: (messageId: string) => void;
}

export const PaneStatusHistory = ({ history, agreement, onJump }: PaneStatusHistoryProps) => {
  const [open, setOpen] = useState(false);
  const [now, setNow] = useState(Date.now);
  const jump = useCallback(
    (messageId: string) => {
      setOpen(false);
      onJump(messageId);
    },
    [onJump],
  );
  const rowData = useMemo(() => ({ agreement, now, jump }), [agreement, now, jump]);

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={m.circle_chat_pane_history_open()}
        hitSlop={6}
        onPress={() => {
          haptics.tap();
          setNow(Date.now());
          setOpen(true);
        }}
        className="size-7 shrink-0 items-center justify-center rounded-full active:bg-muted"
        testID="paneStatusHistory"
      >
        <Icon icon={History} size={14} tone="secondary" />
      </Pressable>
      <GlassSheet open={open} onClose={() => setOpen(false)} testID="paneStatusHistorySheet">
        <FitSheetList
          accessibilityLabel={m.circle_chat_pane_history_label()}
          data={history}
          estimate={
            LIST_PADDING.paddingTop +
            TITLE_HEIGHT +
            history.length * ENTRY_HEIGHT +
            LIST_PADDING.paddingBottom
          }
          estimatedItemSize={ENTRY_HEIGHT}
          extraData={rowData}
          keyExtractor={(item) => item.id}
          getItemType={(item) => (item.status.why === null ? "plain" : "link")}
          contentContainerStyle={LIST_PADDING}
          ListHeaderComponent={
            <Text accessibilityRole="header" className="px-2 pb-2 font-semibold text-headline">
              {m.circle_chat_pane_history_label()}
            </Text>
          }
          renderItem={({ item }) => {
            const { why } = item.status;

            return why === null ? (
              <View className="px-2 py-2">
                <HistoryEntry item={item} agreement={agreement} now={now} />
              </View>
            ) : (
              <Pressable
                accessibilityRole="button"
                accessibilityHint={m.circle_chat_why_jump()}
                onPress={() => jump(why.messageId)}
                className="rounded-lg px-2 py-2 active:bg-muted"
              >
                <HistoryEntry item={item} agreement={agreement} now={now} />
              </Pressable>
            );
          }}
        />
      </GlassSheet>
    </>
  );
};

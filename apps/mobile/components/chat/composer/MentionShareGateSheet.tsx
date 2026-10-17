import type { GatedConversation, ShareGateCircle } from "./shareGate";
import type { MentionShareGate } from "./useMentionShareGate";
import { LegendList } from "@legendapp/list/react-native";
import { m } from "@reintersect/copy/messages";
import { Button, Text } from "@reintersect/ui-react-native";
import { Bot, EyeOff } from "lucide-react-native";
import { View } from "react-native";
import { useFitListHeight } from "@/components/lists/useFitListHeight";
import { GlassSheet } from "@/components/native/GlassSheet";
import { Icon } from "@/components/native/Icon";
import { useTheme } from "@/hooks/useTheme";
import { everyoneLockedOut } from "./shareGate";

const LIST_MAX_HEIGHT = 320;

const ROW_BASE_HEIGHT = 64;

const ROW_LINE_HEIGHT = 28;

const ROW_GAP = 6;

const ROW_SPACING = { gap: ROW_GAP } as const;

const rowEstimate = ({ missingCircles, canShare }: GatedConversation) =>
  ROW_BASE_HEIGHT + (missingCircles.length + (canShare ? 0 : 1)) * ROW_LINE_HEIGHT;

const CircleRecipient = ({ circle }: { circle: ShareGateCircle }) => (
  <View className="min-w-0 flex-row items-center gap-3">
    <Text className="flex-1 text-muted-foreground text-xs leading-relaxed">
      {m.sidebar_chrome_share_gate_circles_needing_access()}
    </Text>
    <View className="min-w-0 flex-1 flex-row items-center gap-1.5">
      <Text className="text-sm leading-none">{circle.emoji ?? "#"}</Text>
      <Text className="min-w-0 shrink text-foreground text-xs leading-relaxed">{circle.name}</Text>
    </View>
  </View>
);

const GatedRow = ({ conversation }: { conversation: GatedConversation }) => {
  const theme = useTheme();

  return (
    <View className="gap-3 rounded-lg border border-border/70 bg-muted/40 p-3">
      <View className="min-w-0 flex-row items-center gap-2.5">
        <View className="size-7 items-center justify-center rounded-md bg-brand-500/15">
          <Icon icon={conversation.canShare ? Bot : EyeOff} size={14} color={theme.brand} />
        </View>
        <Text className="min-w-0 flex-1 font-medium text-sm leading-7" numberOfLines={1}>
          {conversation.title}
        </Text>
      </View>
      <View className="gap-2">
        {conversation.missingCircles.map((circle) => (
          <CircleRecipient key={circle.id} circle={circle} />
        ))}
        {conversation.canShare ? null : (
          <Text className="text-muted-foreground text-xs leading-relaxed">
            {m.sidebar_chrome_share_gate_cannot_share()}
          </Text>
        )}
      </View>
    </View>
  );
};

const GatedList = ({ conversations }: { conversations: ReadonlyArray<GatedConversation> }) => {
  const list = useFitListHeight({
    estimate: conversations.reduce(
      (total, conversation) => total + rowEstimate(conversation) + ROW_GAP,
      0,
    ),
    reserved: 0,
  });

  return (
    <View style={{ height: Math.min(list.height, LIST_MAX_HEIGHT) }}>
      <LegendList
        data={conversations}
        keyExtractor={(conversation) => conversation.id}
        estimatedItemSize={ROW_BASE_HEIGHT}
        getEstimatedItemSize={rowEstimate}
        recycleItems
        columnWrapperStyle={ROW_SPACING}
        onContentSizeChange={list.onContentSizeChange}
        renderItem={({ item }) => <GatedRow conversation={item} />}
      />
    </View>
  );
};

export interface MentionShareGateSheetProps {
  readonly gate: MentionShareGate;
}

export const MentionShareGateSheet = ({ gate }: MentionShareGateSheetProps) => {
  const count = gate.conversations.length;
  const addsCircleAccess = gate.conversations.some(
    ({ missingCircles }) => missingCircles.length > 0,
  );

  return (
    <GlassSheet open={gate.open} onClose={gate.cancel} testID="mentionShareGate">
      <View className="gap-4 px-5 pb-5">
        <View className="gap-1.5">
          <Text accessibilityRole="header" className="font-semibold text-base">
            {m.sidebar_chrome_share_gate_headline({ count })}
          </Text>
          <Text className="text-muted-foreground text-sm">
            {m.sidebar_chrome_share_gate_description()}
          </Text>
        </View>
        <GatedList conversations={gate.conversations} />
        {addsCircleAccess ? (
          <Text className="text-muted-foreground text-sm leading-relaxed">
            {m.sidebar_chrome_share_gate_circle_warning()}
          </Text>
        ) : null}
        {gate.failed ? (
          <Text accessibilityRole="alert" className="text-destructive text-sm">
            {m.sidebar_chrome_share_gate_failed()}
          </Text>
        ) : null}
        <View className="gap-2">
          {gate.canShare ? (
            <Button
              testID="mentionShareGateShare"
              variant="brand"
              disabled={gate.sharing}
              onPress={gate.shareAndContinue}
            >
              <Text>
                {gate.sharing
                  ? m.common_status_sharing()
                  : m.sidebar_chrome_share_gate_share_and_post()}
              </Text>
            </Button>
          ) : null}
          <Button
            testID="mentionShareGateSkip"
            variant="ghost"
            disabled={gate.sharing}
            onPress={gate.continueWithoutSharing}
          >
            <Text>
              {everyoneLockedOut(gate.conversations)
                ? m.sidebar_chrome_share_gate_post_anyway()
                : m.sidebar_chrome_share_gate_post_without_sharing()}
            </Text>
          </Button>
        </View>
      </View>
    </GlassSheet>
  );
};

import type { DmCallPartner } from "@/components/calls/dm/types";
import type { IncomingCallPhase } from "./types";
import { m } from "@reintersect/copy/messages";
import { Button, Text } from "@reintersect/ui-react-native";
import { Phone, PhoneOff, X } from "lucide-react-native";
import { ActivityIndicator, View } from "react-native";
import { AvatarWrapper } from "@/components/AvatarWrapper";
import { PulsingText } from "@/components/calls/dm/PulsingText";
import { GlassSheet } from "@/components/native/GlassSheet";
import { Icon } from "@/components/native/Icon";

const WHITE = "#FFFFFF";

interface IncomingCallActionsProps {
  caller: DmCallPartner;
  joining: boolean;
  onJoin: () => void;
  onDecline: () => void;
}

const IncomingCallActions = ({ caller, joining, onJoin, onDecline }: IncomingCallActionsProps) => (
  <View className="flex-row gap-3">
    <Button
      testID="incomingCallDecline"
      variant="destructive"
      className="h-12 min-h-12 flex-1"
      accessibilityLabel={m.calls_dm_ring_decline_label({ name: caller.name })}
      disabled={joining}
      onPress={onDecline}
    >
      <Icon icon={PhoneOff} size={20} color={WHITE} />
      <Text className="font-medium text-sm">{m.calls_dm_ring_decline()}</Text>
    </Button>
    <Button
      testID="incomingCallJoin"
      variant="brand"
      className="h-12 min-h-12 flex-1"
      accessibilityLabel={m.calls_dm_ring_join_label({ name: caller.name })}
      accessibilityState={{ busy: joining, disabled: joining }}
      disabled={joining}
      onPress={onJoin}
    >
      {joining ? (
        <ActivityIndicator size="small" color={WHITE} />
      ) : (
        <Icon icon={Phone} size={20} color={WHITE} />
      )}
      <Text className="font-medium text-sm">
        {joining ? m.calls_joining() : m.calls_dm_ring_join()}
      </Text>
    </Button>
  </View>
);

export interface IncomingCallSheetProps {
  open: boolean;
  caller: DmCallPartner;
  phase: IncomingCallPhase;
  onJoin: () => void;
  onDecline: () => void;
  onCallBack: () => void;
  onDismiss: () => void;
  onClosed: () => void;
}

export const IncomingCallSheet = ({
  open,
  caller,
  phase,
  onJoin,
  onDecline,
  onCallBack,
  onDismiss,
  onClosed,
}: IncomingCallSheetProps) => {
  const missed = phase === "missed";

  return (
    <GlassSheet open={open} onClose={onDismiss} onDismiss={onClosed} testID="incomingCallSheet">
      <View
        accessibilityLabel={m.calls_dm_ring_sheet_label({ name: caller.name })}
        className="gap-3 px-4 pb-6"
      >
        <View className="flex-row items-center gap-3">
          <AvatarWrapper memberId={caller.memberId} user={caller.user} className="size-12" />

          <View className="min-w-0 flex-1 gap-0.5">
            <Text numberOfLines={1} className="font-semibold text-sm leading-5">
              {caller.name}
            </Text>
            {missed ? (
              <Text className="text-muted-foreground text-xs leading-4">
                {m.calls_dm_ring_missed()}
              </Text>
            ) : (
              <PulsingText className="text-muted-foreground text-xs leading-4">
                {m.calls_dm_ring_incoming()}
              </PulsingText>
            )}
          </View>

          {missed ? (
            <Button
              variant="ghost"
              size="icon"
              className="size-8"
              accessibilityLabel={m.common_actions_dismiss()}
              hitSlop={8}
              onPress={onDismiss}
            >
              <Icon icon={X} size={16} />
            </Button>
          ) : null}
        </View>

        {missed ? (
          <Button
            testID="incomingCallBack"
            variant="outline"
            className="h-12 min-h-12 bg-transparent"
            onPress={onCallBack}
          >
            <Icon icon={Phone} size={16} tone="label" />
            <Text className="font-medium text-sm">{m.calls_dm_ring_call_back()}</Text>
          </Button>
        ) : (
          <IncomingCallActions
            caller={caller}
            joining={phase === "joining"}
            onJoin={onJoin}
            onDecline={onDecline}
          />
        )}
      </View>
    </GlassSheet>
  );
};

import { m } from "@reintersect/copy/messages";
import { Stack } from "expo-router";
import { useTheme } from "@/hooks/useTheme";
import { useMyMemberId } from "@/lib/member";
import { NATIVE_ICONS } from "@/lib/nativeIcons.generated";
import { useDmCallActions } from "./useDmCallActions";
import { useDmCallsEnabled } from "./useDmCallsEnabled";

export interface DmCallButtonOptions {
  readonly partnerId: string;
  readonly partnerName: string;
}

export const useDmCallButton = ({ partnerId, partnerName }: DmCallButtonOptions) => {
  const theme = useTheme();
  const memberId = useMyMemberId();
  const enabled = useDmCallsEnabled();
  const actions = useDmCallActions(partnerId);
  const live = actions.open !== null;

  return {
    visible: enabled && partnerId !== memberId,
    live,
    accessibilityLabel: live
      ? m.calls_dm_join_call_label({ name: partnerName })
      : m.calls_dm_call_label({ name: partnerName }),
    tintColor: live ? theme.brand : undefined,
    disabled: actions.starting,
    onPress: actions.start,
  };
};

export type DmCallButtonModel = ReturnType<typeof useDmCallButton>;

export const dmCallToolbarButton = (button: DmCallButtonModel) =>
  button.live ? (
    <Stack.Toolbar.Button
      key="dmCall"
      hidden={!button.visible}
      accessibilityLabel={button.accessibilityLabel}
      tintColor={button.tintColor}
      onPress={button.onPress}
    >
      {m.calls_dm_join_call()}
    </Stack.Toolbar.Button>
  ) : (
    <Stack.Toolbar.Button
      key="dmCall"
      hidden={!button.visible}
      icon={NATIVE_ICONS.phone}
      iconRenderingMode="template"
      accessibilityLabel={button.accessibilityLabel}
      disabled={button.disabled}
      onPress={button.onPress}
    />
  );

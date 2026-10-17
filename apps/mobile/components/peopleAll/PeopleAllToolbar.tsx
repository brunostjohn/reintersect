import { m } from "@reintersect/copy/messages";
import { Stack } from "expo-router";
import { NATIVE_ICONS } from "@/lib/nativeIcons.generated";

export interface PeopleAllToolbarProps {
  selecting: boolean;
  showSelect: boolean;
  showInvite: boolean;
  onToggleSelecting: () => void;
  onInvite: () => void;
}

export const PeopleAllToolbar = ({
  selecting,
  showSelect,
  showInvite,
  onToggleSelecting,
  onInvite,
}: PeopleAllToolbarProps) => (
  <Stack.Toolbar placement="right">
    <Stack.Toolbar.Button
      hidden={!showSelect}
      selected={selecting}
      icon={NATIVE_ICONS[selecting ? "check" : "list-checks"]}
      iconRenderingMode="template"
      accessibilityLabel={selecting ? m.common_actions_done() : m.people_all_select()}
      onPress={onToggleSelecting}
    />
    <Stack.Toolbar.Button
      hidden={!showInvite}
      icon={NATIVE_ICONS["user-plus"]}
      iconRenderingMode="template"
      accessibilityLabel={m.people_all_invite()}
      onPress={onInvite}
    />
  </Stack.Toolbar>
);

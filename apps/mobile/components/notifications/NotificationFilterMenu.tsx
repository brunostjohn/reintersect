import type { NotificationCounts, NotificationFilter } from "@/components/notifications/types";
import { m } from "@reintersect/copy/messages";
import { Stack } from "expo-router";
import { NATIVE_ICONS } from "@/lib/nativeIcons.generated";

const COUNT_CAP = 99;

const countSubtitle = (count: number) => {
  if (count === 0) return undefined;
  return count > COUNT_CAP ? `${COUNT_CAP}+` : `${count}`;
};

export interface NotificationFilterMenuProps {
  filter: NotificationFilter;
  counts: NotificationCounts;
  onSelect: (filter: NotificationFilter) => void;
}

export const NotificationFilterMenu = ({
  filter,
  counts,
  onSelect,
}: NotificationFilterMenuProps) => (
  <Stack.Toolbar placement="right">
    <Stack.Toolbar.Menu
      icon={NATIVE_ICONS["list-filter"]}
      iconRenderingMode="template"
      accessibilityLabel={m.mobile_notifications_filter()}
    >
      <Stack.Toolbar.MenuAction
        icon={NATIVE_ICONS.inbox}
        iconRenderingMode="template"
        isOn={filter === "none"}
        onPress={() => onSelect("none")}
      >
        {m.common_labels_all()}
      </Stack.Toolbar.MenuAction>
      <Stack.Toolbar.MenuAction
        icon={NATIVE_ICONS["bell-dot"]}
        iconRenderingMode="template"
        isOn={filter === "unread"}
        subtitle={countSubtitle(counts.unread)}
        onPress={() => onSelect("unread")}
      >
        {m.notifications_filter_unread()}
      </Stack.Toolbar.MenuAction>
      <Stack.Toolbar.MenuAction
        icon={NATIVE_ICONS["archive-restore"]}
        iconRenderingMode="template"
        isOn={filter === "archived"}
        subtitle={countSubtitle(counts.archived)}
        onPress={() => onSelect("archived")}
      >
        {m.notifications_filter_archived()}
      </Stack.Toolbar.MenuAction>
    </Stack.Toolbar.Menu>
  </Stack.Toolbar>
);

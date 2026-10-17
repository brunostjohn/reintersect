import type { NotificationVisual } from "@/components/notifications/notificationVisual";
import type {
  InboxRowTime,
  Notification,
  NotificationActions,
} from "@/components/notifications/types";
import { m } from "@reintersect/copy/messages";
import { NOTIFICATION_RELEVANCE_THRESHOLD } from "@reintersect/effect/schema";
import { cn, Text } from "@reintersect/ui-react-native";
import { Array, Predicate } from "effect";
import { Briefcase } from "lucide-react-native";
import { useRef, useState } from "react";
import { Pressable, View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { NativeContextMenu } from "@/components/native/NativeContextMenu";
import { inboxRowTime } from "@/components/notifications/inboxTime";
import { NotificationAvatar } from "@/components/notifications/NotificationAvatar";
import { NotificationSwipeable } from "@/components/notifications/NotificationSwipeable";
import {
  notificationMenuItems,
  notificationSwipeActions,
} from "@/components/notifications/notificationActions";
import { getNotificationVisual } from "@/components/notifications/notificationVisual";

const GAP = 12;
const READ_OPACITY = 0.5;
const NO_BREAK_SPACE = "\u00A0";

const touchesWork = ({ relevance }: Notification) =>
  relevance !== null && relevance >= NOTIFICATION_RELEVANCE_THRESHOLD;

const presentText = (value: string | null) =>
  value === null || value.trim().length === 0 ? undefined : value.trim();

const spacedCircle = (subject: string, circle: NotificationVisual["circle"]) =>
  circle === undefined
    ? subject
    : subject.replace(
        `${circle.circleEmoji}${circle.circleName}`,
        `${circle.circleEmoji}${NO_BREAK_SPACE}${circle.circleName}`,
      );

const rowText = (notification: Notification, visual: NotificationVisual) => {
  const subject = presentText(notification.subject);
  const body = presentText(
    visual.multiLineBody ? notification.body : notification.body.replace(/\s+/g, " "),
  );

  return subject === undefined
    ? { preview: undefined, title: body ?? "" }
    : { preview: body, title: spacedCircle(subject, visual.circle) };
};

interface AccessibilityLabelOptions {
  notification: Notification;
  text: ReturnType<typeof rowText>;
  time: InboxRowTime;
}

const accessibilityLabelFor = ({ notification, text, time }: AccessibilityLabelOptions) =>
  Array.filter(
    [
      notification.isRead ? undefined : m.mobile_notifications_unread_a11y(),
      touchesWork(notification) ? m.notifications_item_touches_your_work() : undefined,
      text.title,
      text.preview,
      time.spoken,
    ],
    Predicate.isNotUndefined,
  ).join(", ");

const TouchesWork = () => (
  <View testID="notificationTouchesWork" className="mb-1 flex-row items-center gap-1.5">
    <Icon icon={Briefcase} size={13} tone="secondary" />
    <Text className="font-semibold text-[11px] text-muted-foreground uppercase tracking-wide">
      {m.notifications_item_touches_your_work()}
    </Text>
  </View>
);

export interface NotificationItemProps {
  notification: Notification;
  actions: NotificationActions;
  now: number;
}

export const NotificationItem = ({ notification, actions, now }: NotificationItemProps) => {
  const dragging = useRef(false);
  const [swiping, setSwiping] = useState(false);
  const visual = getNotificationVisual(notification);
  const text = rowText(notification, visual);
  const time = inboxRowTime(notification.createdAt, now);
  const faded = notification.isRead && !notification.isArchived && !notification.isSnoozed;
  const menuItems = notificationMenuItems(notification, actions);
  const { leading, trailing } = notificationSwipeActions({ actions, notification });

  return (
    <NotificationSwipeable
      rowKey={notification.id}
      leading={leading}
      trailing={trailing}
      onDragChange={(next) => {
        dragging.current = next;
        setSwiping(next);
      }}
    >
      <NativeContextMenu items={menuItems} title={text.title}>
        <Pressable
          testID="notificationRow"
          onPress={() => {
            if (dragging.current) return;
            actions.open(notification);
          }}
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabelFor({ notification, text, time })}
          accessibilityActions={menuItems.map(({ label }) => ({ label, name: label }))}
          onAccessibilityAction={({ nativeEvent }) =>
            menuItems.find(({ label }) => label === nativeEvent.actionName)?.onPress?.()
          }
          className={cn("px-4 py-3", !swiping && "active:bg-accent")}
        >
          <View
            className="flex-row items-center"
            style={{ gap: GAP, opacity: faded ? READ_OPACITY : 1 }}
          >
            <NotificationAvatar visual={visual} />
            <View className="min-w-0 flex-1">
              {touchesWork(notification) ? <TouchesWork /> : null}
              <View className="flex-row items-baseline gap-2">
                <Text numberOfLines={2} className="flex-1 font-semibold text-body leading-6">
                  {text.title}
                </Text>
                <Text className="text-footnote text-muted-foreground tabular-nums">
                  {time.label}
                </Text>
              </View>
              {text.preview === undefined ? null : (
                <Text
                  numberOfLines={visual.multiLineBody ? 3 : 2}
                  className="mt-0.5 text-muted-foreground text-subhead"
                >
                  {text.preview}
                </Text>
              )}
            </View>
          </View>
        </Pressable>
      </NativeContextMenu>
    </NotificationSwipeable>
  );
};

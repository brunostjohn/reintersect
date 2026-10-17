import { m } from "@reintersect/copy/messages";
import { Stack } from "expo-router";
import { ActivityScreen } from "@/components/activity/ActivityScreen";
import { NotificationInbox } from "@/components/notifications/NotificationInbox";
import { useCircleChatFlag } from "@/hooks/useCircleChatFlag";

const InboxScreen = () => (
  <>
    <Stack.Screen options={{ headerLargeTitle: true, title: m.mobile_home_inbox() }} />
    <NotificationInbox />
  </>
);

export default function InboxTab() {
  const activityOn = useCircleChatFlag();

  if (activityOn === undefined) return <Stack.Screen options={{ title: "" }} />;

  return activityOn ? <ActivityScreen /> : <InboxScreen />;
}

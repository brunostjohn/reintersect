import { m } from "@reintersect/copy/messages";
import { Stack } from "expo-router";
import { NotificationInbox } from "@/components/notifications/NotificationInbox";

export default function InboxScreen() {
  return (
    <>
      <Stack.Screen options={{ headerLargeTitle: true, title: m.mobile_home_inbox() }} />
      <NotificationInbox />
    </>
  );
}

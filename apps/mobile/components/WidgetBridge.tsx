import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { useEffect } from "react";
import { useUnreadCounts } from "@/hooks/useUnreadCounts";
import { UnreadWidget } from "@/widgets/UnreadWidget";

export const WidgetBridge = () => {
  const { total } = useUnreadCounts();
  const [unread] = useQuery(queries.notifications.list({ isArchived: false, isRead: false }));

  const first = unread?.[0]?.subject ?? "";
  const second = unread?.[1]?.subject ?? "";

  useEffect(() => {
    UnreadWidget.updateSnapshot({ count: total, first, second });
  }, [total, first, second]);

  return null;
};

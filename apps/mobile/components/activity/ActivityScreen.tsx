import type { ActivitySheetRequest } from "./ActivityItemSheet";
import type { ActivityEntry, ActivityFilter } from "./types";
import { m } from "@reintersect/copy/messages";
import { captureException } from "@sentry/react-native";
import { useQueryClient } from "@tanstack/react-query";
import { Stack, useFocusEffect, useNavigation, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { PRESENCE_FAST_MS } from "@/components/native/presenceTiming";
import { useTabBarInset } from "@/components/tabBar/TabBarProvider";
import { useCircleChatEnabled } from "@/hooks/useCircleChatFlag";
import { requestInboxPushPermission } from "@/hooks/usePushNotifications";
import { useMyMemberId } from "@/lib/member";
import { NATIVE_ICONS } from "@/lib/nativeIcons.generated";
import { usePrefetchIntent } from "@/lib/prefetch/usePrefetch";
import { ActivityHeader } from "./ActivityHeader";
import { ActivityItemSheet } from "./ActivityItemSheet";
import { ActivityList } from "./ActivityList";
import { ActivitySnoozeSheet } from "./ActivitySnoozeSheet";
import {
  ACTIVITY_UNDO_LINE_GAP,
  ACTIVITY_UNDO_LINE_HEIGHT,
  ActivityUndoLine,
} from "./ActivityUndoLine";
import { activityEntryPrefetchJob } from "./activityEntryPrefetch";
import { holdActivityRow, NOTHING_HELD } from "./activityHold";
import { activityTarget } from "./activityHref";
import { rememberActivitySeeds } from "./activitySeeds";
import { useLastActivityAction } from "./activityUndo";
import { useActivityActions } from "./useActivityActions";
import { useActivityLanding } from "./useActivityLanding";
import { publishRequestQueryOptions } from "./usePublishRequest";
import { useUnreadCount } from "./useUnreadCount";

const UNDO_LINE_CLEARANCE = ACTIVITY_UNDO_LINE_HEIGHT + ACTIVITY_UNDO_LINE_GAP;

const useClearanceHeld = (shown: boolean) => {
  const [held, setHeld] = useState(shown);

  useEffect(() => {
    if (shown) {
      setHeld(true);
      return;
    }

    const timer = setTimeout(() => setHeld(false), PRESENCE_FAST_MS);

    return () => clearTimeout(timer);
  }, [shown]);

  return shown || held;
};

export const ActivityScreen = () => {
  const router = useRouter();
  const navigation = useNavigation();
  const memberId = useMyMemberId();
  const actions = useActivityActions();
  const intent = usePrefetchIntent();
  const queryClient = useQueryClient();
  const chatEnabled = useCircleChatEnabled();
  const tabBarInset = useTabBarInset();
  const last = useLastActivityAction(memberId);
  const [filter, setFilter] = useState<ActivityFilter>("all");
  const [held, setHeld] = useState(NOTHING_HELD);
  const unreadCount = useUnreadCount();
  const [deletableRead, setDeletableRead] = useState(false);
  const [sheet, setSheet] = useState<ActivitySheetRequest | null>(null);
  const [snoozing, setSnoozing] = useState<ActivityEntry | null>(null);
  const [blurredAt, setBlurredAt] = useState(0);
  const undoLine = last !== null && last.at >= blurredAt ? last : null;
  const clearance = useClearanceHeld(undoLine !== null);

  useFocusEffect(useCallback(() => () => setBlurredAt(Date.now()), []));

  useFocusEffect(
    useCallback(() => {
      const frame = requestAnimationFrame(() => {
        requestInboxPushPermission().catch(captureException);
      });

      return () => cancelAnimationFrame(frame);
    }, []),
  );

  const showFilter = useCallback((next: ActivityFilter) => {
    setFilter(next);
    setHeld(NOTHING_HELD);
  }, []);

  useEffect(
    () =>
      navigation.getParent()?.addListener("state", () => {
        if (!navigation.isFocused()) setHeld(NOTHING_HELD);
      }),
    [navigation],
  );

  const open = useCallback(
    (entry: ActivityEntry) => {
      const target = activityTarget(entry);

      if (filter === "unread") setHeld((current) => holdActivityRow(current, entry));

      if (target.kind === "route") {
        rememberActivitySeeds(entry, target.href);
        router.push(target.href);
        return;
      }
      setSheet({ ...target, entry });
    },
    [filter, router],
  );

  const preload = useCallback(
    (entry: ActivityEntry) => {
      const job = activityEntryPrefetchJob({ entry, chatEnabled });

      if (job !== null) intent(job);
      if (entry.subjectKind === "appPublishRequest") {
        void queryClient.prefetchQuery(publishRequestQueryOptions(entry.subjectId));
      }
    },
    [chatEnabled, intent, queryClient],
  );

  const rowContext = useMemo(
    () => ({ actions, onOpen: open, onPreload: preload }),
    [actions, open, preload],
  );

  useActivityLanding({ onFilter: showFilter, onLand: open });

  return (
    <>
      <Stack.Screen options={{ headerLargeTitle: false, title: "" }} />
      <Stack.Toolbar placement="left">
        <Stack.Toolbar.View hidesSharedBackground>
          <ActivityHeader filter={filter} onFilter={showFilter} />
        </Stack.Toolbar.View>
      </Stack.Toolbar>
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Menu
          icon={NATIVE_ICONS.ellipsis}
          iconRenderingMode="template"
          accessibilityLabel={m.activity_more_actions()}
        >
          <Stack.Toolbar.MenuAction
            icon={NATIVE_ICONS["check-check"]}
            iconRenderingMode="template"
            disabled={unreadCount === 0}
            onPress={actions.markAllRead}
          >
            {m.activity_mark_all_read()}
          </Stack.Toolbar.MenuAction>
          <Stack.Toolbar.MenuAction
            icon={NATIVE_ICONS["trash-2"]}
            iconRenderingMode="template"
            destructive
            disabled={!deletableRead}
            onPress={actions.deleteAllRead}
          >
            {m.activity_delete_all_read()}
          </Stack.Toolbar.MenuAction>
        </Stack.Toolbar.Menu>
      </Stack.Toolbar>
      <ActivityList
        filter={filter}
        held={held}
        bottomInset={tabBarInset + (clearance ? UNDO_LINE_CLEARANCE : 0)}
        context={rowContext}
        onShowAll={() => showFilter("all")}
        onDeletableRead={setDeletableRead}
      />
      {undoLine === null ? null : (
        <ActivityUndoLine
          key={`${undoLine.id}:${undoLine.at}`}
          last={undoLine}
          bottom={tabBarInset}
          onUndo={actions.undo}
        />
      )}
      <ActivityItemSheet
        request={sheet}
        actions={actions}
        onClose={() => setSheet(null)}
        onCustomSnooze={setSnoozing}
      />
      <ActivitySnoozeSheet
        open={snoozing !== null}
        onClose={() => setSnoozing(null)}
        onSnooze={(choice) => {
          if (snoozing !== null) actions.snooze(snoozing, choice);
        }}
      />
    </>
  );
};

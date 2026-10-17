import type { ActivitySheetRequest } from "./ActivityItemSheet";
import type { ActivityEntry, ActivityTab } from "./types";
import { Duration } from "effect";
import { Stack, useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { PRESENCE_FAST_MS } from "@/components/native/presenceTiming";
import { useTabBarInset } from "@/components/tabBar/TabBarProvider";
import { useCircleChatEnabled } from "@/hooks/useCircleChatFlag";
import { useMyMemberId } from "@/lib/member";
import { usePrefetchIntent } from "@/lib/prefetch/usePrefetch";
import { ActivityItemSheet } from "./ActivityItemSheet";
import { ActivityList } from "./ActivityList";
import { ActivitySnoozeSheet } from "./ActivitySnoozeSheet";
import { ActivityTabs } from "./ActivityTabs";
import {
  ACTIVITY_UNDO_LINE_GAP,
  ACTIVITY_UNDO_LINE_HEIGHT,
  ActivityUndoLine,
} from "./ActivityUndoLine";
import { activityEntryPrefetchJob } from "./activityEntryPrefetch";
import { activityTarget } from "./activityHref";
import { rememberActivitySeeds } from "./activitySeeds";
import { useLastActivityAction } from "./activityUndo";
import { useActivityActions } from "./useActivityActions";
import { useActivityLanding } from "./useActivityLanding";
import { useNeedsYouCountState } from "./useNeedsYouCount";

const UNDO_LINE_CLEARANCE = ACTIVITY_UNDO_LINE_HEIGHT + ACTIVITY_UNDO_LINE_GAP;

const KEEP_SEEN_STABLE_MS = Duration.toMillis(Duration.minutes(1));

const keptSeenSince = (current: number) => {
  const now = Date.now();

  return now - current < KEEP_SEEN_STABLE_MS ? current : now;
};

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
  const memberId = useMyMemberId();
  const actions = useActivityActions();
  const intent = usePrefetchIntent();
  const chatEnabled = useCircleChatEnabled();
  const pending = useNeedsYouCountState();
  const tabBarInset = useTabBarInset();
  const last = useLastActivityAction(memberId);
  const [tab, setTab] = useState<ActivityTab>("needsYou");
  const [keepSeenSince, setKeepSeenSince] = useState(Date.now);
  const [sheet, setSheet] = useState<ActivitySheetRequest | null>(null);
  const [snoozing, setSnoozing] = useState<ActivityEntry | null>(null);
  const [blurredAt, setBlurredAt] = useState(0);
  const undoLine = last !== null && last.at >= blurredAt ? last : null;
  const clearance = useClearanceHeld(undoLine !== null);

  useFocusEffect(useCallback(() => () => setBlurredAt(Date.now()), []));

  const showTab = (next: ActivityTab) => {
    if (next === tab) return;
    setTab(next);
    setKeepSeenSince(keptSeenSince);
  };

  const open = useCallback(
    (entry: ActivityEntry) => {
      const target = activityTarget(entry);

      if (target.kind === "route") {
        rememberActivitySeeds(entry, target.href);
        router.push(target.href);
        return;
      }
      setSheet({ kind: target.kind, entry });
    },
    [router],
  );

  const preload = useCallback(
    (entry: ActivityEntry) => {
      const job = activityEntryPrefetchJob({ entry, chatEnabled });

      if (job !== null) intent(job);
    },
    [chatEnabled, intent],
  );

  const rowContext = useMemo(
    () => ({ actions, onOpen: open, onPreload: preload, onCustomSnooze: setSnoozing }),
    [actions, open, preload],
  );

  useActivityLanding({ onTab: showTab, onLand: open });

  return (
    <>
      <Stack.Screen options={{ headerLargeTitle: false, title: "" }} />
      <Stack.Toolbar placement="left">
        <Stack.Toolbar.View hidesSharedBackground>
          <ActivityTabs
            tab={tab}
            pending={pending.count}
            pendingSettled={pending.settled}
            onShow={showTab}
          />
        </Stack.Toolbar.View>
      </Stack.Toolbar>
      <ActivityList
        tab={tab}
        keepSeenSince={keepSeenSince}
        bottomInset={tabBarInset + (clearance ? UNDO_LINE_CLEARANCE : 0)}
        context={rowContext}
        onShowTab={showTab}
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

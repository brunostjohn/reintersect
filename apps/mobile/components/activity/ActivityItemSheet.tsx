import type { Href } from "expo-router";
import type { ActivityEntry } from "./types";
import type { ActivityActions } from "./useActivityActions";
import { m } from "@reintersect/copy/messages";
import { useRouter } from "expo-router";
import { useRef, useState } from "react";
import { ScrollView, View } from "react-native";
import { GlassSheet } from "@/components/native/GlassSheet";
import { ActivityDetailAction } from "./ActivityDetailFrame";
import { ActivityFollowUpActions } from "./ActivityFollowUpActions";
import { ActivityReasonLine } from "./ActivityReasonLine";
import { ActivitySheetBody, publishPath } from "./ActivitySheetBody";
import { ActivitySheetHeader } from "./ActivitySheetHeader";
import { activityOpenLabel } from "./activityHref";
import { untitledLabel } from "./activityReasons";
import { rememberActivitySeeds } from "./activitySeeds";
import { useActivityItem } from "./useActivityItem";
import { useOpenWhenShown } from "./useOpenWhenShown";

export type ActivitySheetRequest =
  | { readonly kind: "promise" | "preview"; readonly entry: ActivityEntry }
  | { readonly kind: "detail"; readonly entry: ActivityEntry; readonly href: Href | null };

const PROMISE_TITLE_LINES = 4;

const TITLE_LINES = 2;

interface OpenTarget {
  readonly href: Href;
  readonly label: string;
}

interface ActivityItemSheetBodyProps {
  readonly request: ActivitySheetRequest;
  readonly open: boolean;
  readonly actions: ActivityActions;
  readonly onClose: () => void;
  readonly closeThen: (next: () => void) => void;
  readonly onCustomSnooze: (entry: ActivityEntry) => void;
}

const ActivityItemSheetBody = ({
  request,
  open,
  actions,
  onClose,
  closeThen,
  onCustomSnooze,
}: ActivityItemSheetBodyProps) => {
  const router = useRouter();
  const { entry: liveEntry, promise } = useActivityItem(request.entry.id);
  const entry = liveEntry ?? request.entry;

  useOpenWhenShown(entry, open, actions.open);

  const push = (href: Href) =>
    closeThen(() => {
      rememberActivitySeeds(entry, href);
      router.push(href);
    });

  const openPromise =
    request.kind === "promise" && promise.current?.state === "open" ? promise.current : null;

  const followUp =
    openPromise !== null && entry.verb === "nudge" && entry.needsYou && !openPromise.mine
      ? openPromise
      : null;

  const openTarget = ((): OpenTarget | null => {
    const view = request.kind === "promise" ? promise.current : null;

    if (view?.href) {
      return {
        href: view.href,
        label: view.source === "call" ? m.activity_open_recap() : m.activity_open_message(),
      };
    }
    if (request.kind === "detail" && request.href !== null) {
      return { href: request.href, label: activityOpenLabel(entry) };
    }
    if (entry.subjectKind === "appPublishRequest" && !entry.unavailable) {
      return {
        href: { pathname: "/web", params: { path: publishPath(entry.subjectId) } },
        label: m.activity_open_app(),
      };
    }

    return null;
  })();

  const title =
    request.kind === "promise"
      ? (promise.current?.text ?? entry.title ?? untitledLabel("promise"))
      : (entry.title ?? untitledLabel(entry.subjectKind));

  return (
    <View className="shrink pb-6" accessibilityViewIsModal onAccessibilityEscape={onClose}>
      <ActivitySheetHeader
        title={title}
        titleLines={request.kind === "promise" ? PROMISE_TITLE_LINES : TITLE_LINES}
        entry={entry}
        actions={actions}
        open={
          openTarget === null
            ? null
            : { label: openTarget.label, onPress: () => push(openTarget.href) }
        }
        onClose={onClose}
        closeThen={closeThen}
        onCustomSnooze={onCustomSnooze}
      />
      <ScrollView className="shrink grow-0" contentContainerClassName="gap-4 px-4 pt-1">
        <ActivityReasonLine entry={entry} />
        <ActivitySheetBody
          request={request}
          entry={entry}
          promise={promise}
          onOpen={push}
          closeThen={closeThen}
        />
        {followUp === null ? null : (
          <ActivityFollowUpActions
            href={followUp.href}
            callId={followUp.callId}
            memoryId={entry.subjectId}
            onOpen={push}
          />
        )}
        {openPromise === null || followUp !== null ? null : (
          <View testID="activitySheetActions" className="flex-row items-center gap-2">
            <ActivityDetailAction
              testID="activitySheetDone"
              primary
              label={m.dm_extras_promise_action_done()}
              onPress={() => {
                actions.promiseDone(entry);
                onClose();
              }}
            />
            {openPromise.mine ? (
              <ActivityDetailAction
                testID="activitySheetDrop"
                label={m.dm_extras_promise_action_drop()}
                onPress={() => {
                  actions.promiseDrop(entry);
                  onClose();
                }}
              />
            ) : null}
          </View>
        )}
      </ScrollView>
    </View>
  );
};

export interface ActivityItemSheetProps {
  request: ActivitySheetRequest | null;
  actions: ActivityActions;
  onClose: () => void;
  onCustomSnooze: (entry: ActivityEntry) => void;
}

export const ActivityItemSheet = ({
  request,
  actions,
  onClose,
  onCustomSnooze,
}: ActivityItemSheetProps) => {
  const [shown, setShown] = useState(request);
  const afterDismiss = useRef<(() => void) | null>(null);

  if (request !== null && request !== shown) setShown(request);

  const closeThen = (next: () => void) => {
    afterDismiss.current = next;
    onClose();
  };

  return (
    <GlassSheet
      open={request !== null}
      onClose={onClose}
      onDismiss={() => {
        const next = afterDismiss.current;

        afterDismiss.current = null;
        setShown(null);
        next?.();
      }}
      testID="activityItemSheet"
    >
      {shown === null ? null : (
        <ActivityItemSheetBody
          key={shown.entry.id}
          request={shown}
          open={request !== null}
          actions={actions}
          onClose={onClose}
          closeThen={closeThen}
          onCustomSnooze={onCustomSnooze}
        />
      )}
    </GlassSheet>
  );
};

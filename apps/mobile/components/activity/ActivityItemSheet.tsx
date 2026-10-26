import type { NativeSheetAction } from "@/components/native/types";
import type { ActivityEntry } from "./types";
import type { ActivityActions } from "./useActivityActions";
import { m } from "@reintersect/copy/messages";
import { Button, Text } from "@reintersect/ui-react-native";
import { type Href, useRouter } from "expo-router";
import { AlarmClock, Trash2 } from "lucide-react-native";
import { useRef, useState } from "react";
import { View } from "react-native";
import { NativeDropdown } from "@/components/menus/NativeDropdown";
import { GlassSheet } from "@/components/native/GlassSheet";
import { Icon } from "@/components/native/Icon";
import { SheetHeader } from "@/components/native/SheetHeader";
import { Timestamp } from "@/components/Timestamp";
import { ActivityPromiseBody } from "./ActivityPromiseBody";
import { ActivityPublishRequestBody } from "./ActivityPublishRequestBody";
import { ActivityReasonLine } from "./ActivityReasonLine";
import { activitySnoozeItems } from "./activityMenu";
import { untitledLabel } from "./activityReasons";
import { useActivityItem } from "./useActivityItem";
import { useOpenWhenShown } from "./useOpenWhenShown";

export interface ActivitySheetRequest {
  readonly kind: "promise" | "preview";
  readonly entry: ActivityEntry;
}

interface ActivitySheetBodyProps {
  readonly request: ActivitySheetRequest;
  readonly entry: ActivityEntry;
  readonly promise: ReturnType<typeof useActivityItem>["promise"];
  readonly onOpen: (href: Href) => void;
}

const publishPath = (requestId: string) => `/apps/install?publish=${encodeURIComponent(requestId)}`;

const ActivitySheetBody = ({ request, entry, promise, onOpen }: ActivitySheetBodyProps) => {
  if (request.kind === "promise") return <ActivityPromiseBody promise={promise} />;
  if (entry.subjectKind === "appPublishRequest" && !entry.unavailable) {
    return (
      <ActivityPublishRequestBody
        requestId={entry.subjectId}
        onReview={(path) => onOpen({ pathname: "/web", params: { path } })}
      />
    );
  }

  return (
    <View className="gap-1.5">
      <Timestamp timestamp={entry.lastEventAt} size="xs" />
      {entry.summary === null ? null : (
        <Text className="text-[13px] text-foreground/85">{entry.summary}</Text>
      )}
      {entry.unavailable ? (
        <Text className="text-[13px] text-muted-foreground">{m.activity_unavailable()}</Text>
      ) : null}
    </View>
  );
};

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

  const remove = () => {
    actions.remove(entry);
    onClose();
  };

  const snooze = (
    <NativeDropdown
      label={m.activity_snooze_conversation()}
      items={activitySnoozeItems({
        entry,
        actions,
        onCustomSnooze: (target) => closeThen(() => onCustomSnooze(target)),
        onSnoozed: onClose,
      })}
    >
      <View
        testID="activitySheetSnooze"
        accessibilityRole="button"
        accessibilityLabel={m.activity_snooze_conversation()}
        className="size-9 items-center justify-center rounded-full"
      >
        <Icon icon={AlarmClock} size={16} tone="secondary" />
      </View>
    </NativeDropdown>
  );

  const openPromise =
    request.kind === "promise" && promise.current?.state === "open" ? promise.current : null;

  const openTarget = (() => {
    const view = request.kind === "promise" ? promise.current : null;

    if (view?.href) {
      return {
        href: view.href,
        label: view.source === "call" ? m.activity_open_recap() : m.activity_open_message(),
      };
    }
    if (entry.subjectKind === "appPublishRequest" && !entry.unavailable) {
      return {
        href: { pathname: "/web", params: { path: publishPath(entry.subjectId) } } as const,
        label: m.activity_open_app(),
      };
    }

    return null;
  })();

  const openAction: NativeSheetAction | undefined =
    openTarget === null
      ? undefined
      : {
          label: openTarget.label,
          accessibilityLabel: openTarget.label,
          icon: "arrow-up-right",
          variant: "plain",
          testID: "activitySheetOpen",
          onPress: () => closeThen(() => router.push(openTarget.href)),
        };

  return (
    <View className="pb-6">
      <SheetHeader
        title={
          request.kind === "promise"
            ? untitledLabel("promise")
            : (entry.title ?? untitledLabel(entry.subjectKind))
        }
        cancel={{ label: m.common_actions_close(), onPress: onClose, testID: "activitySheetClose" }}
        confirm={openAction}
      />
      <View className="gap-4 px-4 pt-1">
        <ActivityReasonLine entry={entry} />
        <ActivitySheetBody
          request={request}
          entry={entry}
          promise={promise}
          onOpen={(href) => closeThen(() => router.push(href))}
        />
        <View testID="activitySheetActions" className="flex-row items-center gap-2">
          {openPromise === null ? null : (
            <Button
              testID="activitySheetDone"
              variant="brand"
              size="sm"
              onPress={() => {
                actions.promiseDone(entry);
                onClose();
              }}
            >
              <Text className="text-[13px]">{m.dm_extras_promise_action_done()}</Text>
            </Button>
          )}
          {openPromise?.mine ? (
            <Button
              testID="activitySheetDrop"
              variant="ghost"
              size="sm"
              onPress={() => {
                actions.promiseDrop(entry);
                onClose();
              }}
            >
              <Text className="text-[13px]">{m.dm_extras_promise_action_drop()}</Text>
            </Button>
          ) : null}
          <View className="flex-1" />
          {snooze}
          <Button
            testID="activitySheetDelete"
            variant="ghost"
            size="icon"
            accessibilityLabel={m.activity_delete()}
            onPress={remove}
          >
            <Icon icon={Trash2} size={16} tone="secondary" />
          </Button>
        </View>
      </View>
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

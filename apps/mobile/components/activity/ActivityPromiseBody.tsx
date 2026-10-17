import type { Href } from "expo-router";
import type { ReactNode } from "react";
import type { ActivityPromiseView } from "./activityPromise";
import type { ActivityPromiseState } from "./useActivitySubject";
import { m } from "@reintersect/copy/messages";
import { Button, Text } from "@reintersect/ui-react-native";
import { ArrowUpRight, CalendarClock, CircleCheck, CircleSlash } from "lucide-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { useStatusColor } from "@/hooks/useStatusColor";
import { ActivityFace } from "./ActivityGlyphs";
import {
  isPromisePastDue,
  promiseClosedLabel,
  promiseDueLabel,
  promiseRecipients,
  promiseRemovalReason,
} from "./activityPromise";

const META_ICON = 14;

const META_TEXT = "min-w-0 shrink text-[13px] text-muted-foreground";

const MetaRow = ({ icon, children }: { icon: ReactNode; children: ReactNode }) => (
  <View className="min-h-6 min-w-0 flex-row items-center gap-2">
    <View className="w-4 shrink-0 items-center justify-center">{icon}</View>
    {children}
  </View>
);

const PromiseDue = ({ view }: { view: ActivityPromiseView }) => {
  const [now] = useState(Date.now);
  const warning = useStatusColor("warning");
  const label = promiseDueLabel(view.dueAt, now);
  const overdue = view.state === "open" && isPromisePastDue(view.dueAt, now);

  if (label === null) return null;

  return (
    <MetaRow
      icon={<Icon icon={CalendarClock} size={META_ICON} color={overdue ? warning : undefined} />}
    >
      <Text
        numberOfLines={1}
        className={`${META_TEXT} tabular-nums`}
        style={overdue ? { color: warning } : undefined}
      >
        {label}
      </Text>
    </MetaRow>
  );
};

const PromisePeople = ({ view }: { view: ActivityPromiseView }) => {
  if (view.mine && view.to.length > 0) {
    return (
      <View className="min-h-6 min-w-0 flex-row items-center gap-2">
        <View className="shrink-0 flex-row items-center">
          {view.to.map((person, index) => (
            <View key={person.id} className={index === 0 ? undefined : "-ml-1"}>
              <ActivityFace person={person} className="size-4" />
            </View>
          ))}
        </View>
        <Text numberOfLines={1} className={META_TEXT}>
          {m.activity_promise_to({ names: promiseRecipients(view.to) })}
        </Text>
      </View>
    );
  }
  if (view.mine || view.owner === null) return null;

  return (
    <MetaRow icon={<ActivityFace person={view.owner} className="size-4" />}>
      <Text numberOfLines={1} className={META_TEXT}>
        {m.activity_promise_by({ name: view.owner.firstName })}
      </Text>
    </MetaRow>
  );
};

interface PromiseSourceProps {
  readonly view: ActivityPromiseView;
  readonly onOpen: (href: Href) => void;
}

const PromiseSource = ({ view, onOpen }: PromiseSourceProps) => {
  const { href } = view;

  if (href === null) return null;

  return (
    <MetaRow icon={<Icon icon={ArrowUpRight} size={META_ICON} />}>
      <Pressable accessibilityRole="link" hitSlop={6} onPress={() => onOpen(href)}>
        <Text numberOfLines={1} className="text-[13px] text-muted-foreground">
          {view.source === "call"
            ? m.activity_promise_open_recap()
            : m.activity_promise_open_message()}
        </Text>
      </Pressable>
    </MetaRow>
  );
};

const PromiseClosed = ({ view }: { view: ActivityPromiseView }) => {
  const closed = view.closedByReintersect;

  if (closed === null) {
    return (
      <MetaRow
        icon={<Icon icon={view.state === "done" ? CircleCheck : CircleSlash} size={META_ICON} />}
      >
        <Text className="text-[13px] text-muted-foreground">
          {view.state === "done" ? m.dm_extras_promise_done() : m.dm_extras_promise_dropped()}
        </Text>
      </MetaRow>
    );
  }

  return (
    <View className="gap-1 rounded-lg border border-border/60 px-3 py-2.5">
      <Text className="font-medium text-[13px] text-foreground">{promiseClosedLabel(closed)}</Text>
      {closed.kind === "removed" ? (
        <Text className="text-muted-foreground text-xs">{promiseRemovalReason(closed.reason)}</Text>
      ) : null}
    </View>
  );
};

const PromiseUnavailable = ({ promise }: { promise: ActivityPromiseState }) => {
  if (promise.failed) {
    return (
      <View accessibilityRole="alert" className="flex-row items-center gap-2">
        <Text className="min-w-0 flex-1 text-[13px] text-muted-foreground">
          {m.activity_promise_load_failed()}
        </Text>
        <Button variant="ghost" size="sm" onPress={promise.retry}>
          <Text className="text-[13px]">{m.common_actions_try_again()}</Text>
        </Button>
      </View>
    );
  }

  return promise.settled ? (
    <Text className="text-[13px] text-muted-foreground">{m.activity_promise_missing()}</Text>
  ) : null;
};

export interface ActivityPromiseBodyProps {
  promise: ActivityPromiseState;
  onOpenSource: (href: Href) => void;
}

export const ActivityPromiseBody = ({ promise, onOpenSource }: ActivityPromiseBodyProps) => {
  const view = promise.current;

  if (view === null) return <PromiseUnavailable promise={promise} />;

  return (
    <View testID="activityPromise" className="gap-4">
      <Text className="text-[15px] text-foreground leading-6">{view.text}</Text>
      <View className="gap-1">
        <PromiseDue view={view} />
        <PromisePeople view={view} />
        <PromiseSource view={view} onOpen={onOpenSource} />
      </View>
      {view.state === "open" ? null : <PromiseClosed view={view} />}
    </View>
  );
};

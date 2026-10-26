import type { ReactNode } from "react";
import type { ActivityPromiseView } from "./activityPromise";
import type { ActivityPromiseState } from "./useActivitySubject";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { Button, Text } from "@reintersect/ui-react-native";
import { queries } from "@reintersect/zero";
import { CalendarClock, CircleCheck, CircleSlash } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";
import { usePromiseCited } from "@/components/chat/extras/usePromiseCited";
import { ChatActorAvatar } from "@/components/chat/rows/ChatActorAvatar";
import { Icon } from "@/components/native/Icon";
import { Timestamp } from "@/components/Timestamp";
import { useStatusColor } from "@/hooks/useStatusColor";
import { ActivityFace } from "./ActivityGlyphs";
import { ActivitySourceSection } from "./ActivitySourceSection";
import {
  isPromisePastDue,
  promiseClosedLabel,
  promiseDueLabel,
  promisePeopleLine,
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
  const line = promisePeopleLine(view);

  if (line === null) return null;
  if (line.kind === "to") {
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
          {line.label}
        </Text>
      </View>
    );
  }

  return (
    <MetaRow
      icon={line.kind === "by" ? <ActivityFace person={line.owner} className="size-4" /> : null}
    >
      <Text numberOfLines={1} className={META_TEXT}>
        {line.label}
      </Text>
    </MetaRow>
  );
};

interface PromiseSourceProps {
  readonly view: ActivityPromiseView;
}

const CITED_FACE = 32;

const PromiseSource = ({ view }: PromiseSourceProps) => {
  const { cited } = view;
  const line = usePromiseCited(cited);
  const direct = cited?.source === "dm" ? cited : null;
  const circle = cited?.source === "circleChat" ? cited : null;
  const [, directDetails] = useQuery(
    direct !== null &&
      queries.people.oneSingularMessage({ id: direct.messageId, personId: direct.personId }),
  );
  const [, circleDetails] = useQuery(
    circle !== null && queries.citations.citedMessage({ ref: circle.messageId }),
  );
  const settled = (direct ? directDetails : circleDetails).type === "complete";
  const note = line === null && settled ? m.activity_source_deleted() : null;
  const label = (() => {
    if (cited?.source === "circleChat") return m.activity_source_circle_chat();

    const partner = view.mine ? view.to[0] : view.owner;

    return m.activity_source_dm_with({ name: partner?.firstName ?? m.common_labels_member() });
  })();

  if (cited === null) return null;

  return (
    <ActivitySourceSection label={label} note={note}>
      {line === null ? null : (
        <View
          testID="activitySourceMessage"
          className="-mx-2 flex-row gap-3 rounded-md bg-primary/5 px-2 pt-2 pb-1"
        >
          <ChatActorAvatar identity={line.author.identity} size={CITED_FACE} />
          <View className="min-w-0 flex-1">
            <View className="flex-row items-center gap-2">
              <Text
                numberOfLines={1}
                className="shrink font-semibold text-foreground text-sm leading-5"
              >
                {line.author.name}
              </Text>
              <Timestamp timestamp={line.at} size="xs" />
            </View>
            <Text className="text-base text-foreground leading-[22px]">{line.snippet}</Text>
          </View>
        </View>
      )}
    </ActivitySourceSection>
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
    <View className="gap-1">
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
}

export const ActivityPromiseBody = ({ promise }: ActivityPromiseBodyProps) => {
  const view = promise.current;

  if (view === null) return <PromiseUnavailable promise={promise} />;

  return (
    <View testID="activityPromise" className="gap-4">
      <Text className="text-[15px] text-foreground leading-6">{view.text}</Text>
      <View className="gap-1">
        <PromiseDue view={view} />
        <PromisePeople view={view} />
      </View>
      {view.state === "open" ? null : <PromiseClosed view={view} />}
      <PromiseSource view={view} />
    </View>
  );
};

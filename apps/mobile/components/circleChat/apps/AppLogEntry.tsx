import type { AppStreamLogRow } from "@reintersect/zero";
import type { ReactNode } from "react";
import type { AppLogPlacedItem } from "./appLogPlacement";
import type { AppLogThreadCard } from "./types";
import { memo } from "react";
import Animated, { Easing, Keyframe } from "react-native-reanimated";
import { AppLogRow } from "./AppLogRow";
import { appLogEvent } from "./appLogEvent";
import { ARRIVAL_MS } from "./useAppLogArrivals";

const ARRIVAL_RISE_PX = -8;

const ARRIVE = new Keyframe({
  0: { opacity: 0, transform: [{ translateY: ARRIVAL_RISE_PX }] },
  100: { opacity: 1, transform: [{ translateY: 0 }], easing: Easing.out(Easing.ease) },
}).duration(ARRIVAL_MS);

interface ArrivalProps {
  arrived: boolean;
  children: ReactNode;
}

export const AppLogArrival = ({ arrived, children }: ArrivalProps) =>
  arrived ? <Animated.View entering={ARRIVE}>{children}</Animated.View> : children;

interface EntryProps {
  item: AppLogPlacedItem<AppStreamLogRow>;
  teamSlug: string;
  card: AppLogThreadCard | undefined;
}

const sameEntry = (prev: EntryProps, next: EntryProps) =>
  prev.teamSlug === next.teamSlug &&
  prev.card === next.card &&
  prev.item.row === next.item.row &&
  prev.item.day === next.item.day &&
  prev.item.newAbove === next.item.newAbove &&
  prev.item.runStart === next.item.runStart &&
  prev.item.showTopic === next.item.showTopic;

const AppLogEntryView = ({ item, teamSlug, card }: EntryProps) => {
  const event = appLogEvent({ row: item.row, teamSlug, card });

  return event === undefined ? null : <AppLogRow event={event} placement={item} />;
};

export const AppLogEntry = memo(AppLogEntryView, sameEntry);

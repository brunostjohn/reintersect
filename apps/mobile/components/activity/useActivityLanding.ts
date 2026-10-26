import type { BottomTabNavigationProp } from "expo-router/js-tabs";
import type { ParamListBase } from "expo-router/react-navigation";
import type { ActivityEntry, ActivityFilter } from "./types";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { useIsFocused, useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import { useEffect, useRef } from "react";
import { captureMobileEvent } from "@/lib/analytics";
import { showToast } from "@/lib/toast";
import { activityEntryOf } from "./activityEntry";
import { focusedActivityEntry } from "./activityHref";
import { readActivityLocation } from "./activityLocation";

const CLEARED = {
  item: undefined,
  subject: undefined,
  filter: undefined,
  focus: undefined,
} as const;

export interface ActivityLandingOptions {
  readonly onFilter: (filter: ActivityFilter) => void;
  readonly onLand: (entry: ActivityEntry) => void;
}

export const useActivityLanding = ({ onFilter, onLand }: ActivityLandingOptions) => {
  const router = useRouter();
  const navigation = useNavigation();
  const focused = useIsFocused();
  const location = readActivityLocation(useLocalSearchParams());
  const [itemRow, itemDetails] = useQuery(
    location.item !== null && queries.activity.row({ id: location.item }),
  );
  const [subjectRow, subjectDetails] = useQuery(
    location.subject !== null && queries.activity.rowBySubject({ subjectKey: location.subject }),
  );
  const item = itemRow !== undefined && itemRow.id === location.item ? itemRow : undefined;
  const subject =
    subjectRow !== undefined && subjectRow.subjectKey === location.subject ? subjectRow : undefined;
  const landed = location.item === null ? subject : item;
  const latest = useRef({ onFilter, onLand, landed, focus: location.focus });
  const linkedOnMount = useRef(
    location.from !== null || location.item !== null || location.subject !== null,
  );
  const landedId = landed?.id ?? null;
  const itemMissing =
    location.item !== null && item === undefined && itemDetails.type === "complete";
  const subjectMissing =
    location.item === null &&
    location.subject !== null &&
    subject === undefined &&
    subjectDetails.type === "complete";

  useEffect(() => {
    latest.current = { onFilter, onLand, landed, focus: location.focus };
  });

  useEffect(() => {
    if (!focused || location.filter === null) return;
    latest.current.onFilter(location.filter);
    router.setParams({ filter: undefined });
  }, [focused, location.filter, router]);

  useEffect(() => {
    const row = latest.current.landed;

    if (!focused || landedId === null || row === undefined) return;

    const entry = focusedActivityEntry(activityEntryOf(row), latest.current.focus);

    router.setParams(CLEARED);
    latest.current.onLand(entry);
  }, [focused, landedId, router]);

  useEffect(() => {
    if (!(focused && (itemMissing || subjectMissing))) return;
    if (itemMissing) showToast({ kind: "error", title: m.activity_item_missing() });
    router.setParams(CLEARED);
  }, [focused, itemMissing, subjectMissing, router]);

  useEffect(() => {
    if (!focused || location.from === null) return;
    captureMobileEvent("activity_opened", { from: location.from });
    router.setParams({ from: undefined });
  }, [focused, location.from, router]);

  useEffect(() => {
    if (!linkedOnMount.current) captureMobileEvent("activity_opened", { from: "tab_bar" });
  }, []);

  useEffect(() => {
    const tabs = navigation.getParent<BottomTabNavigationProp<ParamListBase> | undefined>();

    return tabs?.addListener("tabPress", () => {
      if (!tabs.isFocused()) captureMobileEvent("activity_opened", { from: "tab_bar" });
    });
  }, [navigation]);
};

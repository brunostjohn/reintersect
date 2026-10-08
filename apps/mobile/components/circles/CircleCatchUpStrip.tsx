import { m } from "@reintersect/copy/messages";
import { decodeUlidTime } from "@reintersect/database/ulid";
import { useQuery } from "@reintersect/database/zero/react";
import { Text } from "@reintersect/ui-react-native";
import { queries } from "@reintersect/zero";
import * as Sentry from "@sentry/react-native";
import { useRouter } from "expo-router";
import * as SecureStore from "expo-secure-store";
import {
  Briefcase,
  CheckCheck,
  ChevronRight,
  CircleCheckBig,
  Sparkles,
  X,
} from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { Pressable, View } from "react-native";
import { catchUpFingerprint, selectCatchUpLines } from "@/components/circles/catchUpLines";
import { Icon } from "@/components/native/Icon";
import { captureMobileEvent } from "@/lib/analytics";
import { auth } from "@/lib/auth";

interface CircleCatchUpStripProps {
  circleId: string;
  lastLookActivityId: string | null | undefined;
}

const dismissedKey = (userId: string, circleId: string) =>
  `reintersect.preferences.dismissed-catch-up.${userId}.${circleId}`;

const iconFor = (kind: string) => {
  if (kind === "decision") return CheckCheck;
  if (kind === "commitment") return CircleCheckBig;
  return Briefcase;
};

export const CircleCatchUpStrip = ({ circleId, lastLookActivityId }: CircleCatchUpStripProps) => {
  const router = useRouter();
  const userId = auth.useSession().data?.user.id;
  const [dismissed, setDismissed] = useState<{ key: string; fingerprint: string | null } | null>(
    null,
  );
  const captured = useRef(new Set<string>());
  const firstVisit = lastLookActivityId === null;
  const afterMs =
    typeof lastLookActivityId === "string" ? decodeUlidTime(lastLookActivityId) : undefined;
  const [core, coreDetails] = useQuery(
    firstVisit && queries.memories.circleCore({ teamId: circleId }),
  );
  const [sinceLastLook, sinceDetails] = useQuery(
    afterMs !== undefined && queries.memories.sinceLastLook({ afterMs, teamId: circleId }),
  );
  const rows = firstVisit ? core : sinceLastLook;
  const details = firstVisit ? coreDetails : sinceDetails;
  const ready = lastLookActivityId !== undefined && details.type === "complete";
  const lines = ready ? selectCatchUpLines(rows ?? [], Date.now(), firstVisit) : [];
  const fingerprint = catchUpFingerprint(lines);
  const key = userId ? dismissedKey(userId, circleId) : null;

  useEffect(() => {
    if (!key) return;
    try {
      setDismissed({ key, fingerprint: SecureStore.getItem(key) });
    } catch (error) {
      Sentry.captureException(error);
      setDismissed({ key, fingerprint: null });
    }
  }, [key]);

  useEffect(() => {
    if (
      !(key && ready) ||
      lines.length === 0 ||
      dismissed?.key !== key ||
      dismissed.fingerprint === fingerprint
    )
      return;
    const visitKey = `${circleId}:${firstVisit ? "core" : lastLookActivityId}`;
    if (captured.current.has(visitKey)) return;
    captured.current.add(visitKey);
    const properties = {
      target_circle_id: circleId,
      line_count: lines.length,
      kinds: lines.map((line) => line.kind),
    };
    captureMobileEvent(
      firstVisit ? "circle_core_facts_shown" : "circle_catch_up_shown",
      properties,
    );
  }, [circleId, dismissed, fingerprint, firstVisit, key, lastLookActivityId, lines, ready]);

  if (
    !(key && ready) ||
    lines.length === 0 ||
    dismissed?.key !== key ||
    dismissed.fingerprint === fingerprint
  )
    return null;

  const dismiss = () => {
    setDismissed({ key, fingerprint });
    void SecureStore.setItemAsync(key, fingerprint).catch(Sentry.captureException);
    captureMobileEvent("circle_catch_up_dismissed", {
      target_circle_id: circleId,
      line_count: lines.length,
    });
  };

  return (
    <View
      testID="circleCatchUpStrip"
      className="mx-4 mt-3 rounded-[20px] bg-muted px-4 pt-1.5 pb-3"
      style={{ borderCurve: "continuous" }}
    >
      <View className="min-h-11 flex-row items-center gap-2">
        <Icon icon={Sparkles} size={16} tone="secondary" />
        <Text accessibilityRole="header" className="min-w-0 flex-1 font-semibold text-subhead">
          {firstVisit ? m.circles_catch_up_first_visit_heading() : m.circles_catch_up_heading()}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={m.common_actions_dismiss()}
          onPress={dismiss}
          hitSlop={8}
          className="-mr-2 size-9 items-center justify-center rounded-full active:opacity-60"
        >
          <Icon icon={X} size={14} tone="secondary" />
        </Pressable>
      </View>
      <View className="gap-3">
        {lines.map((line) => (
          <View key={`${line.kind}:${line.sourceId}`} className="gap-0.5">
            <View className="flex-row items-center gap-1.5">
              <Icon icon={iconFor(line.kind)} size={14} tone="secondary" />
              <Text className="text-footnote text-muted-foreground">{line.label}</Text>
            </View>
            {line.postId ? (
              <Pressable
                accessibilityRole="link"
                onPress={() => {
                  captureMobileEvent("circle_catch_up_clicked", {
                    target_circle_id: circleId,
                    kind: line.kind,
                  });
                  router.push(`/conversation/${line.postId}`);
                }}
                className="flex-row items-center gap-2 active:opacity-60"
              >
                <Text className="min-w-0 flex-1 text-subhead" numberOfLines={3}>
                  {line.text}
                </Text>
                <Icon icon={ChevronRight} size={14} tone="tertiary" />
              </Pressable>
            ) : (
              <Text className="text-subhead" numberOfLines={3}>
                {line.text}
              </Text>
            )}
          </View>
        ))}
      </View>
    </View>
  );
};

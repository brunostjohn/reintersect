import type { AppStream } from "@/components/circles/types";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { Text } from "@reintersect/ui-react-native";
import { queries } from "@reintersect/zero";
import { useRouter } from "expo-router";
import { Blocks, ChevronRight, Plus } from "lucide-react-native";
import { useCallback, useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import Animated, { useReducedMotion } from "react-native-reanimated";
import { AppStreamAvatar } from "@/components/circles/AppStreamAvatar";
import {
  isStreamSubscribed,
  unseenLabel,
  useAppStreamUnseen,
} from "@/components/circles/appStreamUnseen";
import { Icon } from "@/components/native/Icon";
import { Presence } from "@/components/native/Presence";
import { PRESENCE_FAST_MS, presenceFadeIn } from "@/components/native/presenceMotion";

const STACK_LIMIT = 3;
const OVERFLOW_MAX = 99;
const AVATAR_SIZE = 26;

interface StreamUnseenProps {
  stream: AppStream;
  teamId: string;
  membershipCreatedAt: number;
  onCount: (id: string, count: number) => void;
}

const ROW_CLASS =
  "min-h-12 flex-row items-center gap-2.5 rounded-xl border border-border px-3 active:bg-accent";

const EmptyStreamsRow = ({ slug }: { slug: string }) => {
  const router = useRouter();

  return (
    <View className="px-4 pt-2 pb-1">
      <Pressable
        testID="circleAppStreamsAddRow"
        accessibilityRole="button"
        accessibilityLabel={m.circles_apps_empty_add()}
        onPress={() =>
          router.push({ params: { new: "1", slug }, pathname: "/circle/[slug]/settings/apps" })
        }
        className={ROW_CLASS}
        style={{ borderCurve: "continuous" }}
      >
        <View
          className="items-center justify-center rounded-full bg-muted"
          style={{ height: AVATAR_SIZE, width: AVATAR_SIZE }}
        >
          <Icon icon={Blocks} size={13} tone="secondary" />
        </View>
        <Text className="shrink text-subhead" numberOfLines={1}>
          {m.circles_apps_label()}
        </Text>
        <View className="ml-auto flex-row items-center gap-1">
          <Icon icon={Plus} size={14} tone="secondary" />
          <Text className="text-footnote text-muted-foreground">{m.common_actions_add()}</Text>
        </View>
      </Pressable>
    </View>
  );
};

const StreamUnseen = ({ stream, teamId, membershipCreatedAt, onCount }: StreamUnseenProps) => {
  const { count } = useAppStreamUnseen({ counted: true, membershipCreatedAt, stream, teamId });

  useEffect(() => onCount(stream.id, count), [count, onCount, stream.id]);

  return null;
};

export interface CircleAppStreamsRowProps {
  teamId: string;
  slug: string;
}

export const CircleAppStreamsRow = ({ teamId, slug }: CircleAppStreamsRowProps) => {
  const router = useRouter();
  const reduceMotion = useReducedMotion();
  const [streams, streamsDetails] = useQuery(queries.appStreams.forCircle({ teamId }));
  const [membership] = useQuery(queries.circles.meMember({ teamSlug: slug }));
  const [counts, setCounts] = useState<Record<string, number>>({});
  const canManage = membership?.role === "owner" || membership?.role === "admin";
  const addable = streamsDetails.type === "complete" && canManage;

  const onCount = useCallback((id: string, count: number) => {
    setCounts((current) => (current[id] === count ? current : { ...current, [id]: count }));
  }, []);

  const targets = streams.filter(
    (stream) => stream.revokedAt === null && isStreamSubscribed(stream),
  );
  const total = targets.reduce((sum, stream) => sum + (counts[stream.id] ?? 0), 0);
  const overflowing = streams.length > STACK_LIMIT;
  const stacked = overflowing ? streams.slice(0, STACK_LIMIT - 1) : streams;
  const overflowCount = Math.min(streams.length - stacked.length, OVERFLOW_MAX);
  const unseen = unseenLabel(total);

  const streamsRow = () => (
    <View className="px-4 pt-2 pb-1">
      {membership
        ? targets.map((stream) => (
            <StreamUnseen
              key={stream.id}
              stream={stream}
              teamId={teamId}
              membershipCreatedAt={membership.createdAt}
              onCount={onCount}
            />
          ))
        : null}
      <Pressable
        testID="circleAppStreamsRow"
        accessibilityRole="link"
        accessibilityLabel={
          total > 0
            ? m.circles_apps_row_label_with_unseen({ count: unseen })
            : m.circles_apps_label()
        }
        onPress={() => router.push(`/circle/${slug}/app-streams`)}
        className={ROW_CLASS}
        style={{ borderCurve: "continuous" }}
      >
        <View className="flex-row items-center gap-1.5">
          {stacked.map((stream) => (
            <AppStreamAvatar key={stream.id} stream={stream} size={AVATAR_SIZE} />
          ))}
          {overflowing ? (
            <View
              className="items-center justify-center rounded-full bg-muted px-1.5"
              style={{ height: AVATAR_SIZE, minWidth: AVATAR_SIZE }}
            >
              <Text className="font-medium text-caption1 text-muted-foreground tabular-nums">
                +{overflowCount}
              </Text>
            </View>
          ) : null}
        </View>
        <Text className="shrink text-subhead" numberOfLines={1}>
          {m.circles_apps_label()}
        </Text>
        {total > 0 ? (
          <Animated.View entering={presenceFadeIn(reduceMotion, PRESENCE_FAST_MS)}>
            <Text className="text-footnote text-muted-foreground tabular-nums">
              {m.circles_apps_row_unseen({ count: unseen })}
            </Text>
          </Animated.View>
        ) : null}
        <View className="ml-auto">
          <Icon icon={ChevronRight} size={16} tone="secondary" />
        </View>
      </Pressable>
    </View>
  );

  const addRow = addable ? "add" : null;

  return (
    <Presence value={streams.length > 0 ? "streams" : addRow}>
      {(shown) => (shown === "add" ? <EmptyStreamsRow slug={slug} /> : streamsRow())}
    </Presence>
  );
};
